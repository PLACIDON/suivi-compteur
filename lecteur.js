/* Lecteur de l'écran du boîtier de recharge (CIU ENEO / SOCADEL).
   Tout se passe dans le téléphone : aucune image n'est envoyée.
   Entrée : une image (ImageData : width, height, data RGBA) où l'écran du boîtier est allumé.
   Sortie : { texte:'54.46', valeur:54.46, code:'credit'|'total'|'c813'|… } ou null si rien de sûr.
   Méthode (version 2) :
   1. trouver l'écran (zone bleutée ou grise entourée du boîtier blanc) et ses quatre coins ;
   2. le redresser en un rectangle, même si le téléphone est penché ou couché ;
   3. poser la grille des 8 grands chiffres et des 4 petits chiffres de l'étiquette : sur un écran à cristaux
      liquides, chaque segment est toujours à la même place ; on regarde s'il est sombre (allumé) ou clair ;
   4. ne rien retenir sans étiquette lue (C.50.0, 15.8.0, 813…), ni si un seul segment est douteux.
   Le boîtier alterne C.50.0 (crédit restant) et 15.8.0 (total consommé) ; « 0.00 » et les tirets sont l'attente. */
(function (racine) {
  'use strict';

  /* 1. Trouver l'écran : zones de la bonne couleur, de forme allongée ; on garde leurs quatre coins. */
  function masque(img, bleu) {
    const W = img.width, H = img.height, d = img.data;
    const pas = Math.max(1, Math.round(Math.max(W, H) / 320));
    const w = Math.floor(W / pas), h = Math.floor(H / pas), m = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((y * pas) * W + x * pas) * 4;
      m[y * w + x] = bleu(d[i], d[i + 1], d[i + 2]) ? 1 : 0;
    }
    return { m, w, h, pas };
  }
  function composante(M, max) {
    const { m, w, h, pas } = M, vu = new Uint8Array(w * h), pile = [];
    const tous = [];
    for (let s = 0; s < w * h; s++) {
      if (!m[s] || vu[s]) continue;
      let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
      // coins : extrêmes de x+y et x−y
      let a = 1e9, b = -1e9, c = -1e9, e = 1e9, pa, pb, pc, pe;
      pile.push(s); vu[s] = 1;
      while (pile.length) {
        const p = pile.pop(), x = p % w, y = (p / w) | 0; n++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x + y < a) { a = x + y; pa = [x, y]; } if (x + y > b) { b = x + y; pb = [x, y]; }
        if (x - y > c) { c = x - y; pc = [x, y]; } if (x - y < e) { e = x - y; pe = [x, y]; }
        if (x > 0 && m[p - 1] && !vu[p - 1]) { vu[p - 1] = 1; pile.push(p - 1); }
        if (x < w - 1 && m[p + 1] && !vu[p + 1]) { vu[p + 1] = 1; pile.push(p + 1); }
        if (y > 0 && m[p - w] && !vu[p - w]) { vu[p - w] = 1; pile.push(p - w); }
        if (y < h - 1 && m[p + w] && !vu[p + w]) { vu[p + w] = 1; pile.push(p + w); }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, r = Math.max(bw, bh) / Math.min(bw, bh);
      if (n < 150 || r < 1.3 || r > 4.5 || n / (bw * bh) < 0.4) continue;
      tous.push({ n, plein: n / (bw * bh), couche: bw < bh, bord: x0 <= 0 || y0 <= 0 || x1 >= w - 1 || y1 >= h - 1,
        tl: [pa[0] * pas, pa[1] * pas], tr: [(pc[0] + 1) * pas, pc[1] * pas], br: [(pb[0] + 1) * pas, (pb[1] + 1) * pas], bl: [pe[0] * pas, (pe[1] + 1) * pas] });
    }
    return tous.sort((a, b) => b.n - a.n).slice(0, max || 2);
  }
  function quads(img) {
    const L = [];
    // écran allumé (bleu net), sous lumière chaude (gris-bleu), peu éclairé (gris neutre) :
    for (const f of [(r, g, b) => b > 135 && g > 115 && b - r > 12, (r, g, b) => b > 85 && g > 80 && b - r > 6 && b >= g - 4, (r, g, b) => r - b < 9 && r + g + b > 150 && r + g + b < 700])
      for (const c of composante(masque(img, f))) if (!L.some(o => Math.abs(o.tl[0] - c.tl[0]) + Math.abs(o.tl[1] - c.tl[1]) + Math.abs(o.br[0] - c.br[0]) + Math.abs(o.br[1] - c.br[1]) < 12)) L.push(c);
    return L;
  }
  /* 1 bis. Écran gris (rétroéclairage éteint), lumière forte ou photo délavée : la couleur ne dit plus rien.
     On cherche alors un rectangle plus sombre, ou un peu plus bleu, que le boîtier qui l'entoure, à plusieurs seuils
     tirés de l'image elle-même. Employé seulement quand la première méthode n'a rien lu. */
  function quadsAdaptes(img) {
    const W = img.width, H = img.height, d = img.data, pas = Math.max(1, Math.round(Math.max(W, H) / 320));
    const w = Math.floor(W / pas), h = Math.floor(H / pas), N = w * h, Y = new Float32Array(N), C = new Float32Array(N), L = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((y * pas) * W + x * pas) * 4, o = y * w + x, l = d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15;
      Y[o] = l; C[o] = (d[i + 2] - d[i]) / (l + 40);
    }
    // seuils tirés des tons de l'image elle-même (quantiles) : ils suivent la lumière
    for (const [T, sens, parts] of [[Y, -1, [0.15, 0.22, 0.29, 0.36, 0.43, 0.5, 0.57, 0.64, 0.71, 0.78]], [C, 1, [0.5, 0.6, 0.7, 0.8, 0.88, 0.94]]]) {
      const tri = Float32Array.from(T).sort();
      for (const p of parts) {
        const t = tri[Math.floor(p * (N - 1))], m = new Uint8Array(N);
        for (let i = 0; i < N; i++) m[i] = sens < 0 ? (T[i] < t ? 1 : 0) : (T[i] > t ? 1 : 0);
        for (const c of composante({ m, w, h, pas }, 6)) if (!c.bord && c.plein > 0.6) L.push(c);
      }
    }
    // un même écran trouvé à plusieurs seuils : on garde les contours les mieux remplis, au plus trois par endroit
    L.sort((a, b) => b.plein - a.plein);
    const G = [];
    for (const c of L) {
      const pres = G.filter(o => Math.abs(o.tl[0] - c.tl[0]) + Math.abs(o.tl[1] - c.tl[1]) + Math.abs(o.br[0] - c.br[0]) + Math.abs(o.br[1] - c.br[1]) < 60);
      if (pres.length < 2 && !pres.some(o => Math.abs(o.tl[0] - c.tl[0]) + Math.abs(o.tl[1] - c.tl[1]) + Math.abs(o.br[0] - c.br[0]) + Math.abs(o.br[1] - c.br[1]) < 6)) G.push(c);
    }
    return G.sort((a, b) => b.n - a.n).slice(0, 5);
  }
  /* 2. Redresser l'écran. */
  // homographie carré unité -> quadrilatère (tl, tr, br, bl)
  function homographie(q) {
    const [x0, y0] = q.tl, [x1, y1] = q.tr, [x2, y2] = q.br, [x3, y3] = q.bl;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
    return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
  }
  // image grise redressée (w × h) ; RGBA si couleur
  function redresser(img, q, w, h, gris) {
    const M = homographie(q), W = img.width, H = img.height, d = img.data;
    const out = gris ? new Float32Array(w * h) : new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, v = (y + 0.5) / h, k = M[6] * u + M[7] * v + 1;
      const X = (M[0] * u + M[1] * v + M[2]) / k, Y = (M[3] * u + M[4] * v + M[5]) / k;
      const xi = Math.max(0, Math.min(W - 2, X | 0)), yi = Math.max(0, Math.min(H - 2, Y | 0)), fx = Math.max(0, Math.min(1, X - xi)), fy = Math.max(0, Math.min(1, Y - yi));
      const i = (yi * W + xi) * 4, o = y * w + x;
      for (let c = 0; c < 3; c++) {
        const val = (d[i + c] * (1 - fx) + d[i + 4 + c] * fx) * (1 - fy) + (d[i + W * 4 + c] * (1 - fx) + d[i + W * 4 + 4 + c] * fx) * fy;
        if (gris) out[o] += val * (c === 0 ? 0.3 : c === 1 ? 0.55 : 0.15); else out[o * 4 + c] = val;
      }
      if (!gris) out[o * 4 + 3] = 255;
    }
    return gris ? out : { width: w, height: h, data: out };
  }
  function tourner(q, sens) { // l'écran est couché : on renomme les coins
    return sens > 0 ? { tl: q.bl, tr: q.tl, br: q.tr, bl: q.br } : { tl: q.tr, tr: q.br, br: q.bl, bl: q.tl };
  }
  /* 3. Lecture de l'écran redressé.
     Les chiffres d'un écran à cristaux liquides sont gravés dans la vitre : ils sont toujours à la même place.
     On repère la rangée des grands chiffres, on pose la grille des 8 cases dessus, et on regarde, segment par
     segment, s'il est allumé (sombre) ou éteint. Toutes les mesures sont en hauteurs de grand chiffre. */
  const P = {
    pas: 0.675, larg: 0.5, trait: 0.11, pente: 0.10,          // grands chiffres
    eH: 0.45, eBas: -0.18, eX: -5.22, ePas: 0.338, eLarg: 0.24, // étiquette (4 petites cases en haut à gauche)
    on: 0.5, off: 0.32
  };
  const CW = 440, CH = 200;
  let CONTRASTE = 0.07;   // contraste minimal des segments (abaissé pour un écran gris ou délavé)
  const MOTIFS = { // a b c d e f g
    '1111110': '0', '0110000': '1', '1101101': '2', '1111001': '3', '0110011': '4', '1011011': '5', '1011111': '6',
    '1110000': '7', '1111111': '8', '1111011': '9', '1110010': '7', '1110011': '9', '0011111': '6',
    '1001110': 'C', '0000001': '-', '0000000': ' '
  };

  function integrale(g, w, h) {
    const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
    return I;
  }
  // moyenne sur le pavé centré (cx, cy), demi-largeur hw, demi-hauteur hh (au moins un pixel)
  function pave(I, w, h, cx, cy, hw, hh) {
    let x0 = Math.round(cx - hw), x1 = Math.round(cx + hw) + 1, y0 = Math.round(cy - hh), y1 = Math.round(cy + hh) + 1;
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 > w) x1 = w; if (y1 > h) y1 = h;
    if (x1 <= x0 || y1 <= y0) return -1;
    return (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
  }

  // noirceur des 7 segments d'une case : (xr, yb) = coin bas droit, H = hauteur, L = largeur ; null si la case sort de l'image
  function segments(I, w, h, xr, yb, H, L, pente) {
    const t = P.trait * H, yT = yb - H, sh = y => pente * H * (1 - y);
    if (xr - L < 1 || xr + sh(0) > w - 1 || yT < 0 || yb > h) return null;
    const xc = xr - L / 2, xl = xr - L + t / 2, xd = xr - t / 2;
    const m = (cx, y, hw, hh) => pave(I, w, h, cx + sh(y), yT + y * H, hw, hh);
    const t1 = pave(I, w, h, xc + sh(0.27), yT + 0.27 * H, L * 0.1, H * 0.05), t2 = pave(I, w, h, xc + sh(0.73), yT + 0.73 * H, L * 0.1, H * 0.05);
    const fond = Math.max(t1, t2), eh = P.trait / 2, hh = t * 0.22, hv = H * 0.08, hw = L * 0.15;
    return { fond, d: [
      fond - m(xc, eh, hw, hh), fond - m(xd, 0.27, hh, hv), fond - m(xd, 0.73, hh, hv), fond - m(xc, 1 - eh, hw, hh),
      fond - m(xl, 0.73, hh, hv), fond - m(xl, 0.27, hh, hv), fond - m(xc, 0.5, hw, hh)] };
  }

  // lit n cases, de gauche à droite ; x(k) = bord droit de la case k. Renvoie { txt, marge } ou null (un segment douteux ou un motif inconnu)
  function cases(I, w, h, xs, yb, H, L, pente) {
    const S = xs.map(x => segments(I, w, h, x, yb, H, L, pente));
    let C = 0, fond = 0, n = 0;
    for (const s of S) if (s) { for (const v of s.d) if (v > C) C = v; fond += s.fond; n++; }
    if (!n || C < CONTRASTE * fond / n || C < 5) return null;      // pas assez de contraste : rien d'écrit ici
    let txt = '', marge = 9;
    const seuil = (P.on + P.off) / 2 * C;
    for (const s of S) {
      if (!s) { txt += ' '; continue; }
      let bits = '';
      for (const v of s.d) {
        if (v > P.on * C) bits += '1'; else if (v < P.off * C) bits += '0'; else return null;
        const mg = Math.abs(v - seuil) / C; if (mg < marge) marge = mg;
      }
      // une case vide doit être vraiment vide : un chiffre en train d'apparaître ou de s'effacer (pâle) fait rejeter l'image
      if (bits === '0000000' && Math.max(...s.d) > 0.2 * C) return null;
      const ch = MOTIFS[bits];
      if (ch == null) return null;
      txt += ch;
    }
    return { txt, marge };
  }

  const FAUX = /^(500|580|50 |58 ) ?$/;   // morceaux de C.50.0 / 15.8.0 lus avec la grille décalée
  const ETIQ = /^(C500|1580|003[0-9 ]|[0-9]{3} )$/;   // tout code à 3 chiffres (800, 006, 813…, ou un code ajouté par l'abonné)
  function lireRedresse(G, w, h, dbg, adapte) {
    const I = integrale(G, w, h);
    CONTRASTE = adapte ? 0.035 : 0.07;
    // encre : nettement plus sombre que le voisinage
    const r = Math.round(h / 5), noir = new Uint8Array(w * h), rap = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const xa = Math.max(0, x - r), xb = Math.min(w, x + r + 1), ya = Math.max(0, y - r), yb = Math.min(h, y + r + 1);
      const moy = (I[yb * (w + 1) + xb] - I[ya * (w + 1) + xb] - I[yb * (w + 1) + xa] + I[ya * (w + 1) + xa]) / ((xb - xa) * (yb - ya));
      rap[y * w + x] = G[y * w + x] / (moy || 1);
    }
    // seuil d'encre : 0,86 d'habitude ; sinon à mi-chemin entre le fond et les traits les plus sombres de cet écran
    let encre = 0.86;
    if (adapte) {
      const ech = [];
      for (let y = Math.round(h * 0.15); y < h * 0.9; y += 2) for (let x = Math.round(w * 0.06); x < w * 0.94; x += 2) ech.push(rap[y * w + x]);
      ech.sort((a, b) => a - b);
      encre = Math.min(0.965, Math.max(0.6, (ech[Math.floor(ech.length * 0.015)] + ech[Math.floor(ech.length * 0.6)]) / 2));
    }
    for (let i = 0; i < w * h; i++) if (rap[i] < encre) noir[i] = 1;
    // le cadre sombre de l'écran n'est pas de l'encre : on retire ce qui touche le bord
    const pile = [];
    const semer = p => { if (noir[p] === 1) { noir[p] = 2; pile.push(p); } };
    for (let x = 0; x < w; x++) { semer(x); semer((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { semer(y * w); semer(y * w + w - 1); }
    while (pile.length) {
      const p = pile.pop(), x = p % w;
      if (x > 0) semer(p - 1); if (x < w - 1) semer(p + 1); if (p >= w) semer(p - w); if (p < w * (h - 1)) semer(p + w);
    }
    // la rangée des grands chiffres : la plus haute bande de lignes encrées
    let best = null, debut = -1, vide = 0;
    for (let y = 0; y <= h; y++) {
      let n = 0;
      if (y < h) for (let x = 0; x < w; x++) if (noir[y * w + x] === 1) n++;
      if (n > w * 0.012) { if (debut < 0) debut = y; vide = 0; }
      // un vide de quelques lignes au milieu de la rangée est permis : 0, 1 et 7 n'ont pas de trait central (« 0.00 », « 10.70 »)
      else if (debut >= 0 && ++vide > Math.max(2, Math.round(h * 0.035))) { const b = { y0: debut, y1: y - vide }; if (!best || b.y1 - b.y0 > best.y1 - best.y0) best = b; debut = -1; vide = 0; }
    }
    if (!best) return dbg ? 'bande' : null;
    const H0 = best.y1 - best.y0 + 1;
    if (H0 < h * 0.2 || H0 > h * 0.6) return dbg ? 'hauteur' : null;
    // bord droit du dernier chiffre
    let xr0 = -1;
    for (let x = w - 1; x >= 0 && xr0 < 0; x--) { let n = 0; for (let y = best.y0; y <= best.y1; y++) if (noir[y * w + x] === 1) n++; if (n >= H0 * 0.12) xr0 = x + 1; }
    if (xr0 < 0) return dbg ? 'droite' : null;
    // bord gauche du premier chiffre : toute l'encre doit être expliquée par les chiffres lus
    // (sinon un chiffre de gauche, tombé entre deux cases, serait oublié : 82 lu « 2 »)
    // On part du dernier chiffre vers la gauche et on s'arrête au premier grand vide : sur les boîtiers de 2024,
    // la jauge (barres empilées) à gauche de l'écran est sur la même rangée et n'est pas un chiffre.
    let xg0 = -1;
    for (let x = xr0 - 1, trou = 0; x >= 0 && trou <= 1.6 * H0; x--) {   // 1,6 : une case vide (heure « 12 34 56 ») ne coupe pas la rangée
      let n = 0; for (let y = best.y0; y <= best.y1; y++) if (noir[y * w + x] === 1) n++;
      if (n >= H0 * 0.25) xg0 = x;
      trou = n >= H0 * 0.08 ? 0 : trou + 1;
    }
    // ajustement fin de la grille : on garde la position où tous les segments sont les plus nets.
    // sx : l'image redressée peut être un peu étirée en largeur (le contour de l'écran n'est jamais trouvé au pixel près)
    let g = null;
    for (const s of [1, 0.96, 1.04]) for (let sx = 0.88; sx <= 1.161; sx += 0.035) {
      const H = H0 * s, Hx = H * sx, L = P.larg * Hx;
      for (let dy = -0.04; dy <= 0.041; dy += 0.02) for (let dx = -0.16; dx <= 0.061; dx += 0.02) {
        const xr = xr0 + dx * H, yb = best.y1 + 1 + dy * H + (H - H0) / 2;
        const xs = []; for (let k = 7; k >= 0; k--) xs.push(xr - k * P.pas * Hx);
        const c = cases(I, w, h, xs, yb, H, L, P.pente * sx);
        if (!c || c.txt[7] === ' ' || (g && c.marge <= g.marge)) continue;
        const i0 = c.txt.search(/[^ ]/), gauche = xs[i0] - L;
        if (xg0 < gauche - 0.1 * H || xg0 > gauche + L + 0.2 * H) continue;
        g = { ...c, xr, yb, H, sx };
      }
    }
    if (!g) return dbg ? 'grille' : null;
    // l'étiquette, à place fixe par rapport aux grands chiffres
    let e = null;
    for (const s of [1, 0.93, 1.07]) for (let k = 0.88; k <= 1.121; k += 0.02) {
      const sx = g.sx * k, He = P.eH * g.H * s, Hx = g.H * sx, Le = P.eLarg * Hx;
      for (let dy = -0.1; dy <= 0.101; dy += 0.025) for (let dx = -0.22; dx <= 0.221; dx += 0.02) {
        const yb = g.yb - g.H + (P.eBas + dy) * g.H;
        const xs = [0, 1, 2, 3].map(j => g.xr + (P.eX + dx + j * P.ePas) * Hx);
        const c = cases(I, w, h, xs, yb, He, Le, P.pente * sx);
        if (!c || !ETIQ.test(c.txt) || FAUX.test(c.txt)) continue;
        // C.50.0 et 15.8.0 passent avant un code à 3 chiffres : la grille décalée d'une case lit « 500 » ou « 580 »
        const sc = c.marge + (/^(C500|1580)$/.test(c.txt) ? 1 : 0);
        if (!e || sc > e.sc) e = { ...c, sc, dx, dy, s, sx };
      }
    }
    return { grand: g.txt, marge: g.marge, etiq: e ? e.txt.trim() : '', margeE: e ? e.marge : 0, geo: g, geoE: e };
  }

  // codes lus en plus du crédit et du total ; 819 (nombre de coupures) s'affiche sans décimales
  const AUTRES = ['006', '804', '802', '803', '813', '814', '815', '816', '817', '819', '820', '821', '822', '823', '824', '825', '869', '870', '871', '872'];
  const ENTIERS = { c819: true };

  function interpreter(L) {
    if (!L || typeof L === 'string') return null;
    const g = L.grand.replace(/^ +/, '');
    let code = '?';
    const e = L.etiq;
    if (e === 'C500' || e === '801') code = 'credit';      // « 801 » s'affiche juste après la saisie
    else if (e === '1580') code = 'total';
    else if (e.startsWith('003')) return null;             // saisie d'un code en cours
    else if (e.length === 3) code = 'c' + e;                // code connu ou non : l'application décide de son unité et de ses décimales
    if (code === '?') return null;                         // sans étiquette lue, on ne retient rien : jamais de valeur devinée
    if (code === 'c815' || code === 'c802' || code === 'c816' || code === 'c803') {
      const date = code === 'c815' || code === 'c802';
      const m = date ? /^(\d\d)-(\d\d)-(\d\d)$/.exec(g) || /^(\d\d)(\d\d)(\d{4})$/.exec(g) : /^(\d\d) (\d\d) (\d\d)$/.exec(g);
      if (!m) return null;
      const a = +m[1], b = +m[2], c = +m[3];
      if (date) {
        const an = m[3].length === 4 ? c : 2000 + c;
        if (a < 1 || a > 31 || b < 1 || b > 12 || an < 2000 || an > 2099) return null;
        return { texte: `${m[1]}-${m[2]}-${m[3]}`, valeur: an * 10000 + b * 100 + a, code };
      }
      if (a > 23 || b > 59 || c > 59) return null;
      return { texte: `${m[1]}:${m[2]}:${m[3]}`, valeur: a * 10000 + b * 100 + c, code };
    }
    if (!/^\d+$/.test(g)) return null;                     // tirets d'attente, ou autre chose qu'un nombre
    // 804 : le numéro du compteur défile en plusieurs blocs de chiffres (zéros de tête compris), sans virgule
    if (code === 'c804') return g.length >= 3 ? { texte: L.grand.trim().replace(/ /g, ''), valeur: 0, code } : null;
    let texte;
    if (ENTIERS[code]) { if (g.length > 6) return null; texte = String(+g); }
    else {
      // moins de 3 chiffres : refusé pour les codes connus (toujours 2 décimales) ; permis pour un code ajouté par l'abonné (entier possible)
      if (g.length > 7 || (g.length < 3 && (code === 'credit' || code === 'total' || AUTRES.includes(code.slice(1))))) return null;
      if (code === '?' && g.length === 3) return null;     // peut-être le code en train d'être tapé
      const g3 = g.padStart(3, '0');
      texte = String(+g3.slice(0, -2)) + '.' + g3.slice(-2);
      if (+texte === 0) return null;                       // « 0.00 » : le boîtier attend la réponse du compteur
    }
    return { texte, valeur: +texte, code, brut: g };
  }

  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function lire(img, dbg) {
    let niveau = 0;
    const fin = r => { lire.niveau = niveau; return r; };
    const essayer = (liste, adapte) => {
      for (const q0 of liste) {
        for (const q of q0.couche ? [tourner(q0, 1), tourner(q0, -1)] : [q0]) {
          const lw = (dist(q.tl, q.tr) + dist(q.bl, q.br)) / 2, lh = (dist(q.tl, q.bl) + dist(q.tr, q.br)) / 2;
          if (lw < 70 || lw / lh < 1.5 || lw / lh > 3.6) continue;
          if (niveau < 1 && !adapte) niveau = 1;
          const L = lireRedresse(redresser(img, q, CW, CH, true), CW, CH, dbg, adapte);
          if (L && typeof L !== 'string') niveau = Math.max(niveau, L.etiq ? 3 : 2);
          if (dbg) dbg.push((adapte ? '+' : '') + (typeof L === 'string' ? L : `[${L.grand}|${L.etiq}]`));
          const r = interpreter(L);
          // méthode adaptée : seulement les codes connus, pour qu'une étiquette mal lue ne crée jamais un code inventé
          if (r && adapte && /^c\d/.test(r.code) && r.code !== 'c800' && !AUTRES.includes(r.code.slice(1))) continue;
          if (r) { r.adapte = !!adapte; r.ecran = { x0: Math.min(q.tl[0], q.bl[0]), y0: Math.min(q.tl[1], q.tr[1]), x1: Math.max(q.tr[0], q.br[0]), y1: Math.max(q.bl[1], q.br[1]) }; r.brut = L; niveau = 4; return r; }
        }
      }
      return null;
    };
    const Q = quads(img).filter(q => !q.bord).sort((a, b) => b.n - a.n);
    const r1 = essayer(Q, false);
    if (r1) return fin(r1);
    // téléphone lent : la seconde méthode laisse passer autant de temps qu'elle en a pris, pour que la caméra reste fluide
    const t0 = Date.now();
    if (lire.duree > 250 && t0 - lire.finAdapte < lire.duree) return fin(null);
    const r2 = essayer(Q, true) || essayer(quadsAdaptes(img), true);
    lire.finAdapte = Date.now(); lire.duree = lire.finAdapte - t0;
    if (r2) return fin(r2);
    return fin(null);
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
        Object.keys(best).filter(c => c !== '804').forEach(c => { codes[c] = best[c].valeur; });
        // 804 : tous les blocs du numéro lus deux fois, dans l'ordre où ils sont apparus
        const blocs804 = [...autres.values()].filter(v => v.code === '804' && v.n >= Math.min(seuil, 2)).map(v => v.texte);
        return { credit: credit && credit.valeur, total: total && total.valeur, codes, blocs804, lectures: [...vus.values()] };
      }
    };
  }

  const api = { lire, quads, redresser, tourner, Accumulateur, P };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else racine.LecteurCIU = api;
})(typeof window !== 'undefined' ? window : globalThis);
