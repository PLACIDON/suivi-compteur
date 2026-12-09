// Envoi par e-mail d'un rapport PDF d'Alerte Coupure 237.
// Copie du code déployé sur Supabase (fonction « rapport-mail », verify_jwt activé : seul un utilisateur connecté peut l'appeler).
// Destinataires permis : l'adresse du compte, ou une adresse de la liste enregistrée dans sa sauvegarde (profil.mails, 5 au plus).
// Au plus 10 envois par compte et par 24 h (table rapports_envois). PDF de 6 Mo au plus.
// Secrets à créer dans Supabase (Edge Functions → Secrets) : MAIL_USER (adresse Gmail) et MAIL_PASS (mot de passe d'application de 16 lettres).
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import nodemailer from 'npm:nodemailer@6.9.16';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, apikey, authorization', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const rep = (status: number, corps: unknown) => new Response(JSON.stringify(corps), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const MAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]{2,}$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return rep(405, { code: 'methode' });
  // qui appelle : l'utilisateur du jeton
  const jeton = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const moi = createClient(URL_, ANON, { auth: { persistSession: false }, global: { headers: { Authorization: 'Bearer ' + jeton } } });
  const { data: u } = await moi.auth.getUser(jeton);
  const user = u && u.user;
  if (!user || !user.email) return rep(401, { code: 'auth' });
  const user_ = Deno.env.get('MAIL_USER'), pass = (Deno.env.get('MAIL_PASS') || '').replace(/\s+/g, '');
  if (!user_ || !pass) return rep(503, { code: 'config', message: "L'envoi d'e-mails n'est pas encore réglé." });

  let b: { a?: string; nom?: string; sujet?: string; texte?: string; pdf?: string };
  try { b = await req.json(); } catch (_) { return rep(400, { code: 'corps' }); }
  const a = String(b.a || '').trim().toLowerCase();
  if (!MAIL.test(a) || a.length > 120) return rep(400, { code: 'adresse' });

  // destinataire permis : l'adresse du compte, ou une adresse de sa liste (lue dans sa sauvegarde, sous RLS)
  if (a !== user.email.toLowerCase()) {
    const { data: s } = await moi.from('sauvegardes').select('donnees').eq('user_id', user.id).maybeSingle();
    const liste = ((s && s.donnees && s.donnees.profil && s.donnees.profil.mails) || []).slice(0, 5).map((x: string) => String(x).trim().toLowerCase());
    if (!liste.includes(a)) return rep(403, { code: 'liste' });
  }

  const pdf = String(b.pdf || '');
  if (!pdf || pdf.length > 8_000_000 || !/^[A-Za-z0-9+/=]+$/.test(pdf)) return rep(413, { code: 'taille' });
  const octets = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
  if (String.fromCharCode(...octets.slice(0, 5)) !== '%PDF-') return rep(400, { code: 'pdf' });

  // au plus 10 envois par 24 h
  const depuis = new Date(Date.now() - 86400e3).toISOString();
  const { count } = await admin.from('rapports_envois').select('id', { count: 'exact', head: true }).eq('user_id', user.id).gte('quand', depuis);
  if ((count || 0) >= 10) return rep(429, { code: 'limite' });

  const nom = (String(b.nom || 'Rapport.pdf').replace(/[^\w\-. ]+/g, '').slice(0, 100) || 'Rapport') .replace(/(\.pdf)?$/i, '.pdf');
  const sujet = String(b.sujet || 'Rapport Alerte Coupure 237').replace(/[\r\n]+/g, ' ').slice(0, 150);
  const texte = String(b.texte || '').slice(0, 2000) +
    `\n\nEnvoyé depuis l'application Alerte Coupure 237 à la demande de ${user.email}.\n— Alerte Coupure 237`;
  try {
    const t = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: user_, pass } });
    await t.sendMail({ from: `Alerte Coupure 237 <${user_}>`, to: a, replyTo: user.email, subject: sujet, text: texte, attachments: [{ filename: nom, content: octets, contentType: 'application/pdf' }] });
  } catch (e) {
    console.log('envoi impossible : ' + ((e && (e as Error).message) || e));
    return rep(502, { code: 'envoi' });
  }
  await admin.from('rapports_envois').insert({ user_id: user.id });
  return rep(200, { ok: true });
});
