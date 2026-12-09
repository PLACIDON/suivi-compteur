// Rapports automatiques d'Alerte Coupure 237 : bilan de la semaine écoulée (lundi → dimanche) et du mois écoulé, envoyés par e-mail.
// Copie du code déployé sur Supabase (fonction « rapport-auto », verify_jwt désactivé). Appelée chaque heure par pg_cron.
// Sans risque si quelqu'un l'appelle : elle n'envoie que les bilans dus, une seule fois (table rapports_auto), entre 7 h et 21 h (heure du Cameroun),
// aux seuls comptes qui l'ont demandé (profil.auto dans leur sauvegarde) et aux adresses permises (adresse du compte ou liste profil.mails).
// Le bilan est calculé ici à partir des données synchronisées ; le rapport PDF complet reste dans l'application.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { envoyer } from './smtp.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const APP = 'https://placidon.github.io/suivi-compteur/';
const JOUR = 86400e3;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const f = (n: number, d = 0) => n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/ | /g, ' ');
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const jfr = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// Périodes dues, en heure du Cameroun (UTC+1)
function periodes(maintenant: Date) {
  const loc = new Date(maintenant.getTime() + 3600e3);           // « horloge » locale lue en UTC
  const auj = new Date(Date.UTC(loc.getUTCFullYear(), loc.getUTCMonth(), loc.getUTCDate()));
  const lundi = new Date(auj.getTime() - ((auj.getUTCDay() + 6) % 7) * JOUR);
  const sem = { type: 'semaine', d0: iso(new Date(lundi.getTime() - 7 * JOUR)), d1: iso(new Date(lundi.getTime() - JOUR)) };
  const m0 = new Date(Date.UTC(loc.getUTCFullYear(), loc.getUTCMonth() - 1, 1)), m1 = new Date(Date.UTC(loc.getUTCFullYear(), loc.getUTCMonth(), 0));
  const mois = { type: 'mois', d0: iso(m0), d1: iso(m1) };
  return { heure: loc.getUTCHours(), sem, mois };
}

type Cpt = { nom?: string; num?: string; recharges?: any[]; releves?: any[]; coupures?: any[] };
function bilan(c: Cpt, d0: string, d1: string) {
  const a0 = d0 + 'T00:00', a1 = d1 + 'T23:59', dans = (dt: string) => !!dt && dt >= a0 && dt <= a1;
  const R = (c.recharges || []).filter((r) => dans(r.dt)).sort((a, b) => a.dt.localeCompare(b.dt));
  const V = (c.releves || []).filter((v) => dans(v.dt)).sort((a, b) => a.dt.localeCompare(b.dt));
  const K = (c.coupures || []).filter((k) => k.date >= d0 && k.date <= d1);
  const fc = R.reduce((s, r) => s + (+r.montant || 0), 0);
  const kwConnus = R.filter((r) => r.kwh != null), kw = kwConnus.reduce((s, r) => s + (+r.kwh || 0), 0);
  const VT = V.filter((v) => v.total != null);
  let conso: number | null = null, parJour: number | null = null;
  if (VT.length >= 2) {
    conso = VT[VT.length - 1].total - VT[0].total;
    const j = (new Date(VT[VT.length - 1].dt).getTime() - new Date(VT[0].dt).getTime()) / JOUR;
    parJour = j >= 0.25 ? conso / j : null;
  }
  const tous = (c.releves || []).filter((v) => v.dt && v.dt <= a1).sort((a, b) => a.dt.localeCompare(b.dt));
  const dernier = tous[tous.length - 1];
  return { R, V, K, fc, kw, kwManque: R.length - kwConnus.length, conso, parJour, dernier };
}

function corps(nomUser: string, P: { type: string; d0: string; d1: string }, cpts: Cpt[]) {
  const titre = P.type === 'semaine' ? 'Bilan de la semaine' : 'Bilan du mois';
  const per = `du ${jfr(P.d0)} au ${jfr(P.d1)}`;
  let html = `<div style="font-family:Arial,sans-serif;max-width:620px;color:#111">
<h2 style="color:#0b6e4f;margin:0 0 4px">⚡ ${titre}</h2><p style="margin:0 0 14px;color:#555">${esc(per)}${nomUser ? ' — ' + esc(nomUser) : ''}</p>`;
  let texte = `${titre} ${per}\n`;
  for (const c of cpts) {
    const b = bilan(c, P.d0, P.d1);
    const L: [string, string][] = [
      ['Recharges', b.R.length ? `${b.R.length} — ${f(b.fc)} FCFA${b.kw ? ' — ' + f(b.kw, 2) + ' kWh' : ''}${b.kwManque ? ` (${b.kwManque} sans kWh du reçu)` : ''}` : 'aucune'],
      ['Relevés du boîtier', b.V.length ? String(b.V.length) : 'aucun'],
      ['Consommation', b.conso != null ? `${f(b.conso, 2)} kWh${b.parJour != null ? ` (≈ ${f(b.parJour, 2)} kWh par jour)` : ''}` : 'non calculable (il faut deux relevés avec le total 15.8.0)'],
      ['Dernier crédit relevé', b.dernier ? `${f(+b.dernier.kwh, 2)} kWh le ${new Date(b.dernier.dt).toLocaleDateString('fr-FR')}` : '—'],
      ['Coupures notées', b.K.length ? String(b.K.length) : 'aucune'],
    ];
    html += `<h3 style="font-size:15px;border-bottom:2px solid #0b6e4f;padding-bottom:3px;margin:18px 0 6px">${esc(c.nom || 'Compteur')}${c.num ? ` <span style="font-weight:normal;color:#555">— n° ${esc(c.num)}</span>` : ''}</h3>
<table style="border-collapse:collapse;width:100%;font-size:14px">${L.map(([k, v]) => `<tr><td style="padding:5px 8px;border:1px solid #ddd;background:#eef6f2;width:42%">${k}</td><td style="padding:5px 8px;border:1px solid #ddd">${esc(v)}</td></tr>`).join('')}</table>`;
    texte += `\n${c.nom || 'Compteur'}${c.num ? ' — n° ' + c.num : ''}\n` + L.map(([k, v]) => `  ${k} : ${v}`).join('\n') + '\n';
  }
  html += `<p style="margin-top:18px;font-size:13px;color:#555">Le rapport PDF détaillé (graphiques, contrôle du compteur, photos) se prépare dans l'application : <a href="${APP}">Rapports</a>.<br>Pour ne plus recevoir ce bilan : application → Rapports → Rapports automatiques.</p></div>`;
  texte += `\nRapport PDF détaillé : ${APP} (Rapports).\nPour ne plus recevoir ce bilan : application → Rapports → Rapports automatiques.\n— Alerte Coupure 237`;
  return { sujet: `${titre} — ${per} — Alerte Coupure 237`, texte, html };
}

Deno.serve(async () => {
  const user_ = Deno.env.get('MAIL_USER'), pass = (Deno.env.get('MAIL_PASS') || '').replace(/\s+/g, '');
  if (!user_ || !pass) return new Response(JSON.stringify({ code: 'config' }), { status: 503 });
  const { heure, sem, mois } = periodes(new Date());
  if (heure < 7 || heure >= 21) return new Response(JSON.stringify({ ok: true, envoyes: 0, raison: 'nuit' }));
  const { data: S } = await db.from('sauvegardes').select('user_id, donnees');
  let envoyes = 0;
  const erreurs: string[] = [];
  for (const s of S || []) {
    const pf = (s.donnees && s.donnees.profil) || {}, auto = pf.auto || {};
    const dus = [auto.semaine && sem, auto.mois && mois].filter(Boolean) as { type: string; d0: string; d1: string }[];
    if (!dus.length) continue;
    const { data: u } = await db.auth.admin.getUserById(s.user_id);
    const email = u && u.user && u.user.email && u.user.email.toLowerCase();
    if (!email) continue;
    const permis = [email, ...((pf.mails || []) as string[]).slice(0, 5).map((x) => String(x).trim().toLowerCase())];
    const a = [...new Set(((auto.a && auto.a.length ? auto.a : [email]) as string[]).map((x) => String(x).trim().toLowerCase()))].filter((x) => permis.includes(x));
    if (!a.length) continue;
    const cpts = ((s.donnees.compteurs || []) as Cpt[]).filter((c) => (c.recharges || []).length || (c.releves || []).length);
    if (!cpts.length) continue;
    for (const P of dus) {
      const cle = `${P.type}-${P.d0}`;
      const { data: pris } = await db.from('rapports_auto').upsert({ user_id: s.user_id, cle }, { onConflict: 'user_id,cle', ignoreDuplicates: true }).select();
      if (!pris || !pris.length) continue;                       // déjà envoyé (ou en cours ailleurs)
      try {
        const m = corps(pf.nom || '', P, cpts);
        await envoyer(user_, pass, { de: user_, nomDe: 'Alerte Coupure 237', a, repondreA: email, ...m });
        envoyes++;
      } catch (e) {
        erreurs.push(`${cle} : ${(e as Error).message || e}`);
        await db.from('rapports_auto').delete().eq('user_id', s.user_id).eq('cle', cle);   // on réessaiera à l'heure suivante
      }
    }
  }
  if (erreurs.length) console.log('rapport-auto : ' + erreurs.join(' | '));
  return new Response(JSON.stringify({ ok: true, envoyes, erreurs: erreurs.length }), { headers: { 'Content-Type': 'application/json' } });
});
