// Alerte coupures : lit le programme officiel et prépare l'e-mail (message.txt + sorties pour l'étape d'envoi).
import { appendFileSync, writeFileSync } from 'node:fs';
import { creneau, reserver } from './creneau.mjs';

const q = (process.env.QUARTIER || '').trim();
const zone = (process.env.ZONE || '').trim();
const essai = process.env.ESSAI === 'true';
if (!q) { console.log('Le secret QUARTIER est manquant.'); process.exit(1); }

// Comparaison sans accents, majuscules ni espaces : « Cité Verte » = « CITE VERTE ».
const norm = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const txt = v => String(v ?? '').trim();

// Le site est interrogé par région ; le nom du quartier est cherché ici, car la recherche du site échoue sur un accent manquant.
const REGIONS = { DOUALA: ['X-22'], YAOUNDE: ['X-1'], ADAMAOUA: [1], CENTRE: [2], EST: [3], EXTREMENORD: [4], LITTORAL: [5], OUEST: [6], NORD: [7], NORDOUEST: [8], SUD: [9], SUDOUEST: [10] };
const z = norm(zone);
const ids = REGIONS[z] || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

async function lireRegion(id) {
  const r = await fetch('https://alert.eneo.cm/ajaxOutage.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'region=' + encodeURIComponent(id),
  });
  if (!r.ok) throw new Error('Le site officiel a répondu ' + r.status);
  const j = await r.json();
  if (!Array.isArray(j.data)) throw new Error('Réponse inattendue du site officiel.');
  return j.data;
}

let brut;
try { brut = (await Promise.all(ids.map(lireRegion))).flat(); }
catch (e) { console.log(e.message); process.exit(1); }

// Dates à l'heure du Cameroun (UTC+1) ; le créneau dit s'il faut annoncer le jour même (matin) ou le lendemain (soir).
const C = creneau(), { auj, dem, soir } = C;
const jours = essai ? [auj, dem] : soir ? [dem] : [auj];

// Plusieurs quartiers possibles, séparés par une virgule ou un point-virgule : « Essos, Cité Verte ».
const noms = q.split(/[,;]/).map(s => s.trim()).filter(s => norm(s));
const nqs = noms.map(norm);
const liste = noms.join(', ');
const lignes = brut
  .map(x => ({ date: txt(x.prog_date), deb: txt(x.prog_heure_debut).slice(0, 5), fin: txt(x.prog_heure_fin).slice(0, 5), lieu: txt(x.quartier), ville: txt(x.ville), region: txt(x.region), obs: txt(x.observations) }))
  .filter(x => jours.includes(x.date) && nqs.some(n => norm(x.lieu).includes(n)) && (!z || norm(x.ville) === z || norm(x.region) === z));

const groupes = new Map();
for (const x of lignes) {
  const k = [x.date, x.deb, x.fin, x.obs, x.ville].join('|');
  if (!groupes.has(k)) groupes.set(k, { ...x, lieux: [] });
  const g = groupes.get(k);
  if (x.lieu && !g.lieux.includes(x.lieu)) g.lieux.push(x.lieu);
}
const G = [...groupes.values()].sort((a, b) => (a.date + a.deb).localeCompare(b.date + b.deb));
// Le journal de cette tâche est public : on n'y écrit ni le quartier ni les lieux.
console.log(`${brut.length} ligne(s) reçue(s), ${G.length} plage(s) retenue(s).`);

const jourFr = d => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const quand = essai ? "aujourd'hui et demain" : soir ? 'demain ' + jourFr(dem) : "aujourd'hui " + jourFr(auj);
let corps = `Programme officiel des coupures pour « ${liste} »${zone ? ' (' + zone + ')' : ''}, ${quand}.\n\n`;
corps += G.length
  ? G.map(g => `- ${jourFr(g.date)}, de ${g.deb} à ${g.fin}\n  Lieux : ${g.lieux.join(', ')}${g.ville ? ' (' + g.ville + ')' : ''}\n  Motif : ${g.obs}`).join('\n\n')
  : 'Aucune coupure programmée.';
corps += '\n\nPour un rationnement, la plage indique quand la coupure peut commencer ; elle peut durer plusieurs heures au-delà.';
corps += '\nSource : https://alert.eneo.cm — le programme peut changer sans préavis.';
if (essai) corps += "\n\nCeci est un envoi d'essai lancé à la main.";
corps += '\n\n— Alerte Coupure 237';
writeFileSync('message.txt', corps);

const sujet = (essai ? '[Essai] ' : '') + (G.length ? `Coupure annoncée à ${G[0].lieux[0] || liste} : ${G[0].date === auj ? "aujourd'hui" : 'demain'} ${G[0].deb}–${G[0].fin}${G.length > 1 ? ' (+' + (G.length - 1) + ')' : ''}` : `Pas de coupure annoncée à ${liste}`);
// Un seul envoi par créneau, même si la tâche passe plusieurs fois (l'essai à la main n'est jamais bloqué).
let envoyer = G.length > 0 || essai;
if (envoyer && !essai && !(await reserver(process.env.SUPABASE_KEY, 'perso-' + C.nom))) { envoyer = false; console.log('Alerte de ce créneau déjà envoyée.'); }
appendFileSync(process.env.GITHUB_OUTPUT, `envoyer=${envoyer ? 'oui' : 'non'}\nsujet=${sujet}\ncreneau=perso-${C.nom}\n`);
