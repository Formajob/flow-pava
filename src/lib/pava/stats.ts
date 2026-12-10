import type { PavaLigne } from '@/lib/pava-store';
import type { PavaParams, PavaRow } from './types';
import { montantAttendu } from './price-plan';

/**
 * Totaux pré-calculés d'une commande — stockés dans
 * pava_commandes.stats pour que le tableau de bord et la liste
 * des factures s'affichent SANS charger les ~3 500 lignes.
 * Même formule que l'ancien calcul côté client du tableau de bord.
 */

export interface StatsCategorie {
  n: number;
  m: number;
}

export interface StatsCommande {
  nbLignes: number;
  /** Comptes clients DISTINCTS de la commande (NO_CLI uniques). */
  nbComptes: number;
  totalFacture: number;
  totalCalcule: number;
  nbIncoherences: number;
  parCategorie: Record<string, StatsCategorie>;
  /** Répartition par FAMILLE de produit (CAB, TPC, CELL, TIPN, NUM, REDO,
   *  WIFIPRO…) — alimente le suivi mensuel par famille du tableau de bord.
   *  Absent des commandes importées avant son ajout (re-importer pour la retrouver). */
  parFamille?: Record<string, StatsCategorie>;
}

export const STATS_VIDES: StatsCommande = {
  nbLignes: 0,
  nbComptes: 0,
  totalFacture: 0,
  totalCalcule: 0,
  nbIncoherences: 0,
  parCategorie: {},
  parFamille: {},
};

/** Fusionne les stats de plusieurs commandes (vue globale du tableau de bord). */
export function fusionnerStats(liste: StatsCommande[]): StatsCommande {
  // NB : nbComptes d'une fusion = SOMME des comptes distincts par commande
  // (un même client présent sur deux commandes compte deux fois — approximation
  // acceptable pour la vue globale, exacte pour une commande seule).
  const out: StatsCommande = { nbLignes: 0, nbComptes: 0, totalFacture: 0, totalCalcule: 0, nbIncoherences: 0, parCategorie: {}, parFamille: {} };
  for (const s of liste) {
    out.nbLignes += s.nbLignes || 0;
    out.nbComptes += s.nbComptes || 0;
    out.totalFacture += s.totalFacture || 0;
    out.totalCalcule += s.totalCalcule || 0;
    out.nbIncoherences += s.nbIncoherences || 0;
    for (const [cat, v] of Object.entries(s.parCategorie || {})) {
      const cur = out.parCategorie[cat] || { n: 0, m: 0 };
      cur.n += v.n || 0;
      cur.m += v.m || 0;
      out.parCategorie[cat] = cur;
    }
    for (const [fam, v] of Object.entries(s.parFamille || {})) {
      const cur = out.parFamille![fam] || { n: 0, m: 0 };
      cur.n += v.n || 0;
      cur.m += v.m || 0;
      out.parFamille![fam] = cur;
    }
  }
  return out;
}

/** Convertit une ligne de l'application en ligne du moteur (pour re- chiffrer). */
function versRow(l: PavaLigne): PavaRow {
  const m = l.meta;
  const cat = String(l.categorie || 'AJOUT').toUpperCase();
  return {
    periode: String(l.mois || ''),
    feuille: String(l.feuille || ''),
    format: (m?.format || 'VL') as PavaRow['format'],
    ligne_excel: Number(l.ligneExcel || 0),
    cle_com: m?.cle_com || l.cleCom || '',
    no_cli: String(l.compte || ''),
    nom_client: m?.nom_client || '',
    nature: (cat === 'RENOUVELLEMENT' ? 'RENO' : cat) as PavaRow['nature'],
    famille: String(l.famille || l.produit || ''),
    code_service: String(l.desc || ''),
    puissance: String(l.puissance || ''),
    nb_mois_eng: m?.nb_mois_eng ?? l.engagement ?? null,
    qty: Number(l.quantite || 1),
    date_compl: m?.date_compl ?? null,
    mois_compl: m?.mois_compl ?? String(l.mois || ''),
    src_code: String(l.source || '43'),
    vendeur_no: m?.vendeur_no || '',
    vendeur_nom: m?.vendeur_nom || '',
    tp_com_ci: m?.tp_com_ci || '',
    raison: m?.raison || l.demenagement || '',
    paiement_pav: l.montantOrigine ?? null,
    statut: String(l.statut || ''),
    ligne_total: false,
    ligne_id: String(l.id || ''),
    no_serv: m?.no_serv || '',
    type_cmd: m?.type_cmd || '',
    verifiable: !(m?.format === 'ACJ' && cat === 'AJOUT' && (l.famille === 'CAB' || l.famille === 'TPC')),
    ancienne: !m,
  };
}

/**
 * Calcule les stats d'une commande à partir de ses lignes (serveur).
 *
 * Avec `params`, le montant de chaque ligne est RECALCULÉ depuis le price plan
 * et les règles courantes (renouvellement 65 $/ligne, CELL × quantité…) au lieu
 * d'utiliser `montantCalcule` figé à l'import — indispensable après un
 * changement de règles (sinon les totaux du tableau de bord restent faux).
 */
export function calculerStats(lignes: PavaLigne[], params?: PavaParams): StatsCommande {
  const parCategorie: Record<string, StatsCategorie> = {};
  const parFamille: Record<string, StatsCategorie> = {};
  const comptes = new Set<string>();
  let totalFacture = 0;
  let totalCalcule = 0;
  let nbIncoherences = 0;
  for (const l of lignes) {
    if (l.compte) comptes.add(String(l.compte));
    let montant: number;
    if (params) {
      const att = montantAttendu(versRow(l), params);
      // Non chiffrable : on garde le montant saisi / facturé, jamais 0 par défaut.
      montant = (att ?? l.montantCalcule ?? l.montantOrigine ?? 0) + (l.ajustement || 0);
    } else {
      montant = (l.montantCalcule ?? 0) + (l.ajustement || 0);
    }
    const cat = l.categorie || 'AJOUT';
    const cur = parCategorie[cat] || { n: 0, m: 0 };
    cur.n += l.quantite ?? 1;
    cur.m += montant;
    parCategorie[cat] = cur;
    const fam = l.famille || l.produit || 'AUTRE';
    const curF = parFamille[fam] || { n: 0, m: 0 };
    curF.n += l.quantite ?? 1;
    curF.m += montant;
    parFamille[fam] = curF;
    totalFacture += l.montantOrigine ?? 0;
    totalCalcule += montant;
    if (l.incomplet || l.incoherence) nbIncoherences++;
  }
  return { nbLignes: lignes.length, nbComptes: comptes.size, totalFacture, totalCalcule, nbIncoherences, parCategorie, parFamille };
}
