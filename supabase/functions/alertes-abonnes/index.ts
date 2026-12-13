// Alertes par e-mail des usagers inscrits dans l'application (remplace les tâches GitHub, lancées avec des heures de retard).
// Copie du code déployé sur Supabase (fonction « alertes-abonnes », verify_jwt désactivé). Appelée toutes les 5 minutes par pg_cron.
// À chaque appel :
//   1. confirmations : envoie l'e-mail de confirmation aux nouvelles inscriptions (une seule fois, colonne confirmation_envoyee) ;
//   2. alertes : de 6 h à 8 h 59 (programme du jour) et de 18 h à 20 h 59 (programme du lendemain), heure du Cameroun,
//      envoie le programme officiel des coupures aux abonnés confirmés, une seule fois par créneau (table alertes_envois).
// Sans risque si quelqu'un l'appelle : elle n'envoie que ce qui est dû, une seule fois, et ne renvoie que des nombres.
// Essai sans aucun envoi : POST {"essai": true} → nombre de lignes lues, d'abonnés et d'alertes qui partiraient.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { envoyer } from './smtp.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const SITE = 'https://placidon.github.io/suivi-compteur/';
const MAX = 400; // plafond d'envois par appel : un compte Gmail est limité à environ 500 messages par jour

type Abonne = { id?: number; email: string; jeton: string; langue: string | null; zone?: string | null; quartiers: string };
const en = (a: Abonne) => a.langue === 'en';
const pied = (a: Abonne) => en(a)
  ? `\n\nTo stop receiving these alerts: ${SITE}?stop=${a.jeton}\n— Alerte Coupure 237`
  : `\n\nPour ne plus recevoir ces alertes : ${SITE}?stop=${a.jeton}\n— Alerte Coupure 237`;
const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const txt = (v: unknown) => String(v ?? '').trim();

function mailer() {
  const user = Deno.env.get('MAIL_USER') || '', pass = (Deno.env.get('MAIL_PASS') || '').replace(/\s+/g, '');
  if (!user || !pass) throw new Error('Secrets MAIL_USER ou MAIL_PASS absents.');
  return (a: Abonne, sujet: string, texte: string) => envoyer(user, pass, {
    de: user, nomDe: 'Alerte Coupure 237', a: [a.email], sujet, texte,
    entetes: { 'List-Unsubscribe': `<${SITE}?stop=${a.jeton}>` },
  }, 30000);
}

// Heure du Cameroun (UTC+1). Matin (6 h – 8 h 59) : coupures du jour ; soir (18 h – 20 h 59) : coupures du lendemain.
function creneau(maintenant = Date.now()) {
  const ici = new Date(maintenant + 3600e3), h = ici.getUTCHours();
  const auj = ici.toISOString().slice(0, 10), dem = new Date(ici.getTime() + 86400e3).toISOString().slice(0, 10);
  const soir = h >= 17;
  const ouvert = (h >= 6 && h <= 8) || (h >= 18 && h <= 20);
  return { auj, dem, soir, ouvert, nom: auj + (soir ? '-soir' : '-matin') };
}

async function confirmations(essai: boolean) {
  const { data: L, error } = await db.from('abonnes').select('id,email,jeton,langue,quartiers')
    .eq('confirme', false).is('confirmation_envoyee', null).order('id').limit(MAX);
  if (error) throw new Error('Lecture des inscriptions : ' + error.message);
  if (essai || !L?.length) return { a_confirmer: L?.length || 0, envoyes: 0, echecs: 0 };
  const mail = mailer();
  let ok = 0, rate = 0;
  for (const a of L as Abonne[]) {
    const lien = SITE + '?confirmer=' + a.jeton;
    const texte = en(a)
      ? `Hello,\n\nThis address was registered on Alerte Coupure 237 to receive power outage alerts for: ${a.quartiers}.\n\nTo activate the alerts, open this link:\n${lien}\n\nIf you did not ask for this, ignore this message: nothing will be sent to you.` + pied(a)
      : `Bonjour,\n\nCette adresse a été inscrite sur Alerte Coupure 237 pour recevoir les alertes de coupure d'électricité de : ${a.quartiers}.\n\nPour activer les alertes, ouvrez ce lien :\n${lien}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message : rien ne vous sera envoyé.` + pied(a);
    // On marque d'abord, pour qu'un appel simultané ne l'envoie pas deux fois ; on démarque si l'envoi échoue.
    const { data: pris } = await db.from('abonnes').update({ confirmation_envoyee: new Date().toISOString() })
      .eq('id', a.id).is('confirmation_envoyee', null).select('id');
    if (!pris?.length) continue;
    try { await mail(a, en(a) ? 'Confirm your outage alerts' : 'Confirmez vos alertes de coupure', texte); ok++; }
    catch (_) { rate++; await db.from('abonnes').update({ confirmation_envoyee: null }).eq('id', a.id); }
  }
  return { a_confirmer: L.length, envoyes: ok, echecs: rate };
}

// Les régions Centre et Littoral contiennent déjà Yaoundé et Douala : dix lectures couvrent tout le pays.
async function lireRegion(id: number) {
  const r = await fetch('https://alert.eneo.cm/ajaxOutage.php', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'region=' + id,
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error('Le site officiel a répondu ' + r.status);
  const j = await r.json();
  if (!Array.isArray(j.data)) throw new Error('Réponse inattendue du site officiel.');
  return j.data as Record<string, unknown>[];
}

async function alertes(essai: boolean) {
  const C = creneau(), cle = 'abonnes-' + C.nom;
  if (!essai && !C.ouvert) return { creneau: 'fermé' };
  if (!essai) {
    const { data: fait } = await db.from('alertes_envois').select('creneau').eq('creneau', cle).maybeSingle();
    if (fait) return { creneau: C.nom, deja_envoye: true };
  }
  const { data: abonnes, error } = await db.from('abonnes').select('email,jeton,langue,zone,quartiers').eq('confirme', true).order('id');
  if (error) throw new Error('Lecture des abonnés : ' + error.message);
  if (!abonnes?.length) return { creneau: C.nom, abonnes: 0 };

  const brut = (await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(lireRegion))).flat();
  // Réservation du créneau après la lecture : si le site officiel ne répond pas, l'appel suivant réessaie.
  if (!essai) {
    const { data: pris, error: e } = await db.from('alertes_envois').upsert({ creneau: cle }, { onConflict: 'creneau', ignoreDuplicates: true }).select('creneau');
    if (e) throw new Error('Registre des envois : ' + e.message);
    if (!pris?.length) return { creneau: C.nom, deja_envoye: true };
  }
  const jours = C.soir ? [C.dem] : [C.auj];
  const lignes = brut
    .map((x) => ({ date: txt(x.prog_date), deb: txt(x.prog_heure_debut).slice(0, 5), fin: txt(x.prog_heure_fin).slice(0, 5), lieu: txt(x.quartier), nl: norm(x.quartier), ville: txt(x.ville), nv: norm(x.ville), nr: norm(x.region), obs: txt(x.observations) }))
    .filter((x) => jours.includes(x.date));

  const mail = essai ? null : mailer();
  let envoyes = 0, prevus = 0, sans = 0, rate = 0;
  for (const a of abonnes as Abonne[]) {
    if (envoyes >= MAX) break;
    const nqs = a.quartiers.split(/[,;]/).map(norm).filter((n) => n.length >= 2);
    const z = a.zone || '', nz = z.slice(2);
    const L = lignes.filter((x) => nqs.some((n) => x.nl.includes(n)) && (!z || (z[0] === 'v' ? x.nv === nz : x.nr === nz)));
    const groupes = new Map<string, typeof L[number] & { lieux: string[] }>();
    for (const x of L) {
      const k = [x.date, x.deb, x.fin, x.obs, x.ville].join('|');
      if (!groupes.has(k)) groupes.set(k, { ...x, lieux: [] });
      const g = groupes.get(k)!;
      if (x.lieu && !g.lieux.includes(x.lieu)) g.lieux.push(x.lieu);
    }
    const G = [...groupes.values()].sort((p, q) => (p.date + p.deb).localeCompare(q.date + q.deb));
    if (!G.length) { sans++; continue; }
    prevus++;
    if (!mail) continue;
    const E = en(a);
    const jour = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString(E ? 'en-GB' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    let corps = E ? `Official outage schedule for “${a.quartiers}”.\n\n` : `Programme officiel des coupures pour « ${a.quartiers} ».\n\n`;
    corps += G.map((g) => E
      ? `- ${jour(g.date)}, from ${g.deb} to ${g.fin}\n  Places: ${g.lieux.join(', ')}${g.ville ? ' (' + g.ville + ')' : ''}\n  Reason: ${g.obs}`
      : `- ${jour(g.date)}, de ${g.deb} à ${g.fin}\n  Lieux : ${g.lieux.join(', ')}${g.ville ? ' (' + g.ville + ')' : ''}\n  Motif : ${g.obs}`).join('\n\n');
    corps += E
      ? '\n\nFor load shedding, the window shows when the outage may start; it can last several hours longer.\nSource: https://alert.eneo.cm — the schedule may change without notice.'
      : '\n\nPour un rationnement, la plage indique quand la coupure peut commencer ; elle peut durer plusieurs heures au-delà.\nSource : https://alert.eneo.cm — le programme peut changer sans préavis.';
    const quand = E ? (G[0].date === C.auj ? 'today' : 'tomorrow') : (G[0].date === C.auj ? "aujourd'hui" : 'demain');
    const sujet = (E ? `Outage announced in ${G[0].lieux[0]}: ${quand} ${G[0].deb}–${G[0].fin}` : `Coupure annoncée à ${G[0].lieux[0]} : ${quand} ${G[0].deb}–${G[0].fin}`) + (G.length > 1 ? ` (+${G.length - 1})` : '');
    try { await mail(a, sujet, corps + pied(a)); envoyes++; } catch (_) { rate++; }
  }
  // Rien n'est parti alors qu'il y avait à envoyer : on libère le créneau pour que l'appel suivant réessaie.
  if (!essai && rate && !envoyes) await db.from('alertes_envois').delete().eq('creneau', cle);
  return { creneau: C.nom, lignes_lues: brut.length, lignes_du_jour: lignes.length, abonnes: abonnes.length, alertes_dues: prevus, envoyes, sans_coupure: sans, echecs: rate };
}

Deno.serve(async (req) => {
  let essai = false;
  try { essai = req.method === 'POST' && (await req.json())?.essai === true; } catch (_) { /* corps vide */ }
  const res: Record<string, unknown> = { essai };
  try { res.confirmations = await confirmations(essai); } catch (e) { res.confirmations = { erreur: (e as Error).message }; }
  try { res.alertes = await alertes(essai); } catch (e) { res.alertes = { erreur: (e as Error).message }; }
  console.log(JSON.stringify(res));
  return new Response(JSON.stringify(res), { headers: { 'Content-Type': 'application/json' } });
});
