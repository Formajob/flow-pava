/**
 * FLOW VL PAVA — types du moteur de détection.
 * Schéma commun (section 2 du prompt) + anomalie (section 5).
 * Calculs déterministes, jamais par LLM.
 */

export type Nature = 'RENO' | 'AJOUT' | 'SACA' | 'NON_FACTUREE';
export type FormatFeuille = 'VL' | 'ACJ' | 'COM';
export type Confiance = 'REGLE' | 'PROBABLE' | 'A_VALIDER' | 'INFO';
export type StatutAnomalie = 'ouvert' | 'valide' | 'rejete' | 'ignore' | 'corrige';

/** Correction automatique proposée par une règle (appliquée en un clic, groupe ou sélection). */
export type FixAction = { type: 'supprimer' } | { type: 'montant'; valeur: number };

/** Champs de la ligne source conservés à l'import (la ligne `brut` n'est jamais envoyée au navigateur). */
export interface LigneMeta {
  format: FormatFeuille;
  cle_com: string;
  no_serv: string;
  nb_mois_eng: number | null;
  date_compl: string | null;
  mois_compl: string | null;
  tp_com_ci: string;
  raison: string;
  nom_client: string;
  vendeur_no: string;
  vendeur_nom: string;
  type_cmd: string;
}

/** Une ligne normalisée = une ligne de la facture. */
export interface PavaRow {
  periode: string; // '2026-09' | '2026-10'
  feuille: string;
  format: FormatFeuille;
  ligne_excel: number;
  cle_com: string;
  no_cli: string;
  nom_client: string;
  nature: Nature;
  famille: string; // CAB, TPC, CELL, NUM, REDO, TIPN, WIFIPRO
  code_service: string; // DESC_ABR_SERV
  puissance: string;
  nb_mois_eng: number | null;
  qty: number;
  date_compl: string | null; // ISO yyyy-mm-dd
  mois_compl: string | null; // '2026-10'
  src_code: string; // 43, 45, 41, 07
  vendeur_no: string;
  vendeur_nom: string;
  tp_com_ci: string;
  raison: string;
  paiement_pav: number | null;
  ligne_total: boolean;
  /** Id de la ligne dans l'application (pour corriger / supprimer). */
  ligne_id: string;
  no_serv: string;
  type_cmd: string;
  /** Statut de la commande normalisé : COMPLETE | ANNULEE | SAISIE | DIMINUTION | '' (inconnu). */
  statut: string;
  /** Faux si le prix ne peut pas être contrôlé (format ACJ : pas de forfait ni d'engagement). */
  verifiable: boolean;
  /** Vrai si la ligne vient d'un ancien import sans métadonnées (règles dégradées). */
  ancienne: boolean;
  // Recalculé par le moteur
  montant_attendu?: number | null;
  ecart?: number | null;
}

/** Une anomalie = une ligne du rapport (section 5). */
export interface Anomaly {
  id: string; // Réf unique : R01-0001, etc.
  regle: string; // R01, R02, ...
  feuille: string;
  ligne_excel: number;
  cle_com: string;
  no_cli: string;
  raison: string; // court
  explication: string; // avec chiffres
  solution: string; // action concrète
  impact: number; // négatif = surfacturé, positif = sous-facturé
  confiance: Confiance;
  statut: StatutAnomalie;
  commentaire: string;
  famille: string;
  periode: string;
  /** Id de la ligne concernée (vide pour une alerte globale). */
  ligne_id: string;
  /** 'ligne' = une ligne précise ; 'global' = alerte sur tout le fichier (R11, R12). */
  scope: 'ligne' | 'global';
  /** Clé de regroupement : règle + raison. */
  groupe: string;
  /** Correction automatique proposée, s'il y en a une. */
  fix?: FixAction;
  /** Nom du client (affichage dans le tableau de contrôle). */
  nom_client?: string;
}

/** Paramètres éditables (section 3 + 4). */
export interface PavaParams {
  renouvellement: number; // 65
  internet: Record<string, number>; // 15:150, 100:200, 200:250, 400:300, 500:300, Giga:300
  tpc: Record<string, number>; // 60:150, 36:100, 12:100, 24:100, sans:100
  sim: number; // 150
  tv: number; // 100
  tipn: number; // 100
  wifipro: number; // 50
  redo: number; // 40
  forfait5050: number; // 200 (à confirmer)
  n_mois: number; // 3 (R03)
  demenagement_payable: boolean; // R09
  sources: string[]; // 43, 45, 41, etc.
  /** RF-01 — statuts facturés (normalisés). Par défaut : COMPLETE seulement. */
  statuts_facturables: string[];
  /** RF-01 — statuts exclus de la facture. */
  statuts_exclus: string[];
  /** RF-04 — un renouvellement vaut 65 $ PAR LIGNE, la quantité ne multiplie pas. */
  renouvellement_par_ligne: boolean;
  /** RF-05 — seules ces familles multiplient le forfait par la quantité (CELL). */
  multiplication_quantite: string[];
  /** Le champ `statut` est-il renseigné dans les lignes ? (fichiers d'avant r13). */
  statut_connu?: boolean;
}

/**
 * Fusion avec les valeurs par défaut : une base enregistrée avant l'ajout de
 * nouvelles règles (statuts facturables, multiplication par la quantité) reste
 * lisible. Les prix validés en base ne sont jamais écrasés.
 */
export function fusionnerParams(brut: Partial<PavaParams> | null | undefined): PavaParams {
  const p = brut || {};
  return {
    ...DEFAULT_PARAMS,
    ...p,
    internet: { ...DEFAULT_PARAMS.internet, ...(p.internet || {}) },
    tpc: { ...DEFAULT_PARAMS.tpc, ...(p.tpc || {}) },
    statuts_facturables: p.statuts_facturables ?? DEFAULT_PARAMS.statuts_facturables,
    statuts_exclus: p.statuts_exclus ?? DEFAULT_PARAMS.statuts_exclus,
    renouvellement_par_ligne: p.renouvellement_par_ligne ?? DEFAULT_PARAMS.renouvellement_par_ligne,
    multiplication_quantite: p.multiplication_quantite ?? DEFAULT_PARAMS.multiplication_quantite,
  };
}

export const DEFAULT_PARAMS: PavaParams = {
  renouvellement: 65,
  // 50 mb/s = 200 $ : facturé en octobre (2 lignes @A50Y) alors qu'il est absent
  // du Price Plan du client → ajouté à la grille.
  internet: { '15': 150, '50': 200, '100': 200, '200': 250, '400': 300, '500': 300, 'Giga': 300 },
  tpc: { '60': 150, '36': 100, '12': 100, '24': 100, 'sans': 100 },
  sim: 150,
  tv: 100,
  tipn: 100,
  wifipro: 50,
  redo: 40,
  forfait5050: 200,
  n_mois: 3,
  demenagement_payable: false,
  sources: ['43', '45', '41', '07'],
  // Règles rétablies depuis les anciennes factures (Avril / Juin / Sept / Oct 2026) :
  // 100 % des lignes facturées portent le statut COMPLÉTÉ — ANNULÉE, SAISIE et
  // DIMINUTION ne le sont jamais (51 441 lignes du fichier annuel : 48 689
  // COMPLÉTÉ, 1 812 ANNULÉE, 940 SAISIE, 237 DIMINUTION).
  statuts_facturables: ['COMPLETE'],
  statuts_exclus: ['ANNULEE', 'SAISIE', 'DIMINUTION'],
  renouvellement_par_ligne: true,
  multiplication_quantite: ['CELL'],
};
