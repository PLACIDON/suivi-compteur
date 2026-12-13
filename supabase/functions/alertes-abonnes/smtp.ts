// Envoi SMTP direct par Gmail (port 465, TLS), sans bibliothèque : nodemailer restait bloqué dans les fonctions Supabase.
// Copie identique dans rapport-mail/ et rapport-auto/ ; la copie de alertes-abonnes/ ajoute les en-têtes facultatifs (List-Unsubscribe).
export type PieceJointe = { nom: string; octets: Uint8Array; type: string };
export type Message = { de: string; nomDe: string; a: string[]; repondreA?: string; sujet: string; texte: string; html?: string; pieces?: PieceJointe[]; entetes?: Record<string, string> };

const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (o: Uint8Array) => { let s = ''; for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000)); return btoa(s); };
const lignes76 = (s: string) => s.replace(/.{1,76}/g, '$&\r\n');
const enTete = (s: string) => /^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + b64(enc.encode(s)) + '?=';

function mime(m: Message): string {
  const f = 'f' + crypto.randomUUID().replace(/-/g, ''), alt = 'a' + crypto.randomUUID().replace(/-/g, '');
  const h = [
    `From: ${enTete(m.nomDe)} <${m.de}>`, `To: ${m.a.join(', ')}`, ...(m.repondreA ? [`Reply-To: ${m.repondreA}`] : []),
    `Subject: ${enTete(m.sujet)}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomUUID()}@alerte-coupure-237>`, ...Object.entries(m.entetes || {}).map(([k, v]) => `${k}: ${v}`), 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${f}"`, '',
  ];
  let c = h.join('\r\n') + '\r\n';
  c += `--${f}\r\nContent-Type: multipart/alternative; boundary="${alt}"\r\n\r\n`;
  c += `--${alt}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${lignes76(b64(enc.encode(m.texte)))}`;
  if (m.html) c += `--${alt}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${lignes76(b64(enc.encode(m.html)))}`;
  c += `--${alt}--\r\n`;
  for (const p of m.pieces || []) c += `--${f}\r\nContent-Type: ${p.type}; name="${p.nom}"\r\nContent-Disposition: attachment; filename="${p.nom}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${lignes76(b64(p.octets))}`;
  return c + `--${f}--\r\n`;
}

export async function envoyer(user: string, pass: string, m: Message, delaiMs = 60000): Promise<void> {
  const conn = await Deno.connectTls({ hostname: 'smtp.gmail.com', port: 465 });
  const minuterie = setTimeout(() => { try { conn.close(); } catch (_) { /* déjà fermé */ } }, delaiMs);
  let tampon = '';
  const lire = async (attendu: number) => {
    const b = new Uint8Array(4096);
    for (;;) {
      const fin = tampon.match(/(?:^|\r\n)(\d{3}) [^\r\n]*\r\n$/);
      if (fin) { const code = +fin[1], rep = tampon; tampon = ''; if (code !== attendu) throw new Error(`SMTP ${code} : ${rep.trim().slice(0, 200)}`); return; }
      const n = await conn.read(b);
      if (n === null) throw new Error('SMTP : connexion fermée');
      tampon += dec.decode(b.subarray(0, n));
    }
  };
  const ecrire = async (s: string) => { const o = enc.encode(s); let i = 0; while (i < o.length) i += await conn.write(o.subarray(i)); };
  const cmd = async (s: string, attendu: number) => { await ecrire(s + '\r\n'); await lire(attendu); };
  try {
    await lire(220);
    await cmd('EHLO alerte-coupure-237', 250);
    await cmd('AUTH PLAIN ' + btoa('\0' + user + '\0' + pass), 235);
    await cmd(`MAIL FROM:<${user}>`, 250);
    for (const a of m.a) await cmd(`RCPT TO:<${a}>`, 250);
    await cmd('DATA', 354);
    await ecrire(mime({ ...m, de: user }).replace(/\r\n\./g, '\r\n..') + '\r\n.\r\n');
    await lire(250);
    try { await ecrire('QUIT\r\n'); } catch (_) { /* sans importance */ }
  } finally { clearTimeout(minuterie); try { conn.close(); } catch (_) { /* déjà fermé */ } }
}
