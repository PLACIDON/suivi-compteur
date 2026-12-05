// Copie de netlify/functions/agenda.mjs pour Supabase : une adresse hors de l'application, que l'iPhone ouvre dans Safari (qui sait ajouter au calendrier).
// Fabrique un événement d'agenda (.ics) pour Alerte Coupure 237.
// Aucune donnée personnelle : seulement une heure, des jours, une date et des nombres.
//   ?type=releve&d=20261206&h=1345&j=MO,TU,WE,TH,FR,SA,SU&lang=fr   rappel de relevé, répété
//   ?type=credit&d=20261209&h=0800&k=12.5&f=20261210T1400&n=c1&lang=fr   alerte « crédit bientôt épuisé », une fois
const JOURS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const plier = l => { const o = []; let c = ''; for (const ch of l) { if (new TextEncoder().encode(c + ch).length > (o.length ? 74 : 75)) { o.push(c); c = ''; } c += ch; } o.push(c); return o.join('\r\n '); };
const txt = s => String(s).replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n');

Deno.serve(async (req) => {
  const q = new URL(req.url).searchParams, en = q.get('lang') === 'en';
  const d = /^\d{8}$/.test(q.get('d') || '') ? q.get('d') : null, h = /^\d{4}$/.test(q.get('h') || '') ? q.get('h') : null;
  if (!d || !h || +h.slice(0, 2) > 23 || +h.slice(2) > 59) return new Response('Paramètres invalides', { status: 400 });
  const maj = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const app = 'https://placidon.github.io/suivi-compteur/';
  let ev;
  if (q.get('type') === 'releve') {
    const j = (q.get('j') || '').split(',').filter(x => JOURS.includes(x));
    if (!j.length) return new Response('Aucun jour choisi', { status: 400 });
    ev = [`UID:releve-compteur@alerte-coupure-237`, `DTSTART:${d}T${h}00`, 'DURATION:PT5M',
      j.length === 7 ? 'RRULE:FREQ=DAILY' : `RRULE:FREQ=WEEKLY;BYDAY=${j.join(',')}`,
      'SUMMARY:' + txt(en ? '⚡ Meter reading (801 ↵)' : '⚡ Relevé du compteur (801 ↵)'),
      'DESCRIPTION:' + txt(en ? 'Type 801 then ↵ on the keypad, then open Alerte Coupure 237 > Readings > Read the keypad with the camera.\n' + app
                              : 'Tapez 801 puis ↵ sur le boîtier, puis ouvrez Alerte Coupure 237 > Relevés > Lire le boîtier avec la caméra.\n' + app),
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + txt(en ? 'Meter reading' : 'Relevé du compteur'), 'TRIGGER:PT0M', 'END:VALARM'];
  } else if (q.get('type') === 'credit') {
    const k = Math.max(0, +q.get('k') || 0).toFixed(1), f = /^\d{8}T\d{4}$/.test(q.get('f') || '') ? q.get('f') : null;
    const n = (q.get('n') || 'c').replace(/[^a-z0-9]/gi, '').slice(0, 24);
    const fin = f ? `${f.slice(6, 8)}/${f.slice(4, 6)} ${f.slice(9, 11)}:${f.slice(11)}` : '';
    ev = [`UID:alerte-credit-${n}@alerte-coupure-237`, `SEQUENCE:${Math.floor(Date.now() / 1000)}`, `DTSTART:${d}T${h}00`, 'DURATION:PT15M',
      'SUMMARY:' + txt(en ? '⚠ Meter credit running low: top up' : '⚠ Crédit du compteur bientôt épuisé : rechargez'),
      'DESCRIPTION:' + txt((en ? `About ${k} kWh left at this time. Expected cut-off around ${fin}.\nTap 801 ↵ to check, then record a reading in the app.\n`
                              : `Il reste environ ${k} kWh à ce moment. Coupure prévue vers le ${fin}.\nTapez 801 ↵ pour vérifier, puis faites un relevé dans l'application.\n`) + app),
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + txt(en ? 'Top up your meter' : 'Rechargez votre compteur'), 'TRIGGER:PT0M', 'END:VALARM'];
  } else return new Response('Type inconnu', { status: 400 });
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Alerte Coupure 237//Agenda//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `DTSTAMP:${maj}`, ...ev, 'END:VEVENT', 'END:VCALENDAR'].map(plier).join('\r\n') + '\r\n';
  return new Response(ics, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': `inline; filename="${q.get('type') === 'releve' ? 'rappel-releve' : 'alerte-credit'}.ics"`, 'Cache-Control': 'no-store' } });
});
