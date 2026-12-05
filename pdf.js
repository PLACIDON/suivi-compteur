/* Petit fabricant de PDF, sans bibliothèque externe : texte (Helvetica), tableaux, graphiques, images JPEG.
   Tout se fait dans le téléphone ; rien n'est envoyé. Utilisé pour les rapports d'Alerte Coupure 237. */
(function () {
  'use strict';
  const A4 = [595.28, 841.89];
  const mes = document.createElement('canvas').getContext('2d');
  // caractères absents de la police standard du PDF : remplacés par un équivalent lisible
  const REMPL = { '✓': 'OK', '⚠': '(!)', '→': '->', '≈': '~', '−': '-', '×': 'x', '≤': '<=', '≥': '>=', '↵': '', ' ': ' ', ' ': ' ', ' ': ' ', ' ': ' ' };
  const WIN = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E,
    0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
  function propre(t) {
    let o = '';
    for (const c of String(t == null ? '' : t)) {
      if (c in REMPL) { o += REMPL[c]; continue; }
      const k = c.codePointAt(0);
      if (k < 32) continue;
      if (k < 256 || WIN[k]) o += c;
    }
    return o.replace(/\s+/g, ' ');
  }
  function enc(t) {   // chaîne PDF (WinAnsi), parenthèses et barres échappées
    let o = '';
    for (const c of t) {
      const k = c.codePointAt(0), b = k < 256 ? k : WIN[k];
      const ch = String.fromCharCode(b);
      o += ch === '(' || ch === ')' || ch === '\\' ? '\\' + ch : ch;
    }
    return '(' + o + ')';
  }
  const larg = (t, taille, gras) => { mes.font = (gras ? 'bold ' : '') + '100px Helvetica, Arial, sans-serif'; return mes.measureText(t).width / 100 * taille; };
  const rgb = h => { const n = parseInt(h.replace('#', ''), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255].map(v => v.toFixed(3)).join(' '); };
  const n2 = v => (Math.round(v * 100) / 100).toString();

  class Doc {
    constructor(o) {
      this.o = Object.assign({ marge: 40, vert: '#0b6e4f', entete: '', sousEntete: '', filigrane: 'Alerte Coupure 237', pied: '' }, o);
      this.pages = []; this.images = []; this.logo = null;
      if (this.o.logoImg) this.logo = this.ajouterJpeg(this.o.logoImg.octets, this.o.logoImg.w, this.o.logoImg.h);
      this.nouvellePage();
    }
    get L() { return A4[0] - 2 * this.o.marge; }
    nouvellePage() {
      this.p = []; this.pages.push(this.p);
      this.y = A4[1] - this.o.marge;
      if (this.logo || this.o.entete) {
        const m = this.o.marge;
        if (this.logo) this.p.push(`q 22 0 0 22 ${m} ${n2(this.y - 20)} cm /${this.logo} Do Q`);
        this.txt(this.o.entete, m + (this.logo ? 28 : 0), this.y - 13, 11, true, this.o.vert);
        if (this.o.sousEntete) { const w = larg(propre(this.o.sousEntete), 8); this.txt(this.o.sousEntete, A4[0] - m - w, this.y - 12, 8, false, '#444444'); }
        this.y -= 28; this.ligne(m, this.y, A4[0] - m, this.y, this.o.vert, 1.2); this.y -= 14;
      }
    }
    place(h) { if (this.y - h < this.o.marge + 24) { this.nouvellePage(); return true; } return false; }
    txt(t, x, y, taille, gras, coul) { this.p.push(`BT /${gras ? 'F2' : 'F1'} ${taille} Tf ${rgb(coul || '#111111')} rg ${n2(x)} ${n2(y)} Td ${enc(propre(t))} Tj ET`); }
    ligne(x1, y1, x2, y2, coul, ep) { this.p.push(`${rgb(coul || '#999999')} RG ${ep || 0.5} w ${n2(x1)} ${n2(y1)} m ${n2(x2)} ${n2(y2)} l S`); }
    rect(x, y, w, h, fond, bord) {
      if (fond) this.p.push(`${rgb(fond)} rg ${n2(x)} ${n2(y)} ${n2(w)} ${n2(h)} re f`);
      if (bord) this.p.push(`${rgb(bord)} RG 0.5 w ${n2(x)} ${n2(y)} ${n2(w)} ${n2(h)} re S`);
    }
    couper(t, taille, gras, w) {   // retour à la ligne aux espaces
      const mots = propre(t).split(' '), L = []; let l = '';
      for (const m of mots) {
        const e = l ? l + ' ' + m : m;
        if (larg(e, taille, gras) <= w || !l) l = e; else { L.push(l); l = m; }
      }
      if (l) L.push(l);
      return L.length ? L : [''];
    }
    texte(t, o) {
      o = Object.assign({ taille: 10, gras: false, coul: '#111111', retrait: 0, apres: 4 }, o || {});
      const h = o.taille * 1.3, x = this.o.marge + o.retrait;
      for (const l of this.couper(t, o.taille, o.gras, this.L - o.retrait)) { this.place(h); this.txt(l, x, this.y - o.taille, o.taille, o.gras, o.coul); this.y -= h; }
      this.y -= o.apres;
    }
    titre(t) {
      this.y -= 6; this.place(60);
      this.txt(t.toUpperCase(), this.o.marge, this.y - 12, 11.5, true, this.o.vert);
      this.y -= 17; this.ligne(this.o.marge, this.y, A4[0] - this.o.marge, this.y, this.o.vert, 1.5); this.y -= 8;
    }
    espace(h) { this.y -= h; }
    /* Tableau : entêtes, lignes (tableaux de textes ; un objet {t, coul, gras} pour colorer une cellule), largeurs relatives, alignements ('l' ou 'r'). */
    tableau(ent, lignes, largeurs, aligns) {
      const tot = largeurs.reduce((s, v) => s + v, 0), W = largeurs.map(v => v / tot * this.L), T = 8.5, H = T * 1.25, pad = 3;
      const cell = c => typeof c === 'object' && c ? c : { t: c };
      const hauteur = (row, gras) => Math.max(...row.map((c, i) => this.couper(cell(c).t, T, gras || cell(c).gras, W[i] - 2 * pad).length)) * H + 2 * pad;
      const dessine = (row, fond, gras) => {
        const h = hauteur(row, gras);
        let x = this.o.marge;
        row.forEach((c0, i) => {
          const c = cell(c0);
          this.rect(x, this.y - h, W[i], h, fond, '#c8c8c8');
          this.couper(c.t, T, gras || c.gras, W[i] - 2 * pad).forEach((l, k) => {
            const lx = aligns[i] === 'r' ? x + W[i] - pad - larg(l, T, gras || c.gras) : x + pad;
            this.txt(l, lx, this.y - pad - (k + 1) * H + 2.5, T, gras || c.gras, c.coul);
          });
          x += W[i];
        });
        this.y -= h;
      };
      this.place(hauteur(ent, true) + (lignes[0] ? hauteur(lignes[0]) : 0)); dessine(ent, '#e6f2ed', true);
      for (const row of lignes) { if (this.place(hauteur(row))) dessine(ent, '#e6f2ed', true); dessine(row, null, false); }
      this.y -= 8;
    }
    /* Cases de chiffres clés, 3 par ligne. */
    chiffres(L) {
      const n = 3, g = 8, w = (this.L - (n - 1) * g) / n, h = 40;
      for (let i = 0; i < L.length; i += n) {
        this.place(h + g);
        L.slice(i, i + n).forEach(([v, lib], k) => {
          const x = this.o.marge + k * (w + g);
          this.rect(x, this.y - h, w, h, '#f7faf9', '#c8c8c8');
          this.txt(this.couper(v, 13, true, w - 10)[0], x + 6, this.y - 17, 13, true, '#111111');
          this.couper(lib, 7.5, false, w - 10).slice(0, 2).forEach((l, j) => this.txt(l, x + 6, this.y - 27 - j * 8.5, 7.5, false, '#444444'));
        });
        this.y -= h + g;
      }
      this.y -= 2;
    }
    /* Graphique en barres : D = [{lib, v, coul?}], étiquettes sous les barres (une sur deux ou plus si serré). */
    barres(titre, D, unite, coul) {
      const h = 130, haut = 18, bas = 26;
      this.place(h + haut + bas + 10);
      this.txt(titre, this.o.marge, this.y - 10, 9.5, true, '#222222'); this.y -= haut;
      const x0 = this.o.marge + 34, w = this.L - 34, y0 = this.y - h, max = Math.max(1e-9, ...D.map(d => d.v || 0));
      const pas = [1, 2, 2.5, 5, 10]; let mag = Math.pow(10, Math.floor(Math.log10(max))), top = mag;
      for (const p of pas) if (p * mag >= max) { top = p * mag; break; }
      for (let k = 0; k <= 4; k++) {
        const y = y0 + h * k / 4, v = top * k / 4;
        this.ligne(x0, y, x0 + w, y, k ? '#e2e2e2' : '#888888', 0.5);
        const s = (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('fr-FR');
        this.txt(s, x0 - 4 - larg(propre(s), 7), y - 2.5, 7, false, '#555555');
      }
      this.txt(unite, this.o.marge, y0 + h + 4, 7, false, '#555555');
      const bw = w / Math.max(1, D.length), saut = Math.ceil(D.length / Math.max(1, Math.floor(w / 26)));
      D.forEach((d, i) => {
        const bh = (d.v || 0) / top * h, x = x0 + i * bw + bw * 0.15;
        if (bh > 0) this.rect(x, y0, bw * 0.7, bh, d.coul || coul || this.o.vert);
        if (i % saut === 0) { const l = propre(d.lib), lw = larg(l, 6.5); this.txt(l, x0 + i * bw + bw / 2 - lw / 2, y0 - 9, 6.5, false, '#444444'); }
      });
      this.y = y0 - bas + 8;
    }
    /* Image JPEG (octets), largeur w en points, légende dessous. */
    image(id, w, h, legende, x) {
      x = x == null ? this.o.marge : x;
      this.p.push(`q ${n2(w)} 0 0 ${n2(h)} ${n2(x)} ${n2(this.y - h)} cm /${id} Do Q`);
      this.rect(x, this.y - h, w, h, null, '#bbbbbb');
      if (legende) this.couper(legende, 7, false, w).slice(0, 3).forEach((l, k) => this.txt(l, x, this.y - h - 9 - k * 8.5, 7, false, '#333333'));
    }
    ajouterJpeg(octets, w, h) { const id = 'Im' + (this.images.length + 1); this.images.push({ id, octets, w, h }); return id; }
    photos(L) {   // L = [{id, w, h, legende}] ; 3 par ligne
      const n = 3, g = 10, cw = (this.L - (n - 1) * g) / n;
      for (let i = 0; i < L.length; i += n) {
        const rang = L.slice(i, i + n), hs = rang.map(p => Math.min(cw * p.h / p.w, 200)), H = Math.max(...hs) + 30;
        this.place(H);
        rang.forEach((p, k) => { const h = hs[k], w = h * p.w / p.h; this.image(p.id, w, h, p.legende, this.o.marge + k * (cw + g)); });
        this.y -= H;
      }
    }
    signatures(a, b) {
      this.place(70); this.y -= 30;
      const w = (this.L - 20) / 2;
      [a, b].forEach((t, k) => { const x = this.o.marge + k * (w + 20); this.ligne(x, this.y, x + w, this.y, '#777777', 0.5); this.txt(t, x, this.y - 10, 8, false, '#444444'); });
      this.y -= 20;
    }
    /* Assemblage du fichier PDF. */
    octets() {
      const objs = [], N = this.pages.length;
      const add = s => { objs.push(s); return objs.length; };
      const cat = add(null), pagesId = add(null);
      const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      const gs = add('<< /Type /ExtGState /ca 0.06 /CA 0.06 >>');
      const imgs = this.images.map(im => ({ id: im.id, n: add({ dict: `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.octets.length} >>`, flux: im.octets }) }));
      const xo = imgs.map(i => `/${i.id} ${i.n} 0 R`).join(' ');
      const kids = [];
      this.pages.forEach((ops, i) => {
        // filigrane très transparent, sous le contenu
        const fil = [];
        const c = Math.cos(-0.5), s = Math.sin(-0.5);
        fil.push(`q /GS1 gs`);
        if (this.logo) fil.push(`q 260 0 0 260 ${n2(A4[0] / 2 - 130)} ${n2(A4[1] / 2 - 60)} cm /${this.logo} Do Q`);
        if (this.o.filigrane) { const w = larg(propre(this.o.filigrane), 46, true); fil.push(`BT /F2 46 Tf ${rgb(this.o.vert)} rg ${n2(c)} ${n2(s)} ${n2(-s)} ${n2(c)} ${n2(A4[0] / 2 - w / 2 * c)} ${n2(A4[1] / 2 - 120 - w / 2 * s)} Tm ${enc(propre(this.o.filigrane))} Tj ET`); }
        fil.push('Q');
        const piedG = propre(this.o.pied), piedD = `Page ${i + 1} / ${N}`;
        const pied = [`BT /F1 7.5 Tf 0.35 0.35 0.35 rg ${this.o.marge} 22 Td ${enc(piedG)} Tj ET`,
          `BT /F1 7.5 Tf 0.35 0.35 0.35 rg ${n2(A4[0] - this.o.marge - larg(piedD, 7.5))} 22 Td ${enc(piedD)} Tj ET`];
        const flux = [...fil, ...ops, ...pied].join('\n');
        const cont = add({ dict: `<< /Length ${flux.length} >>`, flux });
        kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${A4[0]} ${A4[1]}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> /ExtGState << /GS1 ${gs} 0 R >> /XObject << ${xo} >> >> /Contents ${cont} 0 R >>`));
      });
      objs[cat - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
      objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${N} >>`;
      // écriture binaire
      const parts = [], offs = []; let pos = 0;
      const put = x => { const b = typeof x === 'string' ? Uint8Array.from(x, ch => ch.charCodeAt(0) & 255) : x; parts.push(b); pos += b.length; };
      put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
      objs.forEach((o, i) => {
        offs.push(pos);
        put(`${i + 1} 0 obj\n`);
        if (typeof o === 'string') put(o + '\n');
        else { put(o.dict + '\nstream\n'); put(o.flux); put('\nendstream\n'); }
        put('endobj\n');
      });
      const xref = pos;
      put(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join(''));
      put(`trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R /Info << /Producer (Alerte Coupure 237) >> >>\nstartxref\n${xref}\n%%EOF`);
      const out = new Uint8Array(pos); let k = 0;
      for (const b of parts) { out.set(b, k); k += b.length; }
      return out;
    }
  }

  /* Image (blob, URL) -> JPEG {octets, w, h}, réduite à maxPx, sur fond blanc. */
  async function jpeg(src, maxPx) {
    const url = typeof src === 'string' ? src : URL.createObjectURL(src);
    try {
      const im = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
      const k = Math.min(1, (maxPx || 1000) / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.82));
      return { octets: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height };
    } finally { if (typeof src !== 'string') URL.revokeObjectURL(url); }
  }

  window.PDFMini = { Doc, jpeg, propre };
})();
