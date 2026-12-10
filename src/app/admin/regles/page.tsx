'use client';

/**
 * Règles PAVA — Price Plan modifiable.
 * Une fois validées, l'Analyse se refait avec les nouvelles règles.
 */

import { useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { getPavaState, subscribePava, setParams } from '@/lib/pava-store';
import { DEFAULT_PARAMS as DEFAUTS, type PavaParams } from '@/lib/pava/types';

export default function ReglesPage() {
  const snap = useSyncExternalStore(subscribePava, getPavaState, getPavaState);
  const [form, setForm] = useState<PavaParams>({ ...DEFAUTS, ...snap.params });
  const [message, setMessage] = useState('');
  const [recalcul, setRecalcul] = useState(false);

  const set = (cle: keyof PavaParams, valeur: string | number | boolean) => {
    setForm({ ...form, [cle]: valeur });
  };
  const setInternet = (cle: string, valeur: string) => {
    setForm({ ...form, internet: { ...form.internet, [cle]: Number(valeur) || 0 } });
  };
  const setTpc = (cle: string, valeur: string) => {
    setForm({ ...form, tpc: { ...form.tpc, [cle]: Number(valeur) || 0 } });
  };

  const enregistrer = () => {
    setParams(form);
    setMessage('Règles enregistrées. L’Analyse est refaite avec les nouvelles règles — cliquez sur « Recalculer les totaux » pour mettre à jour les commandes déjà importées.');
  };

  /** Re-chiffre la commande active avec les règles qui viennent d'être enregistrées. */
  const recalculer = async () => {
    if (!snap.activeCommandeId) {
      setMessage('Aucune commande active à recalculer.');
      return;
    }
    setRecalcul(true);
    try {
      const res = await fetch(`/api/pava/commandes/${snap.activeCommandeId}/recalcul`, { method: 'POST' });
      const data = (await res.json()) as { stats?: { nbLignes: number; totalCalcule: number }; error?: string };
      if (!res.ok || !data.stats) {
        setMessage(data.error || `Recalcul impossible (erreur ${res.status}).`);
      } else {
        setMessage(
          `Commande recalculée : ${data.stats.nbLignes.toLocaleString('fr-FR')} lignes → ` +
          `${data.stats.totalCalcule.toLocaleString('fr-FR')} $.`
        );
      }
    } catch {
      setMessage('Recalcul impossible — vérifiez la connexion.');
    } finally {
      setRecalcul(false);
    }
  };

  const champ = (label: string, valeur: number, onChange: (v: string) => void) => (
    <label style={{ display: 'block', fontSize: 12, fontWeight: 700 }}>
      {label}
      <input className="g-input" type="number" value={valeur} onChange={(e) => onChange(e.target.value)} style={{ marginTop: 6 }} />
    </label>
  );

  return (
    <>
      <header className="g-top g-rise">
        <div>
          <div className="g-kicker"><i /> VL · PAVA Affaire</div>
          <h1>Règles</h1>
          <p className="g-lead">Modifiez le Price Plan et les paramètres, puis validez : l&apos;Analyse se refait avec les nouvelles règles.</p>
        </div>
        <div className="g-tools">
          <button type="button" className="g-btn" onClick={enregistrer}>Valider les règles</button>
          <button type="button" className="g-btn g-btn--ghost" disabled={recalcul} onClick={() => void recalculer()}>
            {recalcul ? 'Recalcul…' : 'Recalculer les totaux'}
          </button>
          <Link className="g-btn g-btn--ghost" href="/admin/analyse">Voir l&apos;Analyse</Link>
        </div>
      </header>

      {message && <p style={{ fontSize: 13 }}><b>{message}</b></p>}

      <section className="g-grid-2">
        <article className="g-card g-glass g-rise">
          <div className="g-card-head">
            <div>
              <h3 className="g-card-title">Price Plan — AJOUT</h3>
              <p className="g-card-sub">Prix unitaires éditables.</p>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
            {champ('Internet 15 Mb', form.internet['15'], (v) => setInternet('15', v))}
            {champ('Internet 50 Mb (forfait 50/50)', form.internet['50'] ?? form.forfait5050, (v) => setInternet('50', v))}
            {champ('Internet 100 Mb', form.internet['100'], (v) => setInternet('100', v))}
            {champ('Internet 200 Mb', form.internet['200'], (v) => setInternet('200', v))}
            {champ('Internet 400 Mb', form.internet['400'], (v) => setInternet('400', v))}
            {champ('Internet 500 Mb (exception)', form.internet['500'], (v) => setInternet('500', v))}
            {champ('Internet Giga', form.internet['Giga'], (v) => setInternet('Giga', v))}
            {champ('TPC 60 mois', form.tpc['60'], (v) => setTpc('60', v))}
            {champ('TPC 36 mois', form.tpc['36'], (v) => setTpc('36', v))}
            {champ('TPC sans / 12 / 24 mois', form.tpc['sans'], (v) => setTpc('sans', v))}
            {champ('SIM / TMO', form.sim, (v) => set('sim', Number(v) || 0))}
            {champ('TV (NUM)', form.tv, (v) => set('tv', Number(v) || 0))}
            {champ('TIPN', form.tipn, (v) => set('tipn', Number(v) || 0))}
            {champ('WIFIPRO', form.wifipro, (v) => set('wifipro', Number(v) || 0))}
            {champ('Redondance', form.redo, (v) => set('redo', Number(v) || 0))}
            {champ('Renouvellement', form.renouvellement, (v) => set('renouvellement', Number(v) || 0))}
          </div>
        </article>

        <article className="g-card g-glass g-rise">
          <div className="g-card-head">
            <div>
              <h3 className="g-card-title">Paramètres du moteur</h3>
              <p className="g-card-sub">Contrôle sur N mois, déménagements.</p>
            </div>
          </div>
          <div style={{ display: 'grid', gap: 12 }}>
            {champ('Contrôle renouvellements sur N mois', form.n_mois, (v) => set('n_mois', Number(v) || 3))}
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13 }}>
              <input type="checkbox" checked={form.demenagement_payable} onChange={(e) => set('demenagement_payable', e.target.checked)} />
              Déménagement payable : {form.demenagement_payable ? 'oui' : 'non'}
            </label>
            <p style={{ fontSize: 12, color: 'var(--g-muted)' }}>
              Exceptions : Internet 500 au prix du 400 (300), TPC sans engagement / 12 / 24 mois au prix du TPC 36 mois (100),
              sources 43 / 45 / 41 incluses, SACA = source 07.
            </p>
          </div>
        </article>
      </section>

      <section className="g-card g-glass g-rise" style={{ marginTop: 16 }}>
        <div className="g-card-head">
          <div>
            <h3 className="g-card-title">Règles de facturation (rétablies des anciennes factures)</h3>
            <p className="g-card-sub">
              Vérifiées à 0 écart de prix sur avril, juin, septembre et octobre 2026.
            </p>
          </div>
        </div>
        <div style={{ display: 'grid', gap: 14 }}>
          <div>
            <p style={{ fontSize: 12, fontWeight: 700, margin: '0 0 6px' }}>Statuts facturés</p>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              {['COMPLETE', 'SAISIE', 'ANNULEE', 'DIMINUTION'].map((st) => {
                const facturable = (form.statuts_facturables || ['COMPLETE']).includes(st);
                return (
                  <label key={st} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={facturable}
                      onChange={(e) => {
                        const liste = new Set(form.statuts_facturables || ['COMPLETE']);
                        if (e.target.checked) liste.add(st);
                        else liste.delete(st);
                        setForm({ ...form, statuts_facturables: [...liste] });
                      }}
                    />
                    {st}
                  </label>
                );
              })}
            </div>
            <p style={{ fontSize: 12, color: 'var(--g-muted)', margin: '6px 0 0' }}>
              Les factures d’avril à octobre ne contiennent que des lignes COMPLÉTÉ (48 689 du fichier annuel).
              Les lignes ANNULÉE / SAISIE / DIMINUTION sont écartées à l’import.
            </p>
          </div>

          <div style={{ display: 'grid', gap: 10, maxWidth: 620 }}>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13 }}>
              <input
                type="checkbox"
                checked={form.renouvellement_par_ligne !== false}
                onChange={(e) => set('renouvellement_par_ligne', e.target.checked)}
              />
              Un renouvellement vaut 65 $ <b style={{ marginLeft: 4 }}>par ligne</b> (la quantité ne multiplie pas)
            </label>
            <p style={{ fontSize: 12, color: 'var(--g-muted)', margin: 0 }}>
              C’est la règle des 4 factures : 3 419 renouvellements en avril = 222 235 $, 646 lignes ACJ d’octobre = 41 990 $.
              Décochez pour revenir à l’ancien calcul (prix × quantité) qui gonflait la facture.
            </p>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13 }}>
              <input
                type="checkbox"
                checked={(form.multiplication_quantite || ['CELL']).includes('CELL')}
                onChange={(e) => {
                  const liste = new Set(form.multiplication_quantite || ['CELL']);
                  if (e.target.checked) liste.add('CELL');
                  else liste.delete('CELL');
                  setForm({ ...form, multiplication_quantite: [...liste] });
                }}
              />
              SIM / TMO (CELL) : 150 $ × <b style={{ marginLeft: 4 }}>quantité</b> (seule famille qui multiplie)
            </label>
            <p style={{ fontSize: 12, color: 'var(--g-muted)', margin: 0 }}>
              Tous les autres ajouts sont au forfait par ligne : TIPN 3 unités = 100 $, Wifi-Pro 2 unités = 50 $,
              Redondance 2 unités = 40 $, TV/NUM 2 unités = 100 $.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
