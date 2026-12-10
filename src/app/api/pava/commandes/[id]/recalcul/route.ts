import { NextResponse } from 'next/server';
import { msgDb } from '@/lib/pava/guard';
import { getSupabase } from '@/lib/supabase';
import { recalculerStatsCommande } from '@/lib/pava/blob-db';

/**
 * POST /api/pava/commandes/[id]/recalcul — re-chiffrer une commande.
 *
 * Les stats stockées dans pava_commandes.stats sont un instantané : elles
 * gardent la formule en vigueur au moment de l'import. Après un changement de
 * règles (r13 : renouvellement 65 $/ligne au lieu de 65 × quantité, CELL ×
 * quantité, statuts facturables), il faut re-chiffrer les commandes déjà
 * importées — c'est ce que fait cette route, sans retoucher aux lignes.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const supabase = getSupabase();
  if (!supabase) return NextResponse.json({ error: 'Supabase non configuré.' }, { status: 503 });
  const { id } = await params;
  try {
    const stats = await recalculerStatsCommande(id);
    await supabase.from('pava_historique').insert({
      commande_id: id,
      action: `Recalcul des totaux avec les règles de facturation en vigueur (${stats.nbLignes} lignes)`,
    });
    return NextResponse.json({ stats });
  } catch (e) {
    return NextResponse.json({ error: msgDb(e) }, { status: 500 });
  }
}
