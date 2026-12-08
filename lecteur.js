/* Lecteur de l'écran du boîtier de recharge (CIU ENEO / SOCADEL).
   Tout se passe dans le téléphone : aucune image n'est envoyée.
   Entrée : une image (ImageData : width, height, data RGBA) où l'écran du boîtier est allumé (après 801 ↵).
   Sortie : { texte:'54.46', valeur:54.46, code:'credit'|'total'|'c813'|…|'?' } ou null si rien de lisible.
   Le boîtier alterne deux affichages : C.50.0 (crédit restant, kWh) et 15.8.0 (total consommé, kWh).
   Après un autre code (006, 813, 814, 819, 820 à 825, 870 à 872), l'étiquette en haut à gauche est ce code.
   Tant que le compteur n'a pas répondu, le boîtier affiche « 0.00 » : ces valeurs d'attente sont ignorées. */
(function (racine) {
  'use strict';

  /* 1. Trouver l'écran : la plus grande zone claire et bleutée (l'écran rétroéclairé). */
  function trouverEcran(img) {
    // d'abord un bleu net ; sous un éclairage chaud (ampoule jaune), l'écran paraît gris-bleu : seuil plus souple
    return chercherEcran(img, (r, g, b) => b > 135 && g > 115 && b - r > 12)
        || chercherEcran(img, (r, g, b) => b > 85 && g > 80 && b - r > 6 && b >= g - 4, true);
  }
  function chercherEcran(img, bleu, rogner) {
    const W = img.width, H = img.height, d = img.data;
    const pas = Math.max(1, Math.round(Math.max(W, H) / 320));
    const w = Math.floor(W / pas), h = Math.floor(H / pas);
    const m = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((y * pas) * W + x * pas) * 4, r = d[i], g = d[i + 1], b = d[i + 2];
      m[y * w + x] = bleu(r, g, b) ? 1 : 0;
    }
    const vu = new Int32Array(w * h).fill(-1), pile = [];
    let meilleur = null;
    for (let s = 0; s < w * h; s++) {
      if (!m[s] || vu[s] >= 0) continue;
      let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
      pile.push(s); vu[s] = s;
      while (pile.length) {
        const p = pile.pop(), x = p % w, y = (p / w) | 0; n++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        const v = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
        for (const q of v) if (q >= 0 && m[q] && vu[q] < 0) { vu[q] = s; pile.push(q); }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, ratio = bw / bh;
      if (n < 150 || ratio < 1.3 || ratio > 4.5 || n / (bw * bh) < 0.45) continue;
      if (!meilleur || n > meilleur.n) meilleur = { n, x0, y0, x1, y1, s };
    }
    if (!meilleur) return null;
    if (rogner) {
      // seuil souple : la zone déborde sur le cadre gris de l'écran ; on retire les bords peu remplis
      const M = meilleur, lig = y => { let n = 0; for (let x = M.x0; x <= M.x1; x++) n += vu[y * w + x] === M.s; return n / (M.x1 - M.x0 + 1); };
      const col = x => { let n = 0; for (let y = M.y0; y <= M.y1; y++) n += vu[y * w + x] === M.s; return n / (M.y1 - M.y0 + 1); };
      for (let i = 0; i < 4; i++) {
        while (M.x1 - M.x0 > 10 && col(M.x0) < 0.35) M.x0++;
        while (M.x1 - M.x0 > 10 && col(M.x1) < 0.35) M.x1--;
        while (M.y1 - M.y0 > 6 && lig(M.y0) < 0.35) M.y0++;
        while (M.y1 - M.y0 > 6 && lig(M.y1) < 0.35) M.y1--;
      }
      M.x0++; M.x1 -= 2; M.y0++; M.y1--;   // une case de plus vers l'intérieur : le bord exact est souvent flou
    }
    return { x0: meilleur.x0 * pas, y0: meilleur.y0 * pas, x1: Math.min(W - 1, (meilleur.x1 + 1) * pas), y1: Math.min(H - 1, (meilleur.y1 + 1) * pas) };
  }

  /* 2. Encre : pixels nettement plus sombres que leur voisinage (seuil local, résiste aux reflets). */
  function encre(img, z) {
    const W = img.width, d = img.data, w = z.x1 - z.x0 + 1, h = z.y1 - z.y0 + 1;
    const gris = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((z.y0 + y) * W + z.x0 + x) * 4;
      gris[y * w + x] = 0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2];
    }
    const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += gris[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
    const r = Math.max(6, Math.round(h / 5)), noir = new Uint8Array(w * h);
    const marge = Math.round(Math.min(w, h) * 0.025);
    for (let y = marge; y < h - marge; y++) for (let x = marge; x < w - marge; x++) {
      const xa = Math.max(0, x - r), xb = Math.min(w, x + r + 1), ya = Math.max(0, y - r), yb = Math.min(h, y + r + 1);
      const moy = (I[yb * (w + 1) + xb] - I[ya * (w + 1) + xb] - I[yb * (w + 1) + xa] + I[ya * (w + 1) + xa]) / ((xb - xa) * (yb - ya));
      noir[y * w + x] = gris[y * w + x] < moy * 0.86 ? 1 : 0;
    }
    return { w, h, noir };
  }

  /* 3. Bandes de texte : groupes de lignes contenant de l'encre. */
  function bandes(e) {
    const { w, h, noir } = e, res = [];
    let debut = -1, vide = 0;
    for (let y = 0; y <= h; y++) {
      let n = 0;
      if (y < h) for (let x = 0; x < w; x++) n += noir[y * w + x];
      const plein = n > w * 0.012;
      if (plein) { if (debut < 0) debut = y; vide = 0; }
      else if (debut >= 0 && ++vide > Math.max(2, h * 0.02)) { res.push({ y0: debut, y1: y - vide }); debut = -1; vide = 0; }
    }
    return res.filter(b => b.y1 - b.y0 >= 4);
  }

  /* 4. Redresser l'italique : on cherche l'inclinaison qui sépare le mieux les chiffres en colonnes. */
  function colonnes(e, b, k, yFin) {
    const { w, noir } = e, yc = (b.y0 + b.y1) / 2, col = new Int32Array(w + 40);
    for (let y = b.y0; y <= (yFin == null ? b.y1 : yFin); y++) {
      const dx = Math.round(k * (y - yc));
      for (let x = 0; x < w; x++) if (noir[y * w + x]) { const X = x + dx + 20; if (X >= 0 && X < col.length) col[X]++; }
    }
    return col;
  }
  function inclinaison(e, b) {
    let best = 0, score = -1;
    for (let k = -0.35; k <= 0.351; k += 0.025) {
      const c = colonnes(e, b, k); let s = 0;
      for (const v of c) s += v * v;
      if (s > score) { score = s; best = k; }
    }
    return best;
  }

  /* 5. Découper une bande en caractères (groupes de colonnes), puis lire chacun en 7 segments. */
  const MOTIFS = { // a b c d e f g
    '0': '1111110', '1': '0110000', '2': '1101101', '3': '1111001', '4': '0110011', '5': '1011011',
    '6': '1011111', '7': '1110000', '8': '1111111', '9': '1111011', 'C': '1001110'
  };
  const MOTIFS_7 = { '7': '1110010', '9': '1110011', '6': '0011111' }; // variantes courantes

  function caracteres(e, b) {
    const k = inclinaison(e, b), { w, noir } = e, yc = (b.y0 + b.y1) / 2, H = b.y1 - b.y0 + 1;
    // les colonnes sont comptées sans le bas de la bande : la virgule, posée en bas entre deux chiffres, ne les colle plus
    const col = colonnes(e, b, k, b.y0 + Math.floor(H * 0.78)), groupes = [];
    let debut = -1;
    for (let X = 0; X <= col.length; X++) {
      const plein = X < col.length && col[X] > 0;
      if (plein && debut < 0) debut = X;
      if (!plein && debut >= 0) { groupes.push({ X0: debut, X1: X - 1 }); debut = -1; }
    }
    // fusionner les trous minuscules (segments mal joints)
    const g2 = [];
    for (const g of groupes) {
      const p = g2[g2.length - 1];
      if (p && g.X0 - p.X1 <= Math.max(1, H * 0.04)) p.X1 = g.X1; else g2.push({ ...g });
    }
    // la virgule : de l'encre dans le bas d'un intervalle entre deux caractères
    const bas = colonnes(e, { y0: b.y0 + Math.floor(H * 0.78), y1: b.y1 }, k);
    const avecVirgules = [];
    g2.forEach((g, i) => {
      avecVirgules.push(g);
      const s = g2[i + 1];
      if (!s) return;
      let n = 0; for (let X = g.X1 + 1; X < s.X0; X++) n += bas[X];
      if (n >= 2) avecVirgules.push({ X0: g.X1 + 1, X1: s.X0 - 1, virgule: true });
    });
    return avecVirgules.map(g => {
      if (g.virgule) return { virgule: true, X0: g.X0, X1: g.X1 };
      // image redressée du caractère
      const cw = g.X1 - g.X0 + 1, px = new Uint8Array(cw * H);
      let ya = H, yb = -1;
      for (let y = b.y0; y <= b.y1; y++) {
        const dx = Math.round(k * (y - yc));
        for (let X = g.X0; X <= g.X1; X++) {
          const x = X - dx - 20;
          if (x >= 0 && x < w && noir[y * w + x]) { px[(y - b.y0) * cw + X - g.X0] = 1; if (y - b.y0 < ya) ya = y - b.y0; if (y - b.y0 > yb) yb = y - b.y0; }
        }
      }
      return { X0: g.X0, X1: g.X1, w: cw, px, ya, yb, H };
    });
  }

  function remplissage(c, xa, xb, ya, yb) {
    const h = c.yb - c.ya + 1;
    const X0 = Math.floor(xa * c.w), X1 = Math.max(X0, Math.ceil(xb * c.w) - 1), Y0 = c.ya + Math.floor(ya * h), Y1 = Math.max(Y0, c.ya + Math.ceil(yb * h) - 1);
    let n = 0, t = 0;
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { t++; n += c.px[y * c.w + x]; }
    return t ? n / t : 0;
  }

  function lireCaractere(c, hRef) {
    if (c.virgule) return '.';
    const h = c.yb - c.ya + 1;
    if (c.yb < 0) return null;
    if (h < hRef * 0.35) return c.ya > hRef * 0.55 ? '.' : null;      // petit pavé en bas : la virgule
    if (c.w < h * 0.3) return '1';                                     // un trait vertical seul
    const z = {
      a: remplissage(c, 0.3, 0.7, 0, 0.16), d: remplissage(c, 0.3, 0.7, 0.84, 1), g: remplissage(c, 0.3, 0.7, 0.42, 0.58),
      f: remplissage(c, 0, 0.3, 0.16, 0.42), b: remplissage(c, 0.7, 1, 0.16, 0.42), e: remplissage(c, 0, 0.3, 0.58, 0.84), c: remplissage(c, 0.7, 1, 0.58, 0.84)
    };
    const max = Math.max(...Object.values(z));
    if (max < 0.15) return '?';
    const bits = c.bits = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(s => z[s] > max * 0.45 ? '1' : '0').join('');
    let meilleur = null, dist = 9;
    for (const [ch, m] of [...Object.entries(MOTIFS), ...Object.entries(MOTIFS_7)]) {
      let n = 0; for (let i = 0; i < 7; i++) if (m[i] !== bits[i]) n++;
      if (n < dist) { dist = n; meilleur = ch; }
    }
    return dist === 0 ? meilleur : '?';                                // caractère de la taille d'un chiffre mais illisible
  }

  function lireBande(e, b) {
    const H = b.y1 - b.y0 + 1;
    return caracteres(e, b).map(c => lireCaractere(c, H));
  }

  // codes lus en plus du crédit et du total ; 819 (nombre de coupures) s'affiche sans décimales
  const AUTRES = ['006', '802', '803', '813', '814', '815', '816', '817', '819', '820', '821', '822', '823', '824', '825', '869', '870', '871', '872'];
  const ENTIERS = { c819: true };

  /* Image tournée d'un quart de tour (vidéo filmée téléphone couché) : sens 1 = horaire, -1 = antihoraire. */
  function tourner(img, sens) {
    const W = img.width, H = img.height, s = img.data, d = new Uint8ClampedArray(s.length);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const nx = sens > 0 ? H - 1 - y : y, ny = sens > 0 ? x : W - 1 - x;
      const i = (y * W + x) * 4, j = (ny * H + nx) * 4;
      d[j] = s[i]; d[j + 1] = s[i + 1]; d[j + 2] = s[i + 2]; d[j + 3] = 255;
    }
    return { width: H, height: W, data: d };
  }

  function lire(img) {
    const r = lireDroit(img);
    if (r !== false) return r;
    // pas d'écran à l'endroit : l'image est peut-être couchée
    for (const sens of [-1, 1]) { const t = lireDroit(tourner(img, sens)); if (t) return t; }
    return null;
  }

  function lireDroit(img) {
    const z = trouverEcran(img);
    if (!z) return false;
    // écran collé au bord de l'image : il dépasse sans doute du cadre
    if (z.x0 <= 1 || z.y0 <= 1 || z.x1 >= img.width - 2 || z.y1 >= img.height - 2) return null;
    const e = encre(img, z), bs = bandes(e);
    if (!bs.length) return null;
    // les grands chiffres : la bande la plus haute
    let iMain = 0;
    bs.forEach((b, i) => { if (b.y1 - b.y0 > bs[iMain].y1 - bs[iMain].y0) iMain = i; });
    const main = bs[iMain], Hm = main.y1 - main.y0 + 1;
    if (Hm < e.h * 0.2) return null;
    const cs = caracteres(e, main), lus = cs.map(c => lireCaractere(c, Hm));
    // les chiffres, lus de droite à gauche ; un caractère illisible fait rejeter l'image (la suivante sera meilleure).
    // L'écran affiche toujours deux décimales : la virgule est remise avant les deux derniers chiffres.
    // Un chiffre coupé par le bord de l'image pourrait passer pour un autre (un 7 coupé ressemble à un 1) : image rejetée.
    const bordD = e.w - Math.round(Math.min(e.w, e.h) * 0.025) - 3;
    for (let y = main.y0; y <= main.y1; y++) for (let x = bordD; x < e.w; x++) if (e.noir[y * e.w + x]) return null;
    let xFin = -1;
    for (let y = main.y0; y <= main.y1; y++) for (let x = xFin + 1; x < e.w; x++) if (e.noir[y * e.w + x]) xFin = x;
    // sur l'écran entier, les chiffres s'arrêtent loin du bord droit (environ 0,4 hauteur de chiffre) :
    // s'ils le touchent presque, l'écran est en partie caché ou coupé et le dernier chiffre manque peut-être
    // et ils ne s'arrêtent pas non plus trop tôt : un vide d'un chiffre à droite veut dire qu'un chiffre n'a pas été vu
    // (le dernier chiffre du total change souvent, et pâlit pendant qu'il change)
    const margeD = (e.w - 1 - xFin) / Hm;
    if (margeD < 0.18 || margeD > 0.7) return null;
    // l'étiquette : la bande juste au-dessus des grands chiffres
    let code = '?';
    const dessus = bs.slice(0, iMain).filter(b => (b.y1 - b.y0 + 1) > Hm * 0.25).pop();
    if (dessus) {
      // l'étiquette entière doit être lue : « C.50.0 », « 15.8.0 », « 813 »… (une étiquette coupée ne compte pas)
      const lu = lireBande(e, dessus).filter(ch => ch && ch !== '.').join('');
      // (la suite, « T1 » et « kWh » en petits caractères, n'est pas regardée)
      if (lu.startsWith('C500') || lu.startsWith('801')) code = 'credit';   // « 801 » s'affiche juste après la saisie
      else if (lu.startsWith('1580')) code = 'total';
      else if (lu.startsWith('003')) return null;                          // saisie d'un code en cours (« 003 » puis le code tapé)
      else { const a = AUTRES.find(c => lu.startsWith(c)); if (a) code = 'c' + a; }
    }
    // 815 (date « 01-12-26 »), 802 (« 05-12-2026 »), 816 et 803 (heure « 00:33:53 ») : chiffres séparés par des tirets ou deux-points ;
    // les séparateurs, petits, sont lus comme des taches ou des virgules et ne comptent pas.
    if (code === 'c815' || code === 'c816' || code === 'c802' || code === 'c803') {
      if (lus.some(ch => ch === '?')) return null;
      const n = lus.filter(ch => ch && /\d/.test(ch)).join('');
      const date = code === 'c815' || code === 'c802';
      // la date s'affiche avec l'année sur 2 chiffres (815 : « 01-12-26 ») ou sur 4 (802 : « 05-12-2026 »)
      if (!(date ? /^(\d{6}|\d{8})$/ : /^\d{6}$/).test(n)) return null;
      const a = +n.slice(0, 2), b = +n.slice(2, 4), c = +n.slice(4, 6);
      if (date) {   // jour-mois-année
        const an = n.length === 8 ? +n.slice(4, 8) : 2000 + c;
        if (a < 1 || a > 31 || b < 1 || b > 12 || an < 2000 || an > 2099) return null;
        return { texte: `${n.slice(0, 2)}-${n.slice(2, 4)}-${n.slice(4)}`, valeur: an * 10000 + b * 100 + a, code, ecran: z };
      }
      if (a > 23 || b > 59 || c > 59) return null;   // heures:minutes:secondes
      return { texte: `${n.slice(0, 2)}:${n.slice(2, 4)}:${n.slice(4, 6)}`, valeur: a * 10000 + b * 100 + c, code, ecran: z };
    }
    let chiffres = '', xPrec = null, tache = false;
    for (let i = lus.length - 1; i >= 0; i--) {
      const ch = lus[i];
      if (ch === '.') { if (xPrec == null) return null; continue; }   // virgule ; jamais après le dernier chiffre (ce serait le reste d'un chiffre)
      if (ch === null) { tache = true; continue; }             // petite tache : sans importance si elle est à gauche des chiffres
      if (ch === '?') return null;                             // un chiffre illisible : on ne devine jamais
      if (!/\d/.test(ch)) break;
      // les cases des chiffres sont régulièrement espacées (environ 0,6 hauteur de chiffre, bord droit à bord droit) :
      // un écart plus grand veut dire qu'un chiffre trop pâle n'a pas été vu (1207,74 serait lu 120,74)
      if (xPrec != null) { const pas = (xPrec - cs[i].X1) / Hm; if (pas > 0.85 || pas < 0.4) return null; }
      if (tache) return null;                                  // tache au milieu ou à droite des chiffres : reste d'un chiffre pâle
      xPrec = cs[i].X1;
      chiffres = ch + chiffres;
    }
    let texte;
    if (ENTIERS[code]) { if (!/^\d{1,6}$/.test(chiffres)) return null; texte = String(+chiffres); }
    else {
      if (!/^\d{3,7}$/.test(chiffres)) return null;
      // trois chiffres sans étiquette lue : c'est peut-être le code en train d'être tapé (« 006 », « 813 »…)
      if (code === '?' && chiffres.length === 3) return null;
      texte = String(+(chiffres.slice(0, -2))) + '.' + chiffres.slice(-2);
      if (+texte === 0) return null;   // « 0.00 » : le boîtier attend la réponse du compteur
    }
    return { texte, valeur: +texte, code, ecran: z };
  }

  /* Accumulateur : une valeur n'est retenue que lue identique plusieurs fois. */
  function Accumulateur(seuil) {
    seuil = seuil || 3;
    const vus = new Map(), autres = new Map();
    return {
      ajouter(r) {
        if (!r) return;
        if (/^c\d/.test(r.code)) {   // autre code (006, 813…) : retenu seulement avec son étiquette
          const k = r.code + '|' + r.texte, v = autres.get(k) || { code: r.code.slice(1), texte: r.texte, valeur: r.valeur, n: 0 };
          v.n++; autres.set(k, v); return;
        }
        const cle = r.texte;
        const v = vus.get(cle) || { texte: r.texte, valeur: r.valeur, n: 0, codes: {} };
        v.n++; v.codes[r.code] = (v.codes[r.code] || 0) + 1;
        vus.set(cle, v);
      },
      resultat() {
        // les deux valeurs les plus souvent lues (le boîtier n'en affiche que deux, en alternance)
        // si des valeurs ont été lues avec l'étiquette C.50.0 ou 15.8.0, seules celles-là comptent
        // (une valeur sans étiquette peut venir d'un autre code affiché entre-temps)
        let cand = [...vus.values()].filter(v => v.n >= seuil);
        const score = v => (v.codes.credit || 0) - (v.codes.total || 0);   // > 0 : plutôt lu « C.50.0 »
        const etiq = cand.filter(v => v.codes.credit || v.codes.total);
        if (etiq.length) {
          // une seule des deux étiquettes lue (souvent « 15.8.0 ») : l'autre valeur, lue sans étiquette, complète
          // (le crédit est plus petit que le total consommé, le total plus grand que le crédit)
          const aC = etiq.some(v => score(v) > 0), aT = etiq.some(v => score(v) < 0);
          if (aC !== aT) {
            // une valeur déjà lue avec l'étiquette d'un autre code (870, 813…) n'est jamais prise pour le crédit ou le total
            const dejaCode = new Set([...autres.values()].map(v => v.texte));
            const ref = etiq.sort((a, b) => b.n - a.n)[0];
            const autre = cand.filter(v => !etiq.includes(v) && v.n > seuil && !dejaCode.has(v.texte) && (aT ? v.valeur < ref.valeur : v.valeur > ref.valeur)).sort((a, b) => b.n - a.n)[0];
            cand = autre ? [ref, autre] : etiq;
          } else cand = etiq;
        }
        const surs = cand.sort((a, b) => b.n - a.n).slice(0, 2);
        let credit = null, total = null;
        if (surs.length === 2) {
          const [a, b] = surs;
          // les étiquettes départagent ; à égalité, le total consommé est le plus grand des deux
          const aCredit = score(a) !== score(b) ? score(a) > score(b) : a.valeur < b.valeur;
          credit = aCredit ? a : b; total = aCredit ? b : a;
        } else if (surs.length === 1) {
          if (score(surs[0]) < 0) total = surs[0]; else credit = surs[0];
        }
        // autres codes : pour chacun, la valeur la plus souvent lue
        const best = {};
        // un autre code n'est affiché que 2 à 3 secondes : deux lectures identiques, avec son étiquette, suffisent
        for (const v of autres.values()) if (v.n >= Math.min(seuil, 2) && (!best[v.code] || v.n > best[v.code].n)) best[v.code] = v;
        const codes = {};
        Object.keys(best).forEach(c => { codes[c] = best[c].valeur; });
        return { credit: credit && credit.valeur, total: total && total.valeur, codes, lectures: [...vus.values()] };
      }
    };
  }

  const api = { lire, trouverEcran, Accumulateur, tourner };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else racine.LecteurCIU = api;
})(typeof window !== 'undefined' ? window : globalThis);
