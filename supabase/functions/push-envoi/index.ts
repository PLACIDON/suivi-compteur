// Envoi des notifications d'Alerte Coupure 237 (rappel de relevé, alerte crédit, pré-alerte avant coupure, essai).
// Copie du code déployé sur Supabase (fonction « push-envoi », verify_jwt désactivé).
// Appelée chaque minute par pg_cron, et par l'application juste après une demande d'essai.
// Sans risque si quelqu'un l'appelle : elle n'envoie que ce qui est dû, aux abonnés enregistrés.
// La paire de clés VAPID est créée ici au premier appel et reste dans la base (table push_cles, illisible côté public).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import webpush from 'npm:web-push@3.6.7';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const APP = 'https://placidon.github.io/suivi-compteur/';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, apikey, authorization', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };

async function cles() {
  const { data } = await db.from('push_cles').select('publique, privee').eq('id', 1).maybeSingle();
  if (data) return data;
  const k = webpush.generateVAPIDKeys();
  const { error } = await db.from('push_cles').insert({ id: 1, publique: k.publicKey, privee: k.privateKey });
  if (error) { const r = await db.from('push_cles').select('publique, privee').eq('id', 1).single(); return r.data!; }
  return { publique: k.publicKey, privee: k.privateKey };
}

const RAPPEL = {
  fr: { titre: '⚡ Relevé du compteur', corps: 'Tapez 801 puis ↵ sur le boîtier, puis lisez-le avec la caméra dans l\'application.' },
  en: { titre: '⚡ Meter reading', corps: 'Type 801 then ↵ on the keypad, then read it with the camera in the app.' },
};
// rappel avec la tension (réglage « Le rappel de relevé me demande aussi la tension »)
const RAPPEL_TENSION = {
  fr: { titre: '⚡ Relevé du compteur et tension', corps: 'Tapez 801 puis ↵, puis 870 puis ↵ (tension) sur le boîtier, et lisez-les avec la caméra dans l\'application.' },
  en: { titre: '⚡ Meter reading and voltage', corps: 'Type 801 then ↵, then 870 then ↵ (voltage) on the keypad, and read them with the camera in the app.' },
};
const ESSAI = {
  fr: { titre: '✅ Notifications activées', corps: 'Alerte Coupure 237 pourra vous prévenir même application fermée.' },
  en: { titre: '✅ Notifications enabled', corps: 'Alerte Coupure 237 can now warn you even when the app is closed.' },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const K = await cles();
  webpush.setVapidDetails('mailto:alerte-coupure-237@users.noreply.github.com', K.publique, K.privee);
  const now = new Date();
  const { data: A, error } = await db.from('push_abonnes').select('*');
  if (error) return new Response(JSON.stringify({ erreur: error.message }), { status: 500, headers: cors });
  let envoyes = 0, supprimes = 0;
  for (const a of A ?? []) {
    const L = a.langue === 'en' ? 'en' : 'fr';
    const msgs: { titre: string; corps: string; tag: string }[] = [];
    const maj: Record<string, unknown> = {};
    // essai
    if (a.essai_demande) {
      const d = now.getTime() - new Date(a.essai_demande).getTime();   // < 0 : essai programmé plus tard
      if (d >= 0) { if (d < 15 * 60e3) msgs.push({ ...ESSAI[L], tag: 'essai' }); maj.essai_demande = null; }
    }
    // alerte crédit
    if (a.alerte_quand && !a.alerte_envoyee && new Date(a.alerte_quand) <= now) {
      if (now.getTime() - new Date(a.alerte_quand).getTime() < 24 * 3600e3) msgs.push({ titre: a.alerte_titre || '⚠', corps: a.alerte_corps || '', tag: 'credit' });
      maj.alerte_envoyee = true;
    }
    // rappel de relevé, à l'heure locale de l'abonné (fenêtre de 2 h pour rattraper un retard)
    if (a.rappel_heure) {
      const loc = new Date(now.getTime() + a.tz * 60e3);
      const jour = loc.toISOString().slice(0, 10), iso = ((loc.getUTCDay() + 6) % 7) + 1;
      const [h, m] = String(a.rappel_heure).split(':').map(Number);
      const minutes = loc.getUTCHours() * 60 + loc.getUTCMinutes() - (h * 60 + m);
      // pas de rattrapage pour une heure déjà passée au moment où le rappel a été réglé
      const prevu = now.getTime() - minutes * 60e3, regle = a.rappel_maj ? new Date(a.rappel_maj).getTime() - 90e3 : 0;
      if ((a.rappel_jours ?? []).includes(iso) && minutes >= 0 && minutes < 120 && a.dernier_rappel !== jour && prevu >= regle) {
        msgs.push({ ...(a.rappel_tension ? RAPPEL_TENSION : RAPPEL)[L], tag: 'rappel' }); maj.dernier_rappel = jour;
      }
    }
    // pré-alertes avant les coupures programmées (liste préparée par l'application : push_coupures)
    const parties = new Set<string>(a.coupures_envoyees ?? []);
    let nouvelles = false;
    for (const c of Array.isArray(a.coupures) ? a.coupures : []) {
      if (!c?.k || parties.has(c.k) || new Date(c.quand).getTime() > now.getTime()) continue;
      parties.add(c.k); nouvelles = true;
      // pas de pré-alerte pour une coupure dont l'heure est déjà passée
      if (now.getTime() < new Date(c.debut).getTime()) msgs.push({ titre: c.titre || '⚡', corps: c.corps || '', tag: 'coupure-' + String(c.k).slice(0, 40) });
    }
    if (nouvelles) maj.coupures_envoyees = [...parties].slice(-60);
    if (!msgs.length) { if (nouvelles) await db.from('push_abonnes').update(maj).eq('endpoint', a.endpoint); continue; }
    let mort = false;
    const journal: { t: string; titre: string; ok: boolean; code: number }[] = [];
    for (const msg of msgs) {
      try {
        const r = await webpush.sendNotification({ endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } },
          JSON.stringify({ titre: msg.titre, corps: msg.corps, tag: msg.tag, url: APP }), { TTL: 6 * 3600, urgency: 'high' });
        envoyes++;
        journal.push({ t: new Date().toISOString(), titre: msg.titre, ok: true, code: r.statusCode });
      } catch (e) {
        const s = (e as { statusCode?: number }).statusCode ?? 0;
        if (s === 404 || s === 410) { mort = true; break; }
        console.log('échec envoi', s, String((e as { body?: string }).body ?? '').slice(0, 200));
        journal.push({ t: new Date().toISOString(), titre: msg.titre, ok: false, code: s });
      }
    }
    if (journal.length) maj.journal = [...journal.reverse(), ...(Array.isArray(a.journal) ? a.journal : [])].slice(0, 30);
    if (mort) { await db.from('push_abonnes').delete().eq('endpoint', a.endpoint); supprimes++; }
    else await db.from('push_abonnes').update(maj).eq('endpoint', a.endpoint);
  }
  return new Response(JSON.stringify({ abonnes: A?.length ?? 0, envoyes, supprimes }), { headers: { ...cors, 'Content-Type': 'application/json' } });
});
