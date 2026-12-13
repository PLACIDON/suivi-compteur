// Alertes par e-mail pour les usagers inscrits dans l'application.
// Secours à la main seulement : les envois automatiques partent de Supabase (supabase/functions/alertes-abonnes).
//   node abonnes.mjs confirmations   envoie l'e-mail de confirmation aux nouvelles inscriptions
//   node abonnes.mjs alertes         envoie le programme des coupures aux abonnés confirmés
// Secrets attendus : SUPABASE_KEY (clé secrète de la base), MAIL_USER et MAIL_PASS (compte d'envoi).
// Le journal de cette tâche est public : on n'y écrit jamais d'adresse ni de quartier, seulement des nombres.
import { execSync } from 'node:child_process';
import { creneau, reserver, liberer } from './creneau.mjs';

const mode = process.argv[2];
const BASE = 'https://byezbuxezwhfjyomnial.supabase.co/rest/v1';
const SITE = 'https://placidon.github.io/suivi-compteur/';
const { MAIL_USER, MAIL_PASS } = process.env;
// La clé est nettoyée des espaces et retours à la ligne pris par erreur en la copiant.
const SUPABASE_KEY = (process.env.SUPABASE_KEY || '').replace(/\s+/g, '');
const essai = process.env.ESSAI === 'true';
const MAX = 400;   // plafond d'envois par exécution : un compte Gmail est limité à environ 500 messages par jour

if (!['confirmations', 'alertes'].includes(mode)) { console.log('Usage : node abonnes.mjs confirmations|alertes'); process.exit(1); }
if (!SUPABASE_KEY) { console.log("Secret SUPABASE_KEY absent : les alertes des usagers ne sont pas activées."); process.exit(0); }
// Contrôle de forme, sans jamais afficher la clé : une clé copiée masquée contient des points (•) et ne peut pas marcher.
if (!/^(sb_secret_[A-Za-z0-9_-]{10,}|eyJ[A-Za-z0-9._-]{20,})$/.test(SUPABASE_KEY)) {
  console.log(`Le secret SUPABASE_KEY est mal copié : ${SUPABASE_KEY.length} caractères, `
    + `${SUPABASE_KEY.startsWith('sb_secret_') ? 'commence bien par sb_secret_' : 'ne commence pas par sb_secret_'}, `
    + `${/[•●∙·*]/.test(SUPABASE_KEY) ? 'contient des points de masquage' : 'sans point de masquage'}, `
    + `${/[^\x21-\x7e]/.test(SUPABASE_KEY) ? 'contient des caractères inattendus' : 'caractères ordinaires'}.`);
  process.exit(1);
}
if (!MAIL_USER || !MAIL_PASS) { console.log('Secrets MAIL_USER ou MAIL_PASS absents.'); process.exit(1); }

async function base(chemin, options = {}) {
  const r = await fetch(BASE + chemin, { ...options, headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(options.headers || {}) } });
  if (!r.ok) throw new Error('La base a répondu ' + r.status + ' : ' + (await r.text()).slice(0, 200));
  return r.status === 204 ? null : r.json();
}

let transport;
async function envoyer(a, sujet, texte) {
  // Essai sur un ordinateur uniquement (jamais dans GitHub) : affiche le message au lieu de l'envoyer.
  if (process.env.SIMULATION && !process.env.GITHUB_ACTIONS) { console.log('--- ' + sujet + '\n' + texte + '\n'); return; }
  if (!transport) {
    let nodemailer;
    try { nodemailer = (await import('nodemailer')).default; }
    catch (e) { execSync('npm install nodemailer --no-save --silent', { stdio: 'ignore' }); nodemailer = (await import('nodemailer')).default; }
    transport = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: MAIL_USER, pass: MAIL_PASS } });
  }
  const stop = SITE + '?stop=' + a.jeton;
  await transport.sendMail({
    from: `Alerte Coupure 237 <${MAIL_USER}>`, to: a.email, subject: sujet, text: texte,
    headers: { 'List-Unsubscribe': `<${stop}>` },
  });
}
const en = a => a.langue === 'en';
const pied = a => en(a)
  ? `\n\nTo stop receiving these alerts: ${SITE}?stop=${a.jeton}\n— Alerte Coupure 237`
  : `\n\nPour ne plus recevoir ces alertes : ${SITE}?stop=${a.jeton}\n— Alerte Coupure 237`;

// ---------- Confirmations ----------
if (mode === 'confirmations') {
  const L = await base('/abonnes?select=id,email,jeton,langue,quartiers&confirme=eq.false&confirmation_envoyee=is.null&order=id&limit=' + MAX);
  let ok = 0, rate = 0;
  for (const a of L) {
    const lien = SITE + '?confirmer=' + a.jeton;
    const texte = en(a)
      ? `Hello,\n\nThis address was registered on Alerte Coupure 237 to receive power outage alerts for: ${a.quartiers}.\n\nTo activate the alerts, open this link:\n${lien}\n\nIf you did not ask for this, ignore this message: nothing will be sent to you.` + pied(a)
      : `Bonjour,\n\nCette adresse a été inscrite sur Alerte Coupure 237 pour recevoir les alertes de coupure d'électricité de : ${a.quartiers}.\n\nPour activer les alertes, ouvrez ce lien :\n${lien}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message : rien ne vous sera envoyé.` + pied(a);
    try {
      await envoyer(a, en(a) ? 'Confirm your outage alerts' : 'Confirmez vos alertes de coupure', texte);
      await base('/abonnes?id=eq.' + a.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ confirmation_envoyee: new Date().toISOString() }) });
      ok++;
    } catch (e) { rate++; }
  }
  console.log(`${L.length} inscription(s) à confirmer, ${ok} e-mail(s) envoyé(s), ${rate} échec(s).`);
  process.exit(0);
}

// ---------- Alertes ----------
const norm = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const txt = v => String(v ?? '').trim();
const abonnes = await base('/abonnes?select=email,jeton,langue,zone,quartiers&confirme=eq.true&order=id');
if (!abonnes.length) { console.log('Aucun abonné confirmé.'); process.exit(0); }

// Les régions Centre et Littoral contiennent déjà Yaoundé et Douala : dix lectures couvrent tout le pays.
async function lireRegion(id) {
  const r = await fetch('https://alert.eneo.cm/ajaxOutage.php', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'region=' + id });
  if (!r.ok) throw new Error('Le site officiel a répondu ' + r.status);
  const j = await r.json();
  if (!Array.isArray(j.data)) throw new Error('Réponse inattendue du site officiel.');
  return j.data;
}
let brut;
try { brut = (await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(lireRegion))).flat(); }
catch (e) { console.log(e.message); process.exit(1); }

// Dates à l'heure du Cameroun (UTC+1) : le matin on annonce le jour même, le soir le lendemain.
// La tâche passe plusieurs fois par créneau (GitHub la lance avec retard) : un seul envoi par créneau.
const C = creneau(), { auj, dem, soir } = C, cle = 'abonnes-' + C.nom;
if (!essai && !(await reserver(SUPABASE_KEY, cle))) { console.log('Alertes de ce créneau déjà envoyées.'); process.exit(0); }
const jours = essai ? [auj, dem] : soir ? [dem] : [auj];
const lignes = brut
  .map(x => ({ date: txt(x.prog_date), deb: txt(x.prog_heure_debut).slice(0, 5), fin: txt(x.prog_heure_fin).slice(0, 5), lieu: txt(x.quartier), nl: norm(x.quartier), ville: txt(x.ville), nv: norm(x.ville), nr: norm(x.region), obs: txt(x.observations) }))
  .filter(x => jours.includes(x.date));

let envoyes = 0, sans = 0, rate = 0;
for (const a of abonnes) {
  if (envoyes >= MAX) break;
  const nqs = a.quartiers.split(/[,;]/).map(norm).filter(n => n.length >= 2);
  const z = a.zone || '', nz = z.slice(2);
  const L = lignes.filter(x => nqs.some(n => x.nl.includes(n)) && (!z || (z[0] === 'v' ? x.nv === nz : x.nr === nz)));
  const groupes = new Map();
  for (const x of L) {
    const k = [x.date, x.deb, x.fin, x.obs, x.ville].join('|');
    if (!groupes.has(k)) groupes.set(k, { ...x, lieux: [] });
    const g = groupes.get(k);
    if (x.lieu && !g.lieux.includes(x.lieu)) g.lieux.push(x.lieu);
  }
  const G = [...groupes.values()].sort((p, q) => (p.date + p.deb).localeCompare(q.date + q.deb));
  if (!G.length) { sans++; continue; }
  const E = en(a);
  const jour = d => new Date(d + 'T12:00:00Z').toLocaleDateString(E ? 'en-GB' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  let corps = E ? `Official outage schedule for “${a.quartiers}”.\n\n` : `Programme officiel des coupures pour « ${a.quartiers} ».\n\n`;
  corps += G.map(g => E
    ? `- ${jour(g.date)}, from ${g.deb} to ${g.fin}\n  Places: ${g.lieux.join(', ')}${g.ville ? ' (' + g.ville + ')' : ''}\n  Reason: ${g.obs}`
    : `- ${jour(g.date)}, de ${g.deb} à ${g.fin}\n  Lieux : ${g.lieux.join(', ')}${g.ville ? ' (' + g.ville + ')' : ''}\n  Motif : ${g.obs}`).join('\n\n');
  corps += E
    ? '\n\nFor load shedding, the window shows when the outage may start; it can last several hours longer.\nSource: https://alert.eneo.cm — the schedule may change without notice.'
    : '\n\nPour un rationnement, la plage indique quand la coupure peut commencer ; elle peut durer plusieurs heures au-delà.\nSource : https://alert.eneo.cm — le programme peut changer sans préavis.';
  const quand = E ? (G[0].date === auj ? 'today' : 'tomorrow') : (G[0].date === auj ? "aujourd'hui" : 'demain');
  const sujet = (E ? `Outage announced in ${G[0].lieux[0]}: ${quand} ${G[0].deb}–${G[0].fin}` : `Coupure annoncée à ${G[0].lieux[0]} : ${quand} ${G[0].deb}–${G[0].fin}`) + (G.length > 1 ? ` (+${G.length - 1})` : '');
  try { await envoyer(a, sujet, corps + pied(a)); envoyes++; } catch (e) { rate++; }
}
console.log(`${abonnes.length} abonné(s) confirmé(s), ${envoyes} alerte(s) envoyée(s), ${sans} sans coupure annoncée, ${rate} échec(s).`);
// Rien n'est parti alors qu'il y avait à envoyer : le passage suivant réessaiera.
if (!essai && rate && !envoyes) await liberer(SUPABASE_KEY, cle);
