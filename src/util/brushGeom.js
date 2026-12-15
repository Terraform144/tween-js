/* Brush geometry: converts a raw stroke into a variable-width outline polygon.
   Implements 9 patterns: round, flat, calligraphy, taper, pencil, marker,
   airbrush, drybrush, chalk
   Based on __IIB.v.3/brush.js */

// Bruit déterministe par index : JAMAIS de Math.random ici, sinon l'aperçu
// et le trait final différeraient (brushToPoly est rappelé à chaque rendu).
function grain(i, salt = 0) {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x); // fract -> [0,1)
}

// Disque rugueux (dab de crayon/craie/pinceau sec)
function roughDisc(cx, cy, r, steps, salt) {
  const pts = [];
  for (let k = 0; k < steps; k++) {
    const a = (2 * Math.PI * k) / steps;
    const rr = r * (0.7 + 0.5 * grain(k, salt));
    pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
  }
  return pts;
}

export function dist(a, b) {  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function norm(v) {
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
}

// Lissage des points par moyenne mobile
function smoothPoints(pts, passes) {
  let p = pts.slice();
  for (let k = 0; k < (passes || 2); k++) {
    const q = [p[0]];
    for (let i = 1; i < p.length - 1; i++) {
      q.push([
        (p[i - 1][0] + p[i][0] * 2 + p[i + 1][0]) / 4,
        (p[i - 1][1] + p[i][1] * 2 + p[i + 1][1]) / 4
      ]);
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}

// Calcule la demi-épaisseur à une position donnée selon le pattern.
// i/n (index du point dans le tracé) alimentent le grain déterministe des
// patterns texturés (pencil, drybrush, chalk).
function halfWidthAt(t, dirAngle, size, pattern, i = 0, n = 1) {
  const half = size / 2;

  if (pattern === 'calligraphy') {
    const nib = Math.PI / 4; // 45 degree nib angle
    return Math.max(size * 0.08, half * (0.25 + 0.75 * Math.abs(Math.sin(dirAngle - nib))));
  }

  if (pattern === 'taper') {
    // ramp in/out over 40% of the stroke (20% at start, 20% at end)
    const e = Math.min(1, 2.5 * Math.min(t, 1 - t));
    return half * Math.min(1, e);
  }

  if (pattern === 'pencil') {
    // Crayon : grain fort, bords rugueux, largeur 50..100 % de la taille
    return half * (0.5 + 0.5 * grain(i, 1));
  }

  if (pattern === 'marker') {
    // Marqueur : quasi constant avec une légère ondulation régulière
    return half * (0.95 + 0.05 * Math.sin(t * Math.PI * 6));
  }

  if (pattern === 'airbrush') {
    // Aérographe : bouffées douces, largeur 30..100 %, aspect diffus
    const w = Math.abs(Math.sin(t * Math.PI * 2.5 + 0.7));
    return half * (0.3 + 0.7 * w * w);
  }

  if (pattern === 'drybrush') {
    // Pinceau sec : l'encre s'épuise le long du trait, bords dentelés
    return half * (1 - 0.65 * t) * (0.45 + 0.55 * grain(i, 2));
  }

  if (pattern === 'chalk') {
    // Craie : poudreux, forte rugosité, 65..100 % de la taille
    return half * (0.65 + 0.35 * grain(i, 3));
  }

  if (pattern === 'copic') {
    // Marqueur alcool (style Copic/Sketchbook) : quasi constant, très légère ondulation
    return half * (0.92 + 0.08 * grain(i, 10));
  }

  if (pattern === 'ink') {
    // Encre à bavure : bords très irréguliers qui "mouillent"
    return half * (0.72 + 0.48 * grain(i, 11));
  }

  if (pattern === 'pastel') {
    // Pastel gras : poudreux doux, 70..100 % de la taille
    return half * (0.7 + 0.3 * grain(i, 12));
  }

  if (pattern === 'spray') {
    // Aérosol : bouffées très espacées et douces, 15..100 %
    const w = Math.abs(Math.sin(t * Math.PI * 5 + 1.3));
    return half * (0.15 + 0.85 * w * w * w);
  }

  if (pattern === 'highlighter') {
    // Surligneur : large bande plate à bords nets (alpha faible au rendu)
    return half * 1.6;
  }

  if (pattern === 'glow') {
    // Néon : core rond régulier — le halo vient du rendu (shadowBlur)
    return half;
  }

  if (pattern === 'hatch') {
    // Hachures : corps plein — le motif croisé vient du remplissage (pattern)
    return half;
  }

  return half; // round, flat, double, bristles (sous-lignes gérées ailleurs)
}

// Patterns dont les extrémités de trait sont arrondies (les autres sont droites)
const ROUND_CAPS = new Set(['round', 'marker', 'airbrush', 'copic', 'ink', 'pastel', 'spray', 'glow', 'highlighter']);

/* Effets de rendu vectoriels associés à un motif (100 % vectoriel, aucun raster) :
   alpha  = opacité du remplissage (copic/surligneur/aérosol translucides)
   glow   = halo néon (shadowBlur Konva / ctx.shadow en canvas 2D)
   hatch  = remplissage en hachures (pattern de lignes diagonales) */
export const PATTERN_FX = {
  copic:       { alpha: 0.55 },
  highlighter: { alpha: 0.35 },
  spray:       { alpha: 0.28 },
  pastel:      { alpha: 0.85 },
  ink:         { alpha: 0.92 },
  glow:        { glow: true, glowBlur: 12 },
  hatch:       { hatch: true },
};

// Mappe une pression brute (PointerEvent.pressure, 0..1 ; souris = 0.5) vers un
// facteur d'échelle de la demi-largeur. sens = sensibilité 0..1 (0 = off :
// on rend 1, la taille réglée reste exacte). Pleine pression -> 1, pression
// nulle -> 0.15 (le trait ne disparaît jamais complètement).
export function pressureToScale(p, sens) {
  const c = (typeof p === 'number' && !Number.isNaN(p)) ? Math.min(1, Math.max(0, p)) : 0.5;
  return (1 - sens) + sens * (0.15 + 0.85 * c);
}

// --- Couleurs (autonomes, hex #rrggbb) ---
function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const v = parseInt(m[1], 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function rgbToHex(r, g, b) {
  const h = (x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0');
  return '#' + h(r) + h(g) + h(b);
}
// f < 1 assombrit, f > 1 éclaircit (ex. shadeColor('#ff0000', 0.5) -> bordeaux)
export function shadeColor(hex, f) {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  return rgbToHex(rgb[0] * f, rgb[1] * f, rgb[2] * f);
}
// Interpolation linéaire de deux couleurs hex (t = 0..1)
export function lerpColorHex(c1, c2, t) {
  const a = hexToRgb(c1), b = hexToRgb(c2);
  if (!a) return c2; if (!b) return c1;
  const k = Math.max(0, Math.min(1, t));
  return rgbToHex(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
}

// Génère des points pour un demi-cercle (pour les extrémités arrondies)
function capPts(E, d, r, steps) {
  const n = [-d[1], d[0]]; // vecteur normal
  const a0 = Math.atan2(n[1], n[0]);
  const pts = [];
  
  for (let k = 1; k < steps; k++) {
    const a = a0 - Math.PI * k / steps;
    pts.push([E[0] + r * Math.cos(a), E[1] + r * Math.sin(a)]);
  }
  return pts;
}

// Génère des points pour une ellipse
function ellipsePts(cx, cy, rx, ry, rot, steps) {
  const pts = [];
  for (let k = 0; k < steps; k++) {
    const t = 2 * Math.PI * k / steps;
    const ex = rx * Math.cos(t), ey = ry * Math.sin(t);
    const c = Math.cos(rot), s = Math.sin(rot);
    pts.push([
      cx + ex * c - ey * s,
      cy + ex * s + ey * c
    ]);
  }
  return pts;
}

// Forme de base pour un point unique (dab)
function dabShape(p, size, pattern) {
  const half = size / 2;
  
  if (pattern === 'flat') {
    return {
      points: [
        [p[0] - half, p[1] - half],
        [p[0] + half, p[1] - half],
        [p[0] + half, p[1] + half],
        [p[0] - half, p[1] + half]
      ]
    };
  }
  
  if (pattern === 'calligraphy') {
    return { points: ellipsePts(p[0], p[1], half, Math.max(half * 0.3, 1), -Math.PI / 4, 12) };
  }
  
  if (pattern === 'taper') {
    return { points: ellipsePts(p[0], p[1], half / 2, half / 2, 0, 10) };
  }

  if (pattern === 'pencil') {
    return { points: roughDisc(p[0], p[1], half * 0.7, 8, 4) };
  }

  if (pattern === 'marker') {
    return { points: ellipsePts(p[0], p[1], half, half, 0, 12) };
  }

  if (pattern === 'airbrush') {
    return { points: ellipsePts(p[0], p[1], half, half * 0.85, 0, 14) };
  }

  if (pattern === 'drybrush') {
    return { points: roughDisc(p[0], p[1], half * 0.5, 7, 5) };
  }

  if (pattern === 'chalk') {
    return { points: roughDisc(p[0], p[1], half, 9, 6) };
  }

  if (pattern === 'copic' || pattern === 'glow' || pattern === 'hatch') {
    return { points: ellipsePts(p[0], p[1], half, half, 0, 12) };
  }

  if (pattern === 'ink') {
    return { points: roughDisc(p[0], p[1], half * 0.85, 9, 11) };
  }

  if (pattern === 'pastel') {
    return { points: roughDisc(p[0], p[1], half * 0.85, 9, 12) };
  }

  if (pattern === 'spray') {
    return { points: ellipsePts(p[0], p[1], half * 1.2, half * 1.2, 0, 16) };
  }

  if (pattern === 'highlighter') {
    const w = half * 1.6, h = half * 0.55;
    return { points: [[p[0]-w, p[1]-h], [p[0]+w, p[1]-h], [p[0]+w, p[1]+h], [p[0]-w, p[1]+h]] };
  }

  // round (défaut)
  return { points: ellipsePts(p[0], p[1], half, half, 0, 12) };
}

// Calcule la bounding box d'une série de points
export function bboxOf(pts) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const minx = Math.min(...xs), maxx = Math.max(...xs);
  const miny = Math.min(...ys), maxy = Math.max(...ys);
  return {
    minx, maxx, miny, maxy,
    w: maxx - minx,
    h: maxy - miny,
    cx: (minx + maxx) / 2,
    cy: (miny + maxy) / 2
  };
}

/* Construit le contour (outline) d'une ligne centrale.
   rawPts: [[x,y],...] coordonnées absolues. size: taille du pinceau.
   ps(i): facteur de demi-largeur par point (pression). jitter: 0..1,
   variation déterministe de largeur à chaque point (grain par index).
   Retourne le tableau de points du contour (absolu). */
function strokeOutline(rawPts, size, pattern, ps, jitter = 0) {
  let pts = rawPts;
  if (pts.length > 2) pts = smoothPoints(pts, 2);

  // Cas spécial : un seul point (dab)
  if (pts.length === 1 || (pts.length === 2 && dist(pts[0], pts[1]) < 2)) {
    return dabShape(pts[0], size * ps(0), pattern).points;
  }

  const n = pts.length;
  const left = [], right = [], hw = new Array(n);
  const jit = Math.max(0, Math.min(1, jitter || 0));

  // Calculer les points gauche et droite pour chaque point du trait
  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(n - 1, i + 1)];
    const d = norm([next[0] - prev[0], next[1] - prev[1]]);
    let h = halfWidthAt(i / (n - 1), Math.atan2(d[1], d[0]), size, pattern, i, n) * ps(i);
    if (jit > 0) h *= 1 + jit * (grain(i, 21) - 0.5) * 1.6; // jitter déterministe
    hw[i] = h;
    const nv = [-d[1], d[0]]; // vecteur normal à gauche
    left.push([pts[i][0] + nv[0] * hw[i], pts[i][1] + nv[1] * hw[i]]);
    right.push([pts[i][0] - nv[0] * hw[i], pts[i][1] - nv[1] * hw[i]]);
  }

  const outline = left.slice();

  // Pour les patterns à extrémités arrondies, ajouter les caps
  if (ROUND_CAPS.has(pattern)) {
    const dEnd = norm([pts[n - 1][0] - pts[n - 2][0], pts[n - 1][1] - pts[n - 2][1]]);
    outline.push(...capPts(pts[n - 1], dEnd, hw[n - 1], 8));
    for (let i = n - 1; i >= 0; i--) outline.push(right[i]);
    const dStart = norm([pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]]);
    outline.push(...capPts(pts[0], [-dStart[0], -dStart[1]], hw[0], 8));
  } else {
    // Pour les autres patterns, simplement ajouter les points droits dans l'ordre inverse
    for (let i = n - 1; i >= 0; i--) outline.push(right[i]);
  }

  return outline;
}

/* Contour élargi et rugueux pour la bordure humide de l'aquarelle (watercolor) :
   même ligne centrale, demi-largeur augmentée avec grain déterministe. */
function strokeOutlineEdge(rawPts, size, ps, jitter = 0) {
  let pts = rawPts;
  if (pts.length > 2) pts = smoothPoints(pts, 2);
  if (pts.length === 1 || (pts.length === 2 && dist(pts[0], pts[1]) < 2)) {
    return roughDisc(pts[0][0], pts[0][1], (size * ps(0)) / 2 * 1.3, 10, 30);
  }
  const n = pts.length;
  const left = [], right = [], hw = new Array(n);
  const jit = Math.max(0, Math.min(1, jitter || 0));
  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(n - 1, i + 1)];
    const d = norm([next[0] - prev[0], next[1] - prev[1]]);
    let h = (size / 2) * ps(i) * (1.12 + 0.28 * grain(i, 30));
    if (jit > 0) h *= 1 + jit * (grain(i, 31) - 0.5) * 1.6;
    hw[i] = h;
    const nv = [-d[1], d[0]];
    left.push([pts[i][0] + nv[0] * hw[i], pts[i][1] + nv[1] * hw[i]]);
    right.push([pts[i][0] - nv[0] * hw[i], pts[i][1] - nv[1] * hw[i]]);
  }
  const outline = left.slice();
  const dEnd = norm([pts[n - 1][0] - pts[n - 2][0], pts[n - 1][1] - pts[n - 2][1]]);
  outline.push(...capPts(pts[n - 1], dEnd, hw[n - 1], 8));
  for (let i = n - 1; i >= 0; i--) outline.push(right[i]);
  const dStart = norm([pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]]);
  outline.push(...capPts(pts[0], [-dStart[0], -dStart[1]], hw[0], 8));
  return outline;
}

/* Contour d'une sous-ligne parallèle, décalée de `offset` le long de la
   normale à la ligne centrale, avec sa propre demi-largeur (size réduit).
   Utilisé par les motifs multi-traits : double, bristles. */
function shiftedOutline(rawPts, size, offset, ps, jitter = 0, salt = 0) {
  let pts = rawPts;
  if (pts.length > 2) pts = smoothPoints(pts, 2);

  if (pts.length === 1 || (pts.length === 2 && dist(pts[0], pts[1]) < 2)) {
    return dabShape([pts[0][0] + offset, pts[0][1]], size * ps(0), 'round').points;
  }

  const n = pts.length;
  const left = [], right = [], hw = new Array(n);
  const jit = Math.max(0, Math.min(1, jitter || 0));

  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(n - 1, i + 1)];
    const d = norm([next[0] - prev[0], next[1] - prev[1]]);
    let h = (size / 2) * ps(i);
    if (jit > 0) h *= 1 + jit * (grain(i, 22 + salt) - 0.5) * 1.6;
    hw[i] = h;
    const nv = [-d[1], d[0]];
    left.push([pts[i][0] + nv[0] * (offset + hw[i]), pts[i][1] + nv[1] * (offset + hw[i])]);
    right.push([pts[i][0] + nv[0] * (offset - hw[i]), pts[i][1] + nv[1] * (offset - hw[i])]);
  }

  const outline = left.slice();
  const dEnd = norm([pts[n - 1][0] - pts[n - 2][0], pts[n - 1][1] - pts[n - 2][1]]);
  const nvEnd = [-dEnd[1], dEnd[0]];
  const cEnd = [pts[n - 1][0] + nvEnd[0] * offset, pts[n - 1][1] + nvEnd[1] * offset];
  outline.push(...capPts(cEnd, dEnd, hw[n - 1], 6));
  for (let i = n - 1; i >= 0; i--) outline.push(right[i]);
  const dStart = norm([pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]]);
  const nvStart = [-dStart[1], dStart[0]];
  const cStart = [pts[0][0] + nvStart[0] * offset, pts[0][1] + nvStart[1] * offset];
  outline.push(...capPts(cStart, [-dStart[0], -dStart[1]], hw[0], 6));
  return outline;
}

/* --- Tampons (stamps) le long du tracé ---
   Forme d'un tampon individuel. kind: dot | star | leaf | grass.
   angle = orientation (tangente du tracé), salt = grain déterministe. */
function stampShape(p, size, kind, angle, salt = 0) {
  const half = size / 2;
  const c = Math.cos(angle), s = Math.sin(angle);
  const rot = (x, y) => [p[0] + x * c - y * s, p[1] + x * s + y * c];
  if (kind === 'star') {
    // étoile à 5 branches (2 rayons alternés), légèrement rugueuse
    const pts = [];
    const n = 10;
    for (let k = 0; k < n; k++) {
      const a = (Math.PI * 2 * k) / n - Math.PI / 2;
      const r = half * (k % 2 === 0 ? 1 : 0.45) * (0.85 + 0.3 * grain(k, salt));
      pts.push(rot(Math.cos(a) * r, Math.sin(a) * r));
    }
    return { points: pts };
  }
  if (kind === 'leaf') {
    // feuille : ellipse allongée tournée selon la tangente
    return { points: ellipsePts(p[0], p[1], half * 0.35, half, angle, 10) };
  }
  if (kind === 'grass') {
    // herbe : 3 triangles fins (lames) penchés selon la tangente
    const tris = [];
    for (let b = -1; b <= 1; b++) {
      const lean = b * 0.5 + (grain(b + 3, salt) - 0.5) * 0.25;
      const base = rot(b * half * 0.35, 0);
      const tip = rot(Math.sin(lean) * half, -Math.cos(lean) * half);
      const dx = tip[0] - base[0], dy = tip[1] - base[1];
      const dl = Math.hypot(dx, dy) || 1;
      const w = half * 0.1;
      tris.push([
        base,
        [base[0] - dy / dl * w, base[1] + dx / dl * w],
        tip,
      ]);
    }
    return { polys: tris.map(t => ({ points: t })) };
  }
  // dot : disque rugueux
  return { points: roughDisc(p[0], p[1], half * 0.9, 9, salt) };
}

/* Tampons posés le long du tracé, espacés selon spacingPct (0..100 % de la
   taille : 100 % = tampons qui se touchent). Retourne [{ points }].
   Déterministe (grain par index). */
export function stampDabs(corePts, size, kind = 'star', spacingPct = 25, salt = 31) {
  if (!corePts || corePts.length === 0) return [];
  const L = polyLength(corePts);
  const step = Math.max(2, (size * Math.max(1, Math.min(100, spacingPct))) / 100);
  const out = [];
  // un tampon au départ, puis tous les step le long de l'arc
  const count = Math.max(1, Math.floor(L / step) + 1);
  for (let k = 0; k < count; k++) {
    const s = Math.min(L, k * step);
    const p = pointAtArc(corePts, s);
    // tangente locale
    const p2 = pointAtArc(corePts, Math.min(L, s + 1));
    const angle = Math.atan2(p2[1] - p[1], p2[0] - p[0]);
    const sh = stampShape(p, size * (0.85 + 0.3 * grain(k, salt)), kind, angle + (grain(k, salt + 1) - 0.5) * 0.6, salt + k);
    if (sh.polys) out.push(...sh.polys);
    else out.push({ points: sh.points });
  }
  return out;
}

/* --- Dégradé le long du trait : le tracé est découpé en quads (un par
   segment du core lissé), chacun portera sa propre couleur (assignée par
   l'appelant via poly.fill). Retourne [{ points }]. */
export function gradientQuads(rawPts, size, ps = null, jitter = 0, salt = 41) {
  let pts = rawPts;
  if (pts.length > 2) pts = smoothPoints(pts, 2);
  if (pts.length === 1) {
    const d = dabShape(pts[0], size * (ps ? ps(0) : 1), 'round');
    return [{ points: d.points }];
  }
  const n = pts.length;
  const hw = new Array(n);
  const jit = Math.max(0, Math.min(1, jitter || 0));
  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(n - 1, i + 1)];
    const d = norm([next[0] - prev[0], next[1] - prev[1]]);
    let h = (size / 2) * (ps && ps(i) != null ? ps(i) : 1);
    if (jit > 0) h *= 1 + jit * (grain(i, salt) - 0.5) * 1.6;
    hw[i] = h;
  }
  const quads = [];
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const d = norm([b[0] - a[0], b[1] - a[1]]);
    const nv = [-d[1], d[0]];
    quads.push({
      points: [
        [a[0] + nv[0] * hw[i], a[1] + nv[1] * hw[i]],
        [b[0] + nv[0] * hw[i + 1], b[1] + nv[1] * hw[i + 1]],
        [b[0] - nv[0] * hw[i + 1], b[1] - nv[1] * hw[i + 1]],
        [a[0] - nv[0] * hw[i], a[1] - nv[1] * hw[i]],
      ],
    });
  }
  return quads;
}

/* rawPts: [[x,y],...] absolute stage coordinates (>= 1 point).
   pressureScale (optionnel) : facteur de demi-largeur par point (0..1+),
   typiquement produit par pressureToScale — null = taille fixe historique.
   Returns { points: outline (absolute), w, h, cx, cy } */
export function brushToPoly(rawPts, size, pattern = 'round', pressureScale = null) {
  pattern = pattern || 'round';
  size = Math.max(1, size);
  const ps = (i) => (pressureScale && pressureScale[i] != null) ? pressureScale[i] : 1;
  const points = strokeOutline(rawPts, size, pattern, ps, 0);
  return Object.assign({ points }, bboxOf(points));
}

/* Variante multi-polygones de brushToPoly : certains motifs (double, bristles)
   produisent plusieurs contours parallèles. jitter (0..1) ajoute une variation
   déterministe de largeur point par point.
   Returns { polys: [{ points, w, h, cx, cy }, ...], w, h, cx, cy } (bbox globale) */
export function brushToPolys(rawPts, size, pattern = 'round', pressureScale = null, jitter = 0, opts = null) {
  pattern = pattern || 'round';
  size = Math.max(1, size);
  const ps = (i) => (pressureScale && pressureScale[i] != null) ? pressureScale[i] : 1;
  opts = opts || {};

  let outlines;
  if (pattern === 'double') {
    // Double trait : deux lignes parallèles fines de part et d'autre du centre
    outlines = [-size * 0.55, size * 0.55].map(off => shiftedOutline(rawPts, size * 0.28, off, ps, jitter, 0));
  } else if (pattern === 'bristles') {
    // Poils (bristles) : 5 traits fins en éventail autour de la ligne centrale
    outlines = [-0.4, -0.2, 0, 0.2, 0.4].map((o, k) => shiftedOutline(rawPts, size * 0.22, size * o, ps, jitter, k + 1));
  } else if (pattern === 'stamp') {
    // Tampons le long du tracé (espacement réglable en % de la taille)
    return Object.assign(
      { polys: stampDabs(rawPts, size, opts.stampKind || 'star', opts.spacing != null ? opts.spacing : 25).map(p => Object.assign({ points: p.points }, bboxOf(p.points))) },
      (() => { const all = stampDabs(rawPts, size, opts.stampKind || 'star', opts.spacing != null ? opts.spacing : 25).map(p => p.points); let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const pl of all) for (const q of pl) { a = Math.min(a, q[0]); b = Math.min(b, q[1]); c = Math.max(c, q[0]); d = Math.max(d, q[1]); } return { w: c - a, h: d - b, cx: (a + c) / 2, cy: (b + d) / 2 }; })()
    );
  } else if (pattern === 'watercolor') {
    // Aquarelle : core + bordure humide (outline élargi et rugueux, role 'edge')
    const core = strokeOutline(rawPts, size, 'round', ps, jitter);
    const edgePts = strokeOutlineEdge(rawPts, size, ps, jitter);
    outlines = [core, edgePts];
    const polys = outlines.map((points, idx) => Object.assign({ points, role: idx === 1 ? 'edge' : 'core' }, bboxOf(points)));
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (const p of polys) { minx = Math.min(minx, p.cx - p.w / 2); maxx = Math.max(maxx, p.cx + p.w / 2); miny = Math.min(miny, p.cy - p.h / 2); maxy = Math.max(maxy, p.cy + p.h / 2); }
    return { polys, w: maxx - minx, h: maxy - miny, cx: (minx + maxx) / 2, cy: (miny + maxy) / 2 };
  } else {
    outlines = [strokeOutline(rawPts, size, pattern, ps, jitter)];
  }

  const polys = outlines.map(points => Object.assign({ points }, bboxOf(points)));
  // Bounding box globale
  let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
  for (const p of polys) {
    minx = Math.min(minx, p.cx - p.w / 2); maxx = Math.max(maxx, p.cx + p.w / 2);
    miny = Math.min(miny, p.cy - p.h / 2); maxy = Math.max(maxy, p.cy + p.h / 2);
  }
  return { polys, w: maxx - minx, h: maxy - miny, cx: (minx + maxx) / 2, cy: (miny + maxy) / 2 };
}

// Longueur totale d'un polyline [[x,y],...]
function polyLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
  return L;
}

// Point à l'abscisse curviligne s sur le polyline
function pointAtArc(pts, s) {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = dist(pts[i - 1], pts[i]);
    if (acc + seg >= s && seg > 0) {
      const t = (s - acc) / seg;
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
    }
    acc += seg;
  }
  return pts[pts.length - 1].slice();
}

/* Éclaboussures (spatter) autour du tracé principal.
   corePts : points centraux du tracé (absolus). size : taille du pinceau.
   intensity : 0..1 (0 = aucune goutte). Retourne [{dx,dy,r}] relatifs au
   centre (cx,cy) du tracé, déterministes (grain par index, jamais Math.random
   sinon l'aperçu et le trait final différeraient). */
export function spatterDots(corePts, size, intensity, salt = 7) {
  const inten = Math.max(0, Math.min(1, intensity || 0));
  if (inten <= 0 || !corePts || corePts.length === 0) return [];
  const L = polyLength(corePts);
  const bb = bboxOf(corePts);
  const cx = bb.cx, cy = bb.cy;
  // densité : ~1 goutte tous les size/2 px le long du tracé, modulée par l'intensité
  const count = Math.round((L / Math.max(3, size * 0.5)) * inten * 2.5);
  const dots = [];
  for (let k = 0; k < count; k++) {
    const s = grain(k, salt) * L;                 // position le long du tracé
    const p = pointAtArc(corePts, s);
    const off = (0.55 + 2.2 * grain(k, salt + 1)) * size; // distance au core
    const ang = grain(k, salt + 2) * Math.PI * 2;
    const r = Math.max(0.4, (0.35 + grain(k, salt + 3) * 0.9) * size * 0.16 * (0.4 + inten));
    dots.push({ dx: p[0] + Math.cos(ang) * off - cx, dy: p[1] + Math.sin(ang) * off - cy, r });
  }
  return dots;
}

export { smoothPoints, halfWidthAt };
