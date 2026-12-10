import { getSupabase } from '@/lib/supabase';
import { calculerStats, STATS_VIDES, type StatsCommande } from './stats';
import { fusionnerParams, type PavaParams } from './types';
import type { PavaLigne } from '@/lib/pava-store';

/**
 * Accès au stockage « blob » des lignes (serveur uniquement).
 * Les lignes d'un fichier importé vivent dans pava_fichiers.contenu
 * (un seul champ JSON par fichier), les retouches dans pava_corrections.
 */

/** Lignes assemblées d'une commande : blobs + corrections (supprimées exclues). */
export async function assemblerLignes(commandeId: string): Promise<PavaLigne[]> {
  const supabase = getSupabase();
  if (!supabase) return [];
  const [ficsRes, corrsRes] = await Promise.all([
    supabase.from('pava_fichiers').select('contenu').eq('commande_id', commandeId).order('date_import'),
    supabase.from('pava_corrections').select('ligne_ref, patch, supprime').eq('commande_id', commandeId),
  ]);
  const parRef = new Map<string, { patch: Record<string, unknown> | null; supprime: boolean }>();
  for (const c of corrsRes.data || []) parRef.set(c.ligne_ref, { patch: c.patch, supprime: c.supprime });
  const lignes: PavaLigne[] = [];
  for (const f of ficsRes.data || []) {
    for (const l of (f.contenu as PavaLigne[] | null) || []) {
      const c = parRef.get(String(l.id));
      if (c?.supprime) continue;
      lignes.push(c?.patch ? ({ ...l, ...c.patch } as PavaLigne) : l);
    }
  }
  return lignes;
}

/** Paramètres de facturation courants (ligne globale de pava_params). */
export async function lireParams(): Promise<PavaParams> {
  const supabase = getSupabase();
  if (!supabase) return fusionnerParams(null);
  const { data } = await supabase.from('pava_params').select('params').is('commande_id', null).limit(1);
  return fusionnerParams((data?.[0]?.params as Partial<PavaParams>) || null);
}

/**
 * Recalcule et enregistre pava_commandes.stats (totaux du tableau de bord).
 * Le montant de chaque ligne est re-chiffré avec les RÈGLES COURANTES : après
 * un changement de price plan (r13 : 65 $/ligne, CELL × qté), les totaux
 * stockés resteraient sinon calculés avec l'ancienne formule.
 */
export async function recalculerStatsCommande(commandeId: string, params?: PavaParams): Promise<StatsCommande> {
  const supabase = getSupabase();
  if (!supabase) return STATS_VIDES;
  const [lignes, prm] = await Promise.all([assemblerLignes(commandeId), params ? Promise.resolve(params) : lireParams()]);
  const stats = lignes.length ? calculerStats(lignes, prm) : STATS_VIDES;
  await supabase.from('pava_commandes').update({ stats }).eq('id', commandeId);
  return stats;
}

/** Copie sans la ligne source `brut` (jamais envoyée au navigateur). */
export function sansBrut(lignes: PavaLigne[]): PavaLigne[] {
  return lignes.map((l) => {
    const copie: Record<string, unknown> = { ...l };
    delete copie.brut;
    return copie as unknown as PavaLigne;
  });
}
