/**
 * Price Plan — montant attendu (section 3 du prompt).
 * Fonction pure, testable. Paramètres éditables, jamais codés en dur dans les règles.
 */

import type { PavaParams, PavaRow } from './types';

/** Prix unitaire attendu, ou null si la ligne n'est pas contrôlable / hors grille. */
export function prixUnitaire(row: PavaRow, params: PavaParams): number | null {
  // Format ACJ : pas de forfait ni d'engagement → on ne peut pas recalculer un ajout Internet / TPC
  if (!row.verifiable) return null;

  const code = (row.code_service || '').toUpperCase();
  const puissance = (row.puissance || '').trim();
  const eng = row.nb_mois_eng;

  // Renouvellement : 65 $ par ligne (y compris un renouvellement saisi en SACA ou « non facturée »)
  const renouv = (row.type_cmd || '').toUpperCase().includes('RENOUVEL');
  if (row.nature === 'RENO' || ((row.nature === 'SACA' || row.nature === 'NON_FACTUREE') && renouv)) {
    return params.renouvellement;
  }

  // Internet (CAB)
  if (row.famille === 'CAB') {
    // 50 mb/s : prix de la grille (200 $), sinon repli sur le forfait 50/50
    if (puissance === '50' || code.includes('50/50')) return params.internet['50'] ?? params.forfait5050;
    if (puissance === '500') return params.internet['500'] ?? params.internet['400'] ?? 300; // exception : prix du 400
    if (puissance === 'Giga' || puissance === '940') return params.internet['Giga'] ?? 300;
    if (puissance === '400') return params.internet['400'] ?? 300;
    if (puissance === '200') return params.internet['200'] ?? 250;
    if (puissance === '100') return params.internet['100'] ?? 200;
    if (puissance === '15') return params.internet['15'] ?? 150;
    if (code.includes('GIGA') || code.includes('1GB')) return params.internet['Giga'] ?? 300;
    if (code.includes('500')) return params.internet['500'] ?? params.internet['400'] ?? 300;
    if (code.includes('400')) return params.internet['400'] ?? 300;
    if (code.includes('200')) return params.internet['200'] ?? 250;
    if (code.includes('50/50') || code.includes('@A50')) return params.internet['50'] ?? params.forfait5050;
    if (code.includes('100')) return params.internet['100'] ?? 200;
    if (code.includes('15')) return params.internet['15'] ?? 150;
    return null; // R10 : grille incomplète
  }

  // TPC (ligne téléphonique)
  if (row.famille === 'TPC') {
    if (eng === 60) return params.tpc['60'] ?? 150;
    if (eng === 36) return params.tpc['36'] ?? 100;
    // Exception : sans engagement, 12 ou 24 mois → prix du 36 mois
    if (eng === null || eng === 0 || eng === 12 || eng === 24) return params.tpc['sans'] ?? 100;
    return null;
  }

  if (row.famille === 'CELL') return params.sim;
  if (row.famille === 'NUM') return params.tv;
  if (row.famille === 'TIPN') return params.tipn;
  if (row.famille === 'WIFIPRO') return params.wifipro;
  if (row.famille === 'REDO') return params.redo;

  return null;
}

/**
 * Montant attendu d'une ligne.
 *
 * Règle rétablie depuis les 4 factures réelles (0 écart de prix) :
 *  · RF-04 — un RENOUVELLEMENT vaut params.renouvellement (65 $) PAR LIGNE,
 *    quelle que soit la quantité (4 800 lignes ACJ à qté 2 ou 5 en octobre :
 *    toutes facturées 65 $).
 *  · RF-05/06 — seules les familles listées dans `multiplication_quantite`
 *    (CELL = 150 $ × nb de SIM) multiplient par la quantité. Tous les autres
 *    ajouts sont au forfait par ligne : TIPN qté 3 = 100 $, Wifi-Pro qté 2 =
 *    50 $, Redondance qté 2 = 40 $, NUM qté 2 = 100 $.
 *
 * L'ancien calcul (prix × qty partout) gonflait la facture : +86 970 $ sur les
 * seuls renouvellements de novembre.
 */
export function montantAttendu(row: PavaRow, params: PavaParams): number | null {
  const pu = prixUnitaire(row, params);
  if (pu === null) return null;
  const qte = row.qty && row.qty > 0 ? row.qty : 1;
  const parLigne = params.renouvellement_par_ligne !== false;
  // Renouvellement : « par ligne » quel que soit le bloc (RENO, SACA,
  // commande non facturée par VL — un renouvellement y reste un renouvellement).
  const estRenouv = row.nature === 'RENO' || (row.nature !== 'AJOUT' && (row.type_cmd || '').toUpperCase().includes('RENOUVEL'));
  if (estRenouv && parLigne) return pu;
  const multiplie = params.multiplication_quantite ?? ['CELL'];
  if (estRenouv || !multiplie.includes(row.famille)) return pu;
  return pu * qte;
}
