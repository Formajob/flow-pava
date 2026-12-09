import { NextRequest, NextResponse } from 'next/server';
import { acteurDe, msgDb } from '@/lib/pava/guard';
import { getSupabase } from '@/lib/supabase';
import { dbToFichier } from '@/lib/pava/db-map';
import { recalculerStatsCommande, sansBrut } from '@/lib/pava/blob-db';
import type { PavaLigne, ImportedFile } from '@/lib/pava-store';

/**
 * POST /api/pava/commandes/[id]/fichiers — enregistrer un import.
 *
 * Deux modes :
 *
 * 1. ENVOI EN LOTS (recommandé, r12) — le navigateur découpe l'import en
 *    tranches de ~400 lignes pour rester sous la limite Vercel de 4,5 Mo.
 *      POST { lot: { fichierId, nom, feuilles, mois, index, total, lignes } }
 *    Le lot 0 crée la ligne pava_fichiers, les suivants l'alimentent.
 *    Un lot rejoué (même index) est ignoré : l'import est idempotent.
 *    Réponse : { fichierId, recu, total, termine, stats? }
 *
 * 2. ENVOI MONOLITHIQUE (compatibilité r11) — { fichier, lignes }.
 *    Fonctionne encore, mais dépasse 4,5 Mo au-delà de ~6 000 lignes.
 *
 * Retour du mode monolithique :
 *   { fichier, nbLignes, lignes (sans brut), stats }
 */

type CorpsLot = {
  lot?: {
    fichierId?: string;
    cle?: string;
    nom?: string;
    feuilles?: string[];
    mois?: string | null;
    index?: number;
    total?: number;
    lignes?: PavaLigne[];
  };
  fichier?: Partial<ImportedFile>;
  lignes?: PavaLigne[];
  com?: Array<Record<string, unknown>>;
  synthese?: { quantite: number | null; montant: number | null } | null;
};

/** Transforme les lignes reçues en contenu stable (ids déterministes). */
function construireContenu(lignes: PavaLigne[], prefixe: string): { contenu: PavaLigne[]; refs: string[] } {
  const vus = new Set<string>();
  const refs: string[] = [];
  const contenu = lignes.map((l, i) => {
    let ref = l.feuille && l.ligneExcel != null ? `${l.feuille}|${l.ligneExcel}` : String(l.id || '');
    if (!ref || vus.has(ref)) ref = `${prefixe}-${i}`;
    vus.add(ref);
    refs.push(ref);
    return { ...l, id: ref };
  });
  return { contenu, refs };
}

/**
 * GET /api/pava/commandes/[id]/fichiers/reprise?cle=… — import interrompu ?
 * Renvoie { fichierId, recu } pour reprendre l'envoi sur le même fichier,
 * ou { fichierId: null } s'il n'y a rien à reprendre.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = getSupabase();
  if (!supabase) return NextResponse.json({ fichierId: null, recu: 0 });
  const { id } = await params;
  const cle = req.nextUrl.searchParams.get('cle') || '';
  if (!cle) return NextResponse.json({ fichierId: null, recu: 0 });
  const { data } = await supabase
    .from('pava_fichiers')
    .select('id, nb_lignes')
    .eq('commande_id', id)
    .eq('cle_import', cle)
    .order('date_import', { ascending: false })
    .limit(1)
    .maybeSingle();
  return NextResponse.json({ fichierId: data?.id ?? null, recu: data?.nb_lignes ?? 0 });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const supabase = getSupabase();
  if (!supabase) return NextResponse.json({ error: 'Supabase non configuré.' }, { status: 503 });
  const { id } = await params;

  let body: CorpsLot;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Corps de requête invalide.' }, { status: 400 });
  }

  // ─────────────────────────── Mode 1 : envoi en lots ───────────────────────────
  if (body.lot) {
    const lot = body.lot;
    const index = Number(lot.index ?? 0);
    const total = Number(lot.total ?? 1);
    const lignes = lot.lignes || [];
    if (!Number.isFinite(index) || index < 0 || !Number.isFinite(total) || total < 1) {
      return NextResponse.json({ error: 'Numéro de lot invalide.' }, { status: 400 });
    }

    // Lot 0 : créer le fichier (contenu vide) → l'id sert de clé de reprise.
    // Si un import interrompu porte déjà la même clé, on le REPREND au lieu
    // d'en créer un second (relance après erreur réseau = zéro doublon).
    let fichierId = lot.fichierId || '';
    if (index === 0 && !fichierId && lot.cle) {
      const { data: deja } = await supabase
        .from('pava_fichiers')
        .select('id')
        .eq('commande_id', id)
        .eq('cle_import', lot.cle)
        .order('date_import', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (deja?.id) fichierId = deja.id as string;
    }
    if (index === 0 && !fichierId) {
      if (!lot.nom) return NextResponse.json({ error: 'Nom de fichier manquant.' }, { status: 400 });
      const { data: fic, error: errFic } = await supabase
        .from('pava_fichiers')
        .insert({
          commande_id: id,
          nom: lot.nom,
          feuilles: lot.feuilles || [],
          nb_lignes: 0,
          mois: lot.mois || null,
          importe_par: (await acteurDe(req))?.email ?? null,
          contenu: [],
          cle_import: lot.cle || null,
        })
        .select('id')
        .single();
      if (errFic || !fic) return NextResponse.json({ error: msgDb(errFic) }, { status: 500 });
      fichierId = fic.id as string;
    }
    if (!fichierId) return NextResponse.json({ error: 'fichierId manquant pour ce lot.' }, { status: 400 });

    // Récupérer l'état courant (jonction lot par lot, côté serveur).
    const { data: courant, error: errGet } = await supabase
      .from('pava_fichiers')
      .select('contenu, nb_lignes')
      .eq('id', fichierId)
      .eq('commande_id', id)
      .maybeSingle();
    if (errGet) return NextResponse.json({ error: msgDb(errGet) }, { status: 500 });
    if (!courant) return NextResponse.json({ error: 'Fichier introuvable pour cette commande.' }, { status: 404 });

    const dejaLa = (courant.contenu as PavaLigne[] | null) || [];
    // Idempotence : si ce lot a déjà été enregistré (même taille atteinte),
    // on renvoie l'état sans réinsérer — un retry ne duplique jamais.
    const attenduAvant = dejaLa.length;
    const prefixe = `imp-${fichierId.slice(0, 8)}`;
    const { contenu: lotContenu } = construireContenu(lignes, `${prefixe}-${index}`);

    // Dédoublonnage par id : on ne réinsère pas une ligne déjà présente.
    const idsExistants = new Set(dejaLa.map((l) => String(l.id)));
    const aAjouter = lotContenu.filter((l) => !idsExistants.has(String(l.id)));
    const contenu = [...dejaLa, ...aAjouter];

    const { error: errMaj } = await supabase
      .from('pava_fichiers')
      .update({ contenu, nb_lignes: contenu.length })
      .eq('id', fichierId)
      .eq('commande_id', id);
    if (errMaj) {
      // Lot 0 échoué : on nettoie pour ne pas laisser un fichier vide orphelin.
      if (index === 0) await supabase.from('pava_fichiers').delete().eq('id', fichierId);
      return NextResponse.json({ error: msgDb(errMaj) }, { status: 500 });
    }

    const recu = contenu.length;
    const termine = index >= total - 1;

    let stats = null;
    if (termine) {
      stats = await recalculerStatsCommande(id);
      await supabase.from('pava_historique').insert({
        commande_id: id,
        action: `Import ${lot.nom ?? ''} : ${recu} lignes (${total} lots)`.replace(/\s+/g, ' ').trim(),
      });
    }

    return NextResponse.json(
      { fichierId, recu, ajoutees: aAjouter.length, index, total, termine, stats },
      { status: index === 0 ? 201 : 200 }
    );
  }

  // ────────────────────── Mode 2 : envoi monolithique (compat r11) ──────────────────────
  const fichier = body.fichier;
  const lignes = body.lignes || [];
  if (!fichier?.nom) return NextResponse.json({ error: 'Nom de fichier manquant.' }, { status: 400 });

  const { data: fic, error: errFic } = await supabase
    .from('pava_fichiers')
    .insert({
      commande_id: id,
      nom: fichier.nom,
      feuilles: fichier.feuilles || [],
      nb_lignes: lignes.length,
      mois: fichier.mois || null,
      importe_par: (await acteurDe(req))?.email ?? null,
      contenu: [],
    })
    .select()
    .single();
  if (errFic || !fic) return NextResponse.json({ error: msgDb(errFic) }, { status: 500 });

  const { contenu } = construireContenu(lignes, `imp-${fic.id.slice(0, 8)}`);

  const { error: errMaj } = await supabase.from('pava_fichiers').update({ contenu }).eq('id', fic.id);
  if (errMaj) {
    await supabase.from('pava_fichiers').delete().eq('id', fic.id);
    return NextResponse.json({ error: msgDb(errMaj) }, { status: 500 });
  }

  const stats = await recalculerStatsCommande(id);
  await supabase.from('pava_historique').insert({
    commande_id: id,
    action: `Import ${fichier.nom} : ${lignes.length} lignes`,
  });

  return NextResponse.json(
    { fichier: dbToFichier(fic), nbLignes: lignes.length, lignes: sansBrut(contenu as PavaLigne[]), stats },
    { status: 201 }
  );
}
