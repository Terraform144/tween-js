// tween-runtime.js — runtime autonome (aucune dépendance) pour rejouer,
// comme objets de jeu réutilisables, les symboles exportés depuis TweenJS.
//
// Usage typique dans un jeu :
//
//   import { CharacterClip } from './Character.js';
//   const hero = new CharacterClip({ x: 100, y: 200 });
//   hero.gotoAndPlay('walk');
//   // dans la boucle de jeu :
//   hero.update(dt);      // dt en millisecondes
//   hero.draw(ctx);        // dessine sur un canvas 2D existant

function lerp(a, b, t) { return a + (b - a) * t; }

// Piste audio (copie autonome de core/audio.js) : joue les sons (assets
// kind:'audio', dataUrl) posés sur une frame, via new Audio().
function tjsPlayFrameSounds(data, frame) {
  if (typeof Audio === 'undefined' || !data || !data.audio) return;
  for (const ev of data.audio) {
    if (ev.frame !== frame) continue;
    const asset = (data.assets || {})[ev.assetId];
    if (asset && asset.dataUrl) {
      try { new Audio(asset.dataUrl).play(); } catch (e) { /* son illisible : ignoré */ }
    }
  }
}

function applyEasing(t, easing) {
  if (easing === 'easeIn') return t * t;
  if (easing === 'easeOut') return 1 - (1 - t) * (1 - t);
  if (easing === 'easeInOut') return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  return t;
}

function hexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '#000000');
  if (!m) return { r: 0, g: 0, b: 0, a: 1 };
  return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16), a: 1 };
}

function clamp255(n) { return Math.max(0, Math.min(255, Math.round(n))); }

// 'transparent' (cf. TRANSPARENT dans core/model.js côté éditeur) = rgba(0,0,0,0) :
// on interpole le canal alpha pour qu'un tween vers/depuis transparent fasse
// fondre la couleur au lieu de virer au noir. Copie autonome de lerpColor
// (playback/interpolate.js) — même discipline que pivot/caméra.
function colorToRgba(c) {
  if (c === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  return hexToRgb(c);
}

function lerpColor(hexA, hexB, t) {
  if (hexA === hexB) return hexA;
  const a = colorToRgba(hexA), b = colorToRgba(hexB);
  const alpha = lerp(a.a, b.a, t);
  // Fondu vers/depuis transparent : on garde les canaux RGB de la couleur
  // opaque (seul l'alpha descend) — même règle que playback/interpolate.js.
  let r, g, bl;
  if (a.a === 0) { r = b.r; g = b.g; bl = b.b; }
  else if (b.a === 0) { r = a.r; g = a.g; bl = a.b; }
  else { r = lerp(a.r, b.r, t); g = lerp(a.g, b.g, t); bl = lerp(a.b, b.b, t); }
  if (alpha >= 1) return '#' + clamp255(r).toString(16).padStart(2, '0') + clamp255(g).toString(16).padStart(2, '0') + clamp255(bl).toString(16).padStart(2, '0');
  return `rgba(${clamp255(r)},${clamp255(g)},${clamp255(bl)},${Math.round(alpha * 1000) / 1000})`;
}

// --- motion guide (copies autonomes de core/guide.js + playback/resolve.js)
function computeGuideOwner(layers) {
  const owner = new Array(layers.length).fill(-1);
  let openGuide = -1;
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i];
    if (l.guide) openGuide = i;
    else if (l.guided && openGuide >= 0) owner[i] = openGuide;
    else openGuide = -1;
  }
  return owner;
}

// Copie autonome de tweenKfAt (core/guide.js).
function tweenKfAt(layer, frameIndex) {
  const kfs = layer.keyframes || [];
  for (let i = kfs.length - 1; i >= 0; i--) {
    const kf = kfs[i];
    if (!kf.tween || kf.index > frameIndex) continue;
    const next = getNextKeyframe(layer, kf);
    if (!next || frameIndex <= next.index) return kf;
  }
  return null;
}

function samplePath(points, closed) {
  if (!points || points.length < 2) return null;
  const segs = [];
  for (let i = 1; i < points.length; i++) segs.push([points[i - 1], points[i]]);
  if (closed && points.length > 1) segs.push([points[points.length - 1], points[0]]);
  const SUB = 16;
  const flat = [{ x: points[0].x, y: points[0].y }];
  const cum = [0];
  let length = 0;
  let prev = flat[0];
  for (const pair of segs) {
    const a = pair[0], b = pair[1];
    const c1 = a.cOut ? { x: a.x + a.cOut.x, y: a.y + a.cOut.y } : { x: a.x, y: a.y };
    const c2 = b.cIn ? { x: b.x + b.cIn.x, y: b.y + b.cIn.y } : { x: b.x, y: b.y };
    const bezier = !!(a.cOut || b.cIn);
    for (let s = 1; s <= SUB; s++) {
      const t = s / SUB;
      let p;
      if (bezier) {
        const mt = 1 - t;
        p = {
          x: mt * mt * mt * a.x + 3 * mt * mt * t * c1.x + 3 * mt * t * t * c2.x + t * t * t * b.x,
          y: mt * mt * mt * a.y + 3 * mt * mt * t * c1.y + 3 * mt * t * t * c2.y + t * t * t * b.y,
        };
      } else {
        p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
      length += Math.hypot(p.x - prev.x, p.y - prev.y);
      cum.push(length);
      flat.push(p);
      prev = p;
    }
  }
  if (length <= 0) return null;
  return {
    length: length,
    pointAt: function (t) {
      const target = Math.max(0, Math.min(1, t)) * length;
      const i = segAt(target);
      const l0 = cum[i - 1], l1 = cum[i];
      const f = l1 > l0 ? (target - l0) / (l1 - l0) : 0;
      return { x: flat[i - 1].x + (flat[i].x - flat[i - 1].x) * f, y: flat[i - 1].y + (flat[i].y - flat[i - 1].y) * f };
    },
    angleAt: function (t) {
      const target = Math.max(0, Math.min(1, t)) * length;
      const i = segAt(target);
      return Math.atan2(flat[i].y - flat[i - 1].y, flat[i].x - flat[i - 1].x) * 180 / Math.PI;
    },
  };
  function segAt(target) {
    let lo = 0, hi = cum.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < target) lo = mid + 1; else hi = mid; }
    return Math.max(1, lo);
  }
}

// --- dégradés (copies autonomes de core/gradient.js) ---
function gradientLocalBoxKonva(el, renderedHeight) {
  if (el.kind === 'bitmap' || el.shapeType === 'rect') return { x: 0, y: 0, w: el.width || 0, h: el.height || 0 };
  if (el.shapeType === 'ellipse') return { x: -(el.width || 0) / 2, y: -(el.height || 0) / 2, w: el.width || 0, h: el.height || 0 };
  if (el.shapeType === 'text') return { x: 0, y: 0, w: el.width || 0, h: renderedHeight || el.height || (el.fontSize || 24) * 1.2 };
  const pts = el.points || [];
  if (!pts.length) return { x: 0, y: 0, w: 0, h: 0 };
  const xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
  const minX = Math.min.apply(null, xs), minY = Math.min.apply(null, ys);
  return { x: minX, y: minY, w: Math.max.apply(null, xs) - minX, h: Math.max.apply(null, ys) - minY };
}
// drawShape centre rect/ellipse/bitmap/texte en -w/2,-h/2 (repère local runtime)
function gradientLocalBoxRuntime(el) {
  const b = gradientLocalBoxKonva(el, null);
  if (el.kind === 'bitmap' || el.shapeType === 'rect' || el.shapeType === 'ellipse' || el.shapeType === 'text') {
    return { x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h };
  }
  return b;
}
function gradientPoint(box, fx, fy) { return { x: box.x + fx * box.w, y: box.y + fy * box.h }; }

function lerpGradient(a, b, t) {
  if (!a || !b || a.type !== b.type) return a;
  const sa = a.stops || [], sb = b.stops || [];
  if (sa.length !== sb.length || !sa.length) return t < 0.5 ? a : b;
  const stops = sa.map(function (s, i) {
    return { offset: lerp(s.offset, sb[i].offset, t), color: lerpColor(s.color, sb[i].color, t) };
  });
  if (a.type === 'radial') return { type: 'radial', cx: lerp(a.cx, b.cx, t), cy: lerp(a.cy, b.cy, t), r: lerp(a.r, b.r, t), stops: stops };
  return { type: 'linear', x1: lerp(a.x1, b.x1, t), y1: lerp(a.y1, b.y1, t), x2: lerp(a.x2, b.x2, t), y2: lerp(a.y2, b.y2, t), stops: stops };
}

// Construit l'objet CanvasGradient pour drawShape (repère local runtime).
function makeCanvasGradient(ctx, g, box) {
  const pt = function (fx, fy) { return gradientPoint(box, fx, fy); };
  let grad;
  if (g.type === 'radial') {
    const c = pt(g.cx, g.cy);
    grad = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, Math.max(0.01, g.r * box.w));
  } else {
    const p1 = pt(g.x1, g.y1), p2 = pt(g.x2, g.y2);
    grad = ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y);
  }
  for (const s of g.stops || []) grad.addColorStop(Math.max(0, Math.min(1, s.offset)), s.color);
  return grad;
}

// pivotX/pivotY interpolables (voir playback/interpolate.js côté éditeur).
const NUMERIC_PROPS = ['x', 'y', 'rotation', 'scaleX', 'scaleY', 'opacity', 'width', 'height', 'pivotX', 'pivotY'];
const COLOR_PROPS = ['fill', 'stroke'];

// --- Shape hints (copie autonome de core/shapeHints.js, même discipline) ---
// match[i] = index dans b.points correspondant à a.points[i] ; null si pas de
// hints communs (l'appelant retombe sur l'appariement par index).
function computePointMatch(aPoints, bPoints, aHints, bHints) {
  var n = aPoints.length, m = bPoints.length;
  if (!n || n !== m) return null;
  var pairs = [];
  for (var hi = 0; hi < (aHints || []).length; hi++) {
    var ha = aHints[hi];
    var hb = null;
    for (var hj = 0; hj < (bHints || []).length; hj++) if (bHints[hj].id === ha.id) { hb = bHints[hj]; break; }
    if (hb && ha.pointIndex >= 0 && ha.pointIndex < n && hb.pointIndex >= 0 && hb.pointIndex < m) pairs.push([ha.pointIndex, hb.pointIndex]);
  }
  if (!pairs.length) return null;
  pairs.sort(function (p, q) { return p[0] - q[0]; });
  var match = new Array(n), i;
  for (i = 0; i < n; i++) match[i] = -1;
  for (i = 0; i < pairs.length; i++) match[pairs[i][0]] = pairs[i][1];
  // Points non hintés : bijection 1 à 1 dans l'ordre circulaire global en
  // partant du premier hint des deux côtés (même logique que core/shapeHints.js).
  var usedB = {}, restA = [], restB = [];
  for (i = 0; i < pairs.length; i++) usedB[pairs[i][1]] = true;
  for (var s = 0; s < n; s++) { var ia = (pairs[0][0] + s) % n; if (match[ia] === -1) restA.push(ia); }
  for (var s2 = 0; s2 < m; s2++) { var ib = (pairs[0][1] + s2) % m; if (!usedB[ib]) restB.push(ib); }
  for (i = 0; i < restA.length; i++) match[restA[i]] = restB[i];
  return match;
}

function lerpHandle(h1, h2, t) {
  const a = h1 || { x: 0, y: 0 };
  const b = h2 || { x: 0, y: 0 };
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function lerpPoint(p, q, t) {
  return {
    x: lerp(p.x, q.x, t),
    y: lerp(p.y, q.y, t),
    cIn: (p.cIn || q.cIn) ? lerpHandle(p.cIn, q.cIn, t) : null,
    cOut: (p.cOut || q.cOut) ? lerpHandle(p.cOut, q.cOut, t) : null,
    smooth: p.smooth,
  };
}

function interpolateElement(a, b, t) {
  const out = JSON.parse(JSON.stringify(a));
  if (!b) return out;
  for (const p of NUMERIC_PROPS) {
    if (typeof a[p] === 'number' && typeof b[p] === 'number') out[p] = lerp(a[p], b[p], t);
  }
  for (const p of COLOR_PROPS) {
    if (typeof a[p] === 'string' && typeof b[p] === 'string') out[p] = lerpColor(a[p], b[p], t);
  }
  if (a.fillGradient && b.fillGradient) out.fillGradient = lerpGradient(a.fillGradient, b.fillGradient, t);
  // Morphing point à point si les deux courbes ont le même nombre de points.
  // Avec shape hints communs (même id des deux côtés) : la permutation
  // computePointMatch aligne les points hintés (copie autonome de
  // core/shapeHints.js) ; sinon même index = points correspondants.
  if (Array.isArray(a.points) && Array.isArray(b.points) && a.points.length === b.points.length && a.points.length > 0) {
    var match = computePointMatch(a.points, b.points, a.shapeHints, b.shapeHints);
    out.points = match
      ? a.points.map((p, i) => lerpPoint(p, b.points[match[i]], t))
      : a.points.map((p, i) => lerpPoint(p, b.points[i], t));
  }
  // Maillage de déformation bitmap (cf. core/warp.js côté éditeur) :
  // interpolation des intersections si la structure cols/rows concorde.
  if (Array.isArray(a.warpPoints) && Array.isArray(b.warpPoints)
    && a.warp && b.warp && a.warp.cols === b.warp.cols && a.warp.rows === b.warp.rows
    && a.warpPoints.length === b.warpPoints.length && a.warpPoints.length > 0) {
    out.warpPoints = a.warpPoints.map((p, i) => ({
      x: lerp(p.x, b.warpPoints[i].x, t),
      y: lerp(p.y, b.warpPoints[i].y, t),
    }));
  }
  return out;
}

// --- Maillage de déformation bitmap (copie autonome de core/warp.js) ---
// Le runtime exporté ne doit importer aucun module de l'éditeur : les
// fonctions de maillage sont dupliquées ici, à maintenir en parallèle.

function warpPointCount(cols, rows) {
  return (cols + 1) * (rows + 1);
}

function defaultWarpGrid(w, h, cols, rows) {
  const pts = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) pts.push({ x: (w * i) / cols, y: (h * j) / rows });
  }
  return pts;
}

function hasValidWarp(el) {
  return !!(el.warp && Array.isArray(el.warpPoints)
    && el.warpPoints.length === warpPointCount(el.warp.cols, el.warp.rows)
    && el.warpPoints.every((p) => p && typeof p.x === 'number' && typeof p.y === 'number'));
}

function affineFromTriangle(s, d) {
  const [s1, s2, s3] = s;
  const [d1, d2, d3] = d;
  const det = s1.x * (s2.y - s3.y) - s2.x * (s1.y - s3.y) + s3.x * (s1.y - s2.y);
  if (Math.abs(det) < 1e-9) return null;
  const a = (d1.x * (s2.y - s3.y) + d2.x * (s3.y - s1.y) + d3.x * (s1.y - s2.y)) / det;
  const c = (d1.x * (s3.x - s2.x) + d2.x * (s1.x - s3.x) + d3.x * (s2.x - s1.x)) / det;
  const b = (d1.y * (s2.y - s3.y) + d2.y * (s3.y - s1.y) + d3.y * (s1.y - s2.y)) / det;
  const dd = (d1.y * (s3.x - s2.x) + d2.y * (s1.x - s3.x) + d3.y * (s2.x - s1.x)) / det;
  return [a, b, c, dd, d1.x - a * s1.x - c * s1.y, d1.y - b * s1.x - dd * s1.y];
}

const WARP_SEAM_PAD = 0.6;

function drawWarpTriangle(ctx, img, w, h, s, d) {
  const m = affineFromTriangle(s, d);
  if (!m) return;
  const [a, b, c, dd, e, f] = m;
  const cx = (d[0].x + d[1].x + d[2].x) / 3;
  const cy = (d[0].y + d[1].y + d[2].y) / 3;
  ctx.save();
  ctx.beginPath();
  d.forEach((p, k) => {
    const vx = p.x - cx, vy = p.y - cy;
    const len = Math.hypot(vx, vy) || 1;
    const px = p.x + (vx / len) * WARP_SEAM_PAD;
    const py = p.y + (vy / len) * WARP_SEAM_PAD;
    if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, dd, e, f);
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  ctx.drawImage(img, 0, 0, iw, ih, 0, 0, w, h);
  ctx.restore();
}

function drawWarpImage(ctx, img, el) {
  const cols = el.warp.cols, rows = el.warp.rows;
  const src = defaultWarpGrid(el.width, el.height, cols, rows);
  const dst = el.warpPoints;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const p00 = j * (cols + 1) + i;
      const p10 = p00 + 1;
      const p01 = p00 + (cols + 1);
      const p11 = p01 + 1;
      drawWarpTriangle(ctx, img, el.width, el.height,
        [src[p00], src[p10], src[p01]], [dst[p00], dst[p10], dst[p01]]);
      drawWarpTriangle(ctx, img, el.width, el.height,
        [src[p10], src[p11], src[p01]], [dst[p10], dst[p11], dst[p01]]);
    }
  }
}
function getActiveKeyframe(layer, frameIndex) {
  let active = layer.keyframes[0];
  for (const kf of layer.keyframes) {
    if (kf.index <= frameIndex) active = kf; else break;
  }
  return active;
}

function getKeyframeAt(layer, index) {
  for (const kf of layer.keyframes) {
    if (kf.index === index) return kf;
  }
  return null;
}

function getNextKeyframe(layer, kf) {
  const idx = layer.keyframes.indexOf(kf);
  return layer.keyframes[idx + 1] || null;
}

function resolveLayerAtFrame(layer, frameIndex) {
  const kf = getActiveKeyframe(layer, frameIndex);
  if (!kf) return [];
  if (!kf.tween) return kf.elements;
  const next = getNextKeyframe(layer, kf);
  if (!next || next.index === kf.index) return kf.elements;
  const span = next.index - kf.index;
  const raw = Math.min(1, Math.max(0, (frameIndex - kf.index) / span));
  const t = applyEasing(raw, kf.tween.easing);
  return kf.elements.map((el) => {
    const target = next.elements.find((e) => e.id === el.id);
    return interpolateElement(el, target, t);
  });
}

function tracePath(ctx, points, closed) {
  if (!points.length) return;
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) traceSegment(ctx, points[i - 1], points[i]);
  if (closed && points.length > 1) {
    traceSegment(ctx, points[points.length - 1], points[0]);
    ctx.closePath();
  }
}

// ---------------------------------------------------------------------------
// Skinning (bones) — copies autonomes de core/model.js + Stage.js renderInto.
// Déforme les ancres ET les poignées Bézier (cIn/cOut) des path/line skinnés.
// ---------------------------------------------------------------------------
function _bonePerpDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.sqrt((px - x1) * (px - x1) + (py - y1) * (py - y1));
  const t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  const qx = x1 + t * dx, qy = y1 + t * dy;
  return Math.sqrt((px - qx) * (px - qx) + (py - qy) * (py - qy));
}

function _boneWeightsForPoint(point, bones) {
  const weights = [];
  for (const bone of bones) {
    const headX = bone.x, headY = bone.y;
    const tailX = bone.x + bone.length * Math.cos(bone.rotation * Math.PI / 180);
    const tailY = bone.y + bone.length * Math.sin(bone.rotation * Math.PI / 180);
    const dist = _bonePerpDist(point.x, point.y, headX, headY, tailX, tailY);
    if (dist > bone.influenceRadius) continue;
    const nd = dist / bone.influenceRadius;
    const weight = 1 - nd * nd;
    if (weight > 0) weights.push({ boneId: bone.id, weight });
  }
  if (!weights.length) return [];
  const total = weights.reduce((s, w) => s + w.weight, 0);
  if (total > 0) for (const w of weights) w.weight /= total;
  return weights;
}

function _boneApplyTransform(point, bones, weights) {
  if (!weights.length) return { x: point.x, y: point.y };
  let fx = 0, fy = 0;
  for (const w of weights) {
    const bone = bones.find((b) => b.id === w.boneId);
    if (!bone) continue;
    const restX = bone.restX != null ? bone.restX : bone.x;
    const restY = bone.restY != null ? bone.restY : bone.y;
    const restRot = bone.restRotation != null ? bone.restRotation : bone.rotation;
    const lx = point.x - restX, ly = point.y - restY;
    const rel = (bone.rotation - restRot) * Math.PI / 180;
    const c = Math.cos(rel), s = Math.sin(rel);
    fx += (bone.x + lx * c - ly * s) * w.weight;
    fy += (bone.y + lx * s + ly * c) * w.weight;
  }
  return { x: fx, y: fy };
}

function _bonePointWeightOverride(el, pointIndex) {
  if (!el.pointWeights) return null;
  const entries = el.pointWeights.filter((pw) => pw.pointIndex === pointIndex);
  if (!entries.length) return null;
  const total = entries.reduce((s, e) => s + e.weight, 0);
  if (total <= 0) return null;
  return entries.map((e) => ({ boneId: e.boneId, weight: e.weight / total }));
}

function _boneSmoothWeights(weightsPerPoint) {
  const n = weightsPerPoint.length;
  if (n < 3) return weightsPerPoint;
  const boneIds = [...new Set(weightsPerPoint.flat().map((w) => w.boneId))];
  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = weightsPerPoint[Math.max(0, i - 1)];
    const next = weightsPerPoint[Math.min(n - 1, i + 1)];
    const cur = weightsPerPoint[i];
    const entry = {};
    for (const bid of boneIds) {
      const g = (arr) => (arr.find((w) => w.boneId === bid) || { weight: 0 }).weight;
      let v = (i === 0 ? 0 : 0.25) * g(prev) + 0.5 * g(cur) + (i === n - 1 ? 0 : 0.25) * g(next);
      if (i === 0) v = 0.5 * g(cur) + 0.5 * g(next);
      if (i === n - 1) v = 0.5 * g(prev) + 0.5 * g(cur);
      entry[bid] = v;
    }
    const total = Object.values(entry).reduce((s, v) => s + v, 0);
    if (total <= 0) { out.push(cur); continue; }
    out.push(Object.entries(entry).map(([boneId, weight]) => ({ boneId, weight: weight / total })));
  }
  return out;
}

function _boneEnforceSymmetry(point) {
  if (!point.smooth || !point.cIn || !point.cOut) return;
  const li = Math.hypot(point.cIn.x, point.cIn.y);
  const lo = Math.hypot(point.cOut.x, point.cOut.y);
  const avg = (li + lo) / 2;
  if (avg === 0) { point.cIn = { x: 0, y: 0 }; point.cOut = { x: 0, y: 0 }; return; }
  const ux = point.cOut.x / lo, uy = point.cOut.y / lo;
  point.cOut = { x: ux * avg, y: uy * avg };
  point.cIn = { x: -ux * avg, y: -uy * avg };
}

// Déforme un élément path/line skinné (clone) : ancres + poignées cIn/cOut.
function _applySkinningRuntime(el, allBones) {
  if (el.kind !== 'shape' || (el.shapeType !== 'path' && el.shapeType !== 'line')) return el;
  const hasSkel = el.skeletonId && allBones.some((b) => b.skeletonId === el.skeletonId);
  const hasBoneId = el.boneId && allBones.some((b) => b.id === el.boneId);
  if (!hasSkel && !hasBoneId) return el;
  let bonesToUse = allBones;
  if (hasSkel) bonesToUse = allBones.filter((b) => b.skeletonId === el.skeletonId);
  else {
    const root = allBones.find((b) => b.id === el.boneId);
    if (root) bonesToUse = allBones.filter((b) => b.skeletonId === root.skeletonId);
  }
  if (!bonesToUse.length) return el;
  const d = JSON.parse(JSON.stringify(el));
  // Points du modèle relatifs à (el.x, el.y), bones en coordonnées scène
  // absolues : on déforme en absolu puis on relocalise.
  const ox = d.x || 0, oy = d.y || 0;
  const abs = d.points.map((p) => ({ ...p, x: p.x + ox, y: p.y + oy }));
  const allW = [];
  for (let i = 0; i < abs.length; i++) {
    allW.push(_bonePointWeightOverride(d, i) || _boneWeightsForPoint(abs[i], bonesToUse));
  }
  const sm = d.smoothWeights === false ? allW : _boneSmoothWeights(allW);
  for (let i = 0; i < abs.length; i++) {
    const p = abs[i];
    const w = sm[i];
    if (!w.length) continue;
    const def = _boneApplyTransform(p, bonesToUse, w);
    const np = { ...d.points[i], x: def.x - ox, y: def.y - oy };
    if (d.points[i].cOut) { const t = _boneApplyTransform({ x: p.x + d.points[i].cOut.x, y: p.y + d.points[i].cOut.y }, bonesToUse, w); np.cOut = { x: t.x - def.x, y: t.y - def.y }; }
    if (d.points[i].cIn) { const t = _boneApplyTransform({ x: p.x + d.points[i].cIn.x, y: p.y + d.points[i].cIn.y }, bonesToUse, w); np.cIn = { x: t.x - def.x, y: t.y - def.y }; }
    if (d.smoothHandles !== false && np.smooth) _boneEnforceSymmetry(np);
    d.points[i] = np;
  }
  return d;
}

// Motif de hachures (pinceau 'hatch') : canvas 8x8 de lignes diagonales,
// mis en cache par couleur. 100 % vectoriel (pattern canvas), aucun raster.
const hatchPatternCacheRt = new Map();
function hatchPatternCanvasRuntime(color) {
  const key = color || '#000';
  if (hatchPatternCacheRt.has(key)) return hatchPatternCacheRt.get(key);
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 8; c.height = 8;
  const g = c.getContext('2d');
  g.strokeStyle = key; g.lineWidth = 2; g.lineCap = 'butt';
  g.beginPath();
  g.moveTo(-2, 10); g.lineTo(10, -2);
  g.moveTo(-2, 2); g.lineTo(2, -2);
  g.moveTo(6, 10); g.lineTo(10, 6);
  g.stroke();
  hatchPatternCacheRt.set(key, c);
  return c; // l'appelant fait ctx.createPattern(canvas, 'repeat')
}

function traceSegment(ctx, a, b) {
  if (!a.cOut && !b.cIn) { ctx.lineTo(b.x, b.y); return; }
  const c1 = a.cOut ? { x: a.x + a.cOut.x, y: a.y + a.cOut.y } : { x: a.x, y: a.y };
  const c2 = b.cIn ? { x: b.x + b.cIn.x, y: b.y + b.cIn.y } : { x: b.x, y: b.y };
  ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
}

// Cache d'images par dataUrl : les bitmaps embarqués sont décodés une seule
// fois et réutilisés par toutes les instances qui partagent l'asset. L'image
// se remplit en arrière-plan ; tant qu'elle n'est pas décodée, drawImage est
// simplement ignoré (le rendu suivant de la boucle l'affichera).
const __imageCache = {};
function getImage(dataUrl) {
  let img = __imageCache[dataUrl];
  if (img) return img;
  img = new Image();
  img.src = dataUrl;
  __imageCache[dataUrl] = img;
  return img;
}

// Précharge tous les bitmaps d'un document dans le cache ci-dessus et résout
// quand chaque image est décodée — garantit que draw() rend les bitmaps dès
// le premier appel (utilisé par l'export PNG frame à frame, qui ne dispose
// pas d'une boucle de rattrapage). Toujours résolu (les erreurs de décodage
// ne bloquent pas l'export).
export function preloadImages(data) {
  const assets = Object.values((data && data.assets) || {});
  return Promise.all(assets.map((asset) => new Promise((resolve) => {
    const img = getImage(asset.dataUrl);
    if (img.complete) return resolve();
    img.addEventListener('load', () => resolve());
    img.addEventListener('error', () => resolve());
  })));
}

// Découpe le texte en lignes : d'abord sur les retours à la ligne explicites
// (\n saisis dans la boîte de texte), puis par mot dès qu'une ligne dépasse
// maxWidth (retour à la ligne automatique façon paragraphe). Un mot seul
// plus large que maxWidth n'est pas coupé au milieu (comme le wrap 'word' de
// Konva côté éditeur), il déborde simplement.
function wrapTextLines(ctx, text, maxWidth) {
  const paragraphs = (text || '').split('\n');
  const lines = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.split(' ');
    let current = '';
    for (const word of words) {
      const test = current ? current + ' ' + word : word;
      if (maxWidth && current && ctx.measureText(test).width > maxWidth) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
    }
    lines.push(current);
  }
  return lines;
}

// Pivot de transformation (registration point à la Animate CC) — copie
// autonome de la logique de src/core/pivot.js : ce fichier est inliné tel
// quel (?raw) dans les exports HTML et l'objet de jeu, aucun import
// possible. Le pivot est en coordonnées de boîte locale ((0,0) = coin
// haut-gauche de l'objet ; espace du symbole pour une instance).
function hasPivot(el) {
  return el.kind !== 'bone' && el.pivotX != null && el.pivotY != null;
}

// Décalage à appliquer au contenu (après translate/rotate/scale de
// l'élément) pour que le pivot tombe sur l'origine : la rotation se fait
// autour de lui. null = aucun pivot explicite (comportement historique).
function pivotDrawShift(ctx, el) {
  if (!hasPivot(el)) return null;
  if (el.kind === 'instance') return { x: -el.pivotX, y: -el.pivotY };
  if (el.shapeType === 'line' || el.shapeType === 'path') {
    const pts = el.points || [];
    let minX = 0, minY = 0;
    if (pts.length) {
      minX = Math.min(...pts.map((p) => p.x));
      minY = Math.min(...pts.map((p) => p.y));
    }
    return { x: -(minX + el.pivotX), y: -(minY + el.pivotY) };
  }
  let h = el.height || 0;
  if (el.shapeType === 'text') {
    // Le pivot d'un texte est relatif au haut de la boîte réellement rendue
    // (hauteur = lignes × interligne), comme l'éditeur Konva.
    const fontSize = el.fontSize || 24;
    ctx.font = fontSize + 'px ' + (el.fontFamily || 'Arial');
    const lineHeight = (el.lineHeight != null ? el.lineHeight : 1.2) * fontSize;
    h = wrapTextLines(ctx, el.text || '', el.width).length * lineHeight;
  }
  return { x: (el.width || 0) / 2 - el.pivotX, y: h / 2 - el.pivotY };
}

// Caméra de scène (outil caméra de l'éditeur, façon Animate CC) — copie
// autonome de src/core/camera.js : ce fichier est inliné tel quel (?raw)
// dans les exports, aucun import possible (même discipline que le pivot).
// doc.camera = { keyframes: [{ index, x, y, zoom, rotation }] } | null ;
// interpolation linéaire permanente entre clés consécutives, tenue après la
// dernière, identité avant la première ou sans caméra. Sémantique : le cadre
// caméra est mappé sur TOUT le canvas de sortie — screen = centre +
// R(-rotation).S(zoom).(p - cam).
function clampCameraState(s, docWidth, docHeight) {
  return {
    x: typeof s.x === 'number' ? s.x : docWidth / 2,
    y: typeof s.y === 'number' ? s.y : docHeight / 2,
    zoom: typeof s.zoom === 'number' ? Math.min(10, Math.max(0.1, s.zoom)) : 1,
    rotation: typeof s.rotation === 'number' ? s.rotation : 0,
  };
}

// État caméra interpolé à l'image donnée ; null = identité (rendu historique).
export function resolveCameraAtFrame(camData, frameIndex, docWidth, docHeight) {
  var kfs = (camData && camData.keyframes) || [];
  if (!kfs.length) return null;
  var active = null;
  for (var i = 0; i < kfs.length; i++) {
    if (kfs[i].index <= frameIndex) active = kfs[i];
    else break;
  }
  if (!active) return null;
  var next = null;
  for (var j = 0; j < kfs.length; j++) {
    if (kfs[j].index > active.index) { next = kfs[j]; break; }
  }
  var a = clampCameraState(active, docWidth, docHeight);
  if (!next) return a;
  var b = clampCameraState(next, docWidth, docHeight);
  var span = next.index - active.index;
  var t = Math.min(1, Math.max(0, (frameIndex - active.index) / span));
  // Easing porté par la clé active (copie autonome de core/camera.js).
  var et = applyEasing(t, active.easing);
  return {
    x: a.x + (b.x - a.x) * et,
    y: a.y + (b.y - a.y) * et,
    zoom: a.zoom + (b.zoom - a.zoom) * et,
    rotation: a.rotation + (b.rotation - a.rotation) * et,
  };
}

// Applique la caméra à un contexte canvas : à appeler dans un save()/restore()
// autour du dessin de la scène racine. null = no-op (identité).
// screen = centre + R(-rotation) . S(zoom) . (p - cam) — le cadre caméra
// (doc/zoom x doc/zoom) est étiré sur TOUT le canvas de sortie.
export function applyCameraToContext(ctx, cam, width, height) {
  if (!cam) return;
  ctx.translate(width / 2, height / 2);
  ctx.rotate(-(cam.rotation || 0) * Math.PI / 180);
  var s = cam.zoom || 1;
  ctx.scale(s, s);
  ctx.translate(-cam.x, -cam.y);
}

// Inverse de applyCameraToContext (pour le différentiel de parallaxe).
function invertCameraFromContext(ctx, cam, width, height) {
  if (!cam) return;
  ctx.translate(cam.x, cam.y);
  var s = cam.zoom || 1;
  ctx.scale(1 / s, 1 / s);
  ctx.rotate((cam.rotation || 0) * Math.PI / 180);
  ctx.translate(-width / 2, -height / 2);
}

// Copie autonome de parallaxCamera (core/camera.js) : caméra interpolée vers
// le centre du document selon le facteur f du calque (0 = figé, 1 = normal).
function parallaxCameraRuntime(cam, f, docWidth, docHeight) {
  if (!cam) return null;
  var ff = (typeof f === 'number') ? Math.min(1, Math.max(0, f)) : 1;
  if (ff >= 1) return cam;
  var cx = docWidth / 2, cy = docHeight / 2;
  return {
    x: cx + (cam.x - cx) * ff,
    y: cy + (cam.y - cy) * ff,
    zoom: 1 + ((cam.zoom || 1) - 1) * ff,
    rotation: (cam.rotation || 0) * ff,
  };
}

function drawShape(ctx, el, data) {
  ctx.save();
  ctx.translate(el.x, el.y);
  ctx.rotate((el.rotation || 0) * Math.PI / 180);
  ctx.scale(el.scaleX || 1, el.scaleY || 1);
  const piv = pivotDrawShift(ctx, el);
  if (piv) ctx.translate(piv.x, piv.y);
  ctx.globalAlpha *= (el.opacity == null ? 1 : el.opacity);
  // Dégradé de remplissage (prime sur fill) — copie autonome de core/gradient.js
  const gradBox = gradientLocalBoxRuntime(el);
  ctx.fillStyle = el.fillGradient ? makeCanvasGradient(ctx, el.fillGradient, gradBox) : (el.fill || '#000');
  ctx.strokeStyle = el.stroke || '#000';
  ctx.lineWidth = el.strokeWidth || 0;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (el.shapeType === 'rect') {
    ctx.beginPath();
    ctx.rect(-el.width / 2, -el.height / 2, el.width, el.height);
    if (el.fill || el.fillGradient) ctx.fill();
    if (el.strokeWidth) ctx.stroke();
  } else if (el.shapeType === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.max(0, el.width / 2), Math.max(0, el.height / 2), 0, 0, Math.PI * 2);
    if (el.fill || el.fillGradient) ctx.fill();
    if (el.strokeWidth) ctx.stroke();
  } else if (el.shapeType === 'line' || el.shapeType === 'path') {
    const pts = el.points || [];
    if (pts.length) {
      // Trait de pinceau : sous-polygones (double/bristles/symétrie) + effets vectoriels
      const fx = el.brushFx || null;
      const polys = (el.brushPoly && el.brushPolys && el.brushPolys.length) ? el.brushPolys : [pts];
      // Un poly peut être un tableau de points (ancien format) ou un objet
      // { points, fill?, alpha? } (aquarelle, tampons, dégradé le long du trait)
      const polyList = polys.map(pl => Array.isArray(pl) ? { points: pl, fill: null, alpha: null } : pl);
      const hasPerPolyColor = polyList.some(pl => pl.fill || pl.alpha != null);
      const pathAll = () => {
        ctx.beginPath();
        for (const pl of polyList) tracePath(ctx, pl.points, !!el.closed);
      };
      const pathEach = () => {
        // dessine chaque sous-polygone avec sa propre couleur/alpha
        for (const pl of polyList) {
          if (!pl.points || !pl.points.length) continue;
          ctx.beginPath();
          tracePath(ctx, pl.points, !!el.closed);
          ctx.save();
          if (pl.alpha != null) ctx.globalAlpha *= pl.alpha;
          if (pl.fill) ctx.fillStyle = pl.fill;
          ctx.fill();
          ctx.restore();
        }
      };
      ctx.save();
      if (fx && fx.alpha != null) ctx.globalAlpha *= fx.alpha;
      if (fx && fx.glow) { ctx.shadowColor = el.fill || '#000'; ctx.shadowBlur = fx.glowBlur || 12; }
      let filled = false;
      // Texture bitmap sur un trait de pinceau : mosaïque de l'asset image
      if (el.brushPoly && el.brushTexture && el.brushTexture.assetId) {
        const tAsset = data.assets ? data.assets[el.brushTexture.assetId] : null;
        const tImg = tAsset ? getImage(tAsset.dataUrl) : null;
        if (tImg && tImg.complete && tImg.naturalWidth > 0 && el.closed) {
          pathAll();
          ctx.fillStyle = ctx.createPattern(tImg, 'repeat') || (el.fill || '#000');
          ctx.fill();
          filled = true;
        }
      }
      // Motif hachures : remplissage en pattern de lignes diagonales (vectoriel)
      if (!filled && fx && fx.hatch && el.closed) {
        const hatchCv = hatchPatternCanvasRuntime(el.fill);
        const pat = hatchCv ? ctx.createPattern(hatchCv, 'repeat') : null;
        if (pat) {
          pathAll();
          ctx.fillStyle = pat;
          ctx.fill();
          filled = true;
        }
      }
      if (!filled) {
        if (hasPerPolyColor && el.closed) pathEach();
        else {
          pathAll();
          if (el.closed && (el.fill || el.fillGradient)) ctx.fill();
        }
      }
      if (el.strokeWidth) { pathAll(); ctx.stroke(); }
      ctx.restore();
      // Éclaboussures du pinceau : disques autour du tracé
      if (el.brushSpatter && el.brushSpatter.length) {
        ctx.fillStyle = el.fill || '#000';
        for (const d of el.brushSpatter) {
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (el.shapeType === 'text') {
    const fontSize = el.fontSize || 24;
    ctx.font = fontSize + 'px ' + (el.fontFamily || 'Arial');
    const align = el.align || 'center';
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    const lineHeight = (el.lineHeight != null ? el.lineHeight : 1.2) * fontSize;
    const lines = wrapTextLines(ctx, el.text || '', el.width);
    const startY = -((lines.length - 1) * lineHeight) / 2;
    const xPos = align === 'left' ? -el.width / 2 : align === 'right' ? el.width / 2 : 0;
    lines.forEach((line, i) => ctx.fillText(line, xPos, startY + i * lineHeight));
  } else if (el.kind === 'bitmap') {
    const asset = data.assets ? data.assets[el.assetId] : null;
    const img = asset ? getImage(asset.dataUrl) : null;
    if (img && img.complete && img.naturalWidth > 0) {
      if (hasValidWarp(el)) {
        // Le rendu par maillage travaille en (0,0)-(w,h) : on recentre pour
        // rester cohérent avec le dessin historique (-w/2, -h/2).
        ctx.save();
        ctx.translate(-el.width / 2, -el.height / 2);
        drawWarpImage(ctx, img, el);
        ctx.restore();
      } else {
        ctx.drawImage(img, -el.width / 2, -el.height / 2, el.width, el.height);
      }
    }
  }
  ctx.restore();
}

// Un MovieClip a sa propre timeline indépendante : play/stop/gotoAndPlay et
// currentFrame se comportent comme dans Adobe Animate. Les symboles de type
// 'graphic' imbriqués, eux, restent synchronisés sur l'image du parent (pas
// d'état propre) — exactement comme dans l'éditeur.
export class MovieClip {
  constructor(data, props = {}) {
    this.data = data; // { frameRate, frameCount, layers, frameLabels, symbols, width, height }
    this._lastAudioFrame = -1; // piste audio : dernière frame sonorisée
    this.x = props.x || 0;
    this.y = props.y || 0;
    this.rotation = props.rotation || 0;
    this.scaleX = props.scaleX != null ? props.scaleX : 1;
    this.scaleY = props.scaleY != null ? props.scaleY : 1;
    this.opacity = props.opacity != null ? props.opacity : 1;
    this.visible = true;
    this.loop = props.loop != null ? props.loop : true;
    this.isPlaying = true;

    this._frame = 0;
    this._acc = 0;
    this._listeners = {};
    this._children = new Map(); // id d'instance -> MovieClip enfant (symboles movieclip imbriqués)
    // Appelé (au plus une fois par image, hors ré-affichages sur place) quand
    // this._frame change — sert à déclencher les scripts d'image (frame
    // actions) posés sur ce clip. Propagé aux enfants movieclip imbriqués :
    // chaque clip a sa propre timeline indépendante avec ses propres scripts
    // (comportement identique à Adobe Animate CC).
    this._onFrameScript = props.onFrameScript || null;
    this._lastScriptFrame = -1;
    // Callbacks onEnterFrame scopés à CE clip (posés par son script de
    // symbole — « classe AS3 » — ou par un script d'image du clip).
    this._enterFrameCbs = [];
    // Exécuteur externe des scripts d'image des clips ENFANTS (mode compilé
    // — exportCompiled.js) : function(symbolData, layerId, frame, clipScene).
    // S'il est absent, les scripts sont exécutés dynamiquement (comportement
    // historique des exports classiques et de l'éditeur).
    this._clipScriptExecutor = props.clipScriptExecutor || null;

    // Script de symbole (classe AS3-like) : exécuté UNE fois à la création de
    // l'instance — le constructeur du MovieClip — AVANT les scripts d'image
    // de la première image, avec un Scene scopé à ce clip. Absent/vide des
    // données = aucun effet (documents existants inchangés).
    if (this.data.script && this.data.script.trim()) {
      try {
        const clipScene = this._buildClipScene(this);
        /* TJS_NOEVAL_START (repli retiré par l'export compilé — exportCompiled.js) */
        var fn = new Function('Scene', 'Game', 'console', 'named', 'createjs', '"use strict";\n' + this.data.script);
        fn(clipScene, clipScene, console, {}, (typeof createjs !== 'undefined' ? createjs : undefined));
        /* TJS_NOEVAL_END */
      } catch (err) { console.error(err); }
    }
  }

  get currentFrame() { return this._frame; }
  get frameCount() { return this.data.frameCount; }

  play() { this.isPlaying = true; }
  stop() { this.isPlaying = false; }

  gotoAndPlay(frameOrLabel) { this._goto(frameOrLabel); this.isPlaying = true; }
  gotoAndStop(frameOrLabel) { this._goto(frameOrLabel); this.isPlaying = false; }

  _goto(frameOrLabel) {
    if (typeof frameOrLabel === 'string') {
      const idx = this.data.frameLabels ? this.data.frameLabels[frameOrLabel] : undefined;
      if (idx == null) {
        console.warn('[MovieClip] label introuvable : "' + frameOrLabel + '"');
        return;
      }
      this._frame = idx;
    } else {
      this._frame = Math.max(0, Math.min(this.data.frameCount - 1, frameOrLabel | 0));
    }
    this._acc = 0;
  }

  addEventListener(type, fn) {
    (this._listeners[type] = this._listeners[type] || []).push(fn);
  }

  removeEventListener(type, fn) {
    if (this._listeners[type]) this._listeners[type] = this._listeners[type].filter((f) => f !== fn);
  }

  _emit(type) {
    for (const fn of this._listeners[type] || []) fn({ type, target: this });
  }

  // dt en millisecondes, comme performance.now()/requestAnimationFrame.
  update(dt) {
    if (this.isPlaying) {
      const frameDuration = 1000 / (this.data.frameRate || 24);
      this._acc += dt;
      while (this._acc >= frameDuration) {
        this._acc -= frameDuration;
        const next = this._frame + 1;
        if (next >= this.data.frameCount) {
          if (this.loop) {
            this._frame = 0;
            this._emit('loop');
          } else {
            this._frame = this.data.frameCount - 1;
            this.isPlaying = false;
            this._emit('complete');
            break;
          }
        } else {
          this._frame = next;
        }
      }
    }
    this._syncChildren(this.data.layers, this._frame, dt, true);
    // Déclenché une seule fois par arrivée sur une image (pas à chaque appel
    // d'update() tant qu'on y reste, ex. après un stop()) — que l'image ait
    // été atteinte en avançant normalement ou via un saut direct (gotoAndX).
    if (this._onFrameScript && this._frame !== this._lastScriptFrame) {
      this._lastScriptFrame = this._frame;
      this._onFrameScript(this._frame);
    }
    // Piste audio (copie autonome de core/audio.js) : joue les sons posés sur
    // l'image atteinte, une seule fois par image.
    if (this._frame !== this._lastAudioFrame) {
      this._lastAudioFrame = this._frame;
      tjsPlayFrameSounds(this.data, this._frame);
    }
    // Boucle de jeu du clip (onEnterFrame posé par son script de symbole).
    // Un clip arrêté ne tick pas (sémantique Animate : pas d'enterFrame
    // sur un MovieClip en pause).
    if (this.isPlaying) {
      for (const cb of this._enterFrameCbs) {
        try { cb(this._frame); } catch (err) { console.error(err); }
      }
    }
  }

  draw(ctx) {
    if (!this.visible) return;
    // Garantit que les enfants movieclip existent même si draw() est appelé
    // avant le premier update() (par ex. un premier rendu avant la boucle).
    this._syncChildren(this.data.layers, this._frame, 0, false);
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate((this.rotation || 0) * Math.PI / 180);
    ctx.scale(this.scaleX, this.scaleY);
    ctx.globalAlpha *= this.opacity;
    this._renderLayers(ctx, this.data.layers, this._frame);
    ctx.restore();
  }

  // Parcourt les instances de type 'movieclip' présentes à l'image donnée,
  // crée/retire les enfants correspondants et les fait avancer. Les enfants
  // sont indexés par id d'INSTANCE (unique par placement sur la scène), donc
  // deux instances du même symbole ont bien un état de lecture indépendant.
  // Chaque enfant reçoit un onFrameScript qui exécute ses propres scripts
  // d'image avec un Scene scopé (stop/play/etc. déléguent au clip enfant).
  _syncChildren(layers, frameIndex, dt, doUpdate) {
    const seen = new Set();
    for (const layer of layers) {
      if (!layer.visible) continue;
      for (const el of resolveLayerAtFrame(layer, frameIndex)) {
        if (el.kind !== 'instance') continue;
        const symbol = this.data.symbols[el.symbolId];
        if (!symbol || symbol.type !== 'movieclip') continue;
        seen.add(el.id);
        let child = this._children.get(el.id);
        if (!child) {
          const parent = this;
          child = new MovieClip(
            { ...symbol, frameRate: this.data.frameRate, symbols: this.data.symbols, assets: this.data.assets },
            {
              onFrameScript: function (frame) { parent._runChildFrameScript(child, frame); },
              clipScriptExecutor: this._clipScriptExecutor,
            }
          );
          this._children.set(el.id, child);
        }
        if (doUpdate) child.update(dt);
      }
    }
    for (const id of this._children.keys()) if (!seen.has(id)) this._children.delete(id);
  }

  // Exécute les scripts d'image d'un clip enfant avec un Scene scopé :
  // Scene.stop() arrête CE clip, pas le parent.
  _runChildFrameScript(childClip, frame) {
    for (const layer of childClip.data.layers) {
      const kf = getKeyframeAt(layer, frame);
      if (!kf || !kf.script || !kf.script.trim()) continue;
      try {
        const clipScene = this._buildClipScene(childClip);
        if (this._clipScriptExecutor) {
          this._clipScriptExecutor(childClip.data, layer.id, frame, clipScene);
        } else {
          /* TJS_NOEVAL_START (repli retiré par l'export compilé — exportCompiled.js) */
          var fn = new Function('Scene', 'Game', 'console', 'named', 'createjs', '"use strict";\n' + kf.script);
          fn(clipScene, clipScene, console, {}, (typeof createjs !== 'undefined' ? createjs : undefined));
          /* TJS_NOEVAL_END */
        }
      } catch (err) { console.error(err); }
    }
  }

  // Crée un objet Scene qui délègue au clip enfant (comportement Animate CC).
  _buildClipScene(childClip) {
    const clip = childClip;
    return {
      get width() { return clip.data.width || 0; },
      get height() { return clip.data.height || 0; },
      get frameRate() { return clip.data.frameRate || 24; },
      get frameCount() { return clip.data.frameCount || 1; },
      get currentFrame() { return clip.currentFrame; },
      get playing() { return clip.isPlaying; },
      play: function () { clip.play(); },
      stop: function () { clip.stop(); },
      gotoAndPlay: function (f) { clip.gotoAndPlay(f); },
      gotoAndStop: function (f) { clip.gotoAndStop(f); },
      // Boucle de jeu scopée à CE clip (callbacks par instance).
      onEnterFrame: function (cb) { if (typeof cb === 'function') clip._enterFrameCbs.push(cb); },
      random: function (n) { return Math.floor(Math.random() * (n || 1)); },
      log: function () { console.log.apply(console, arguments); },
      // Joue un son (asset audio du clip par id/nom, ou URL/dataUrl directe).
      playSound: function (idOrUrl) {
        if (!idOrUrl) return;
        var src = String(idOrUrl);
        if (!/^(data|https?|blob):/i.test(src)) {
          var assets = clip.data.assets || {};
          var asset = null;
          for (var k in assets) { if (assets[k].id === src || (assets[k].kind === 'audio' && assets[k].name === src)) { asset = assets[k]; break; } }
          src = asset ? asset.dataUrl : null;
        }
        if (src && typeof Audio !== 'undefined') { try { new Audio(src).play(); } catch (e) {} }
      },
    };
  }

  _renderLayers(ctx, layers, frameIndex) {
    // --- motion guide : les calques guide ne sont PAS rendus (trajectoire
    // seule) ; les calques guidés avec un tween en cours voient leur position
    // posée sur la courbe du guide (copie autonome de playback/resolve.js).
    const guideOwner = computeGuideOwner(layers);
    const guideCurves = new Map(); // guideIndex -> samplePath (coordonnées absolues)
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      if (!layer.guide || !layer.visible) continue;
      const els = resolveLayerAtFrame(layer, frameIndex);
      const pe = els.find((e) => (e.shapeType === 'path' || e.shapeType === 'line') && e.points && e.points.length >= 2);
      if (pe) {
        const abs = pe.points.map((p) => ({ ...p, x: p.x + pe.x, y: p.y + pe.y }));
        guideCurves.set(i, samplePath(abs, !!pe.closed));
      }
    }
    const elsByLayer = layers.map((layer, i) => {
      if (!layer.visible || layer.guide) return null;
      let els = resolveLayerAtFrame(layer, frameIndex);
      const gi = guideOwner[i];
      if (gi != null && gi >= 0 && guideCurves.has(gi)) {
        let t = null;
        const kf = tweenKfAt(layer, frameIndex);
        if (kf) {
          const next = getNextKeyframe(layer, kf);
          if (next && next.index !== kf.index) {
            const span = next.index - kf.index;
            const raw = Math.min(1, Math.max(0, (frameIndex - kf.index) / span));
            t = applyEasing(raw, kf.tween.easing);
          }
        } else {
          // après le dernier tween guidé -> t=1 (objet reste à la fin du
          // guide), avant le premier -> t=0 (copie autonome de resolve.js)
          let lastBefore = null, firstAfter = null;
          for (const k of layer.keyframes || []) {
            if (!k.tween) continue;
            if (k.index <= frameIndex) lastBefore = k;
            else if (!firstAfter) firstAfter = k;
          }
          if (lastBefore) t = 1;
          else if (firstAfter) t = 0;
        }
        if (t != null) {
          const curve = guideCurves.get(gi);
          const pt = curve.pointAt(t);
          const baseKf = kf || getActiveKeyframe(layer, frameIndex);
          const baseEl = baseKf && baseKf.elements[0];
          const base = baseEl ? { x: baseEl.x, y: baseEl.y } : { x: 0, y: 0 };
          const orient = !!layer.guideOrient;
          const baseRot = baseEl ? (baseEl.rotation || 0) : 0;
          const ang = orient ? curve.angleAt(t) : 0;
          els = els.map((el) => ({
            ...el,
            x: pt.x + (el.x - base.x),
            y: pt.y + (el.y - base.y),
            ...(orient ? { rotation: (el.rotation || 0) - baseRot + ang } : null),
          }));
        }
      }
      return els;
    });
    const renderEls = (c, els) => {
      // Skinning : collecter les bones de la frame et déformer les path/line skinnés
      const allBones = els.filter((e) => e.kind === 'bone');
      for (const el of els) {
        if (el.kind === 'bone') continue; // les os eux-mêmes ne sont pas dessinés en lecture
        const toDraw = allBones.length ? _applySkinningRuntime(el, allBones) : el;
        if (toDraw.kind === 'instance') this._renderInstance(c, toDraw, frameIndex);
        else drawShape(c, toDraw, this.data);
      }
    };

    // Masque de calque v2 (imbrication) : chaque calque masqué porte la chaîne
    // de ses masques (externe -> interne, copie autonome de computeMaskChain).
    // Les calques masqués d'une même chaîne sont dessinés dans un canvas
    // offscreen, puis chaque masque de la chaîne est appliqué en
    // 'destination-in' (silhouette seule, strokeWidth 0), et le bloc aplati
    // sur le ctx principal.
    const chains = (function computeMaskChain(ls) {
      const ch = ls.map(() => []);
      let stack = [];
      for (let i = ls.length - 1; i >= 0; i--) {
        const l = ls[i];
        if (l.mask) {
          if (l.masked) ch[i] = stack.slice();
          stack.push(i);
        } else if (l.masked) ch[i] = stack.slice();
        else stack = [];
      }
      return ch;
    })(layers);
    const hasMask = layers.some((l) => l.mask || l.masked);
    // Parallaxe par calque : le ctx subit déjà la caméra globale ; pour un
    // calque de facteur f < 1 on applique le différentiel (caméra globale)^-1
    // puis la caméra parallaxe de ce calque.
    const camNow = resolveCameraAtFrame(this.data.camera, frameIndex, this.data.width || 550, this.data.height || 400);
    const W0 = this.data.width || 550, H0 = this.data.height || 400;
    const renderLayerParallax = (i, drawFn) => {
      const f = layers[i].parallax;
      if (!camNow || f == null || f >= 1 || !elsByLayer[i]) { drawFn(); return; }
      const camF = parallaxCameraRuntime(camNow, f, W0, H0);
      ctx.save();
      invertCameraFromContext(ctx, camNow, W0, H0);
      applyCameraToContext(ctx, camF, W0, H0);
      drawFn();
      ctx.restore();
    };
    if (!hasMask) {
      for (let i = 0; i < layers.length; i++) {
        if (elsByLayer[i]) renderLayerParallax(i, () => renderEls(ctx, elsByLayer[i]));
      }
      return;
    }
    const offscreen = (w, h) => {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
      return { canvas: c, ctx: c.getContext('2d') };
    };
    const groups = new Map(); // clé chaîne -> { canvas, ctx, chain }
    const W = this.data.width || 550, H = this.data.height || 400;
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      if (!layer.visible || !elsByLayer[i]) continue;
      const chain = chains[i];
      if (chain.length > 0) {
        // un calque mask+masked ne se peint pas comme contenu : silhouette seule
        if (layer.mask) continue;
        const key = JSON.stringify(chain);
        let g = groups.get(key);
        if (!g) { g = { ...offscreen(W, H), chain }; groups.set(key, g); }
        const f = layer.parallax;
        if (camNow && f != null && f < 1) {
          const camF = parallaxCameraRuntime(camNow, f, W, H);
          g.ctx.save();
          invertCameraFromContext(g.ctx, camNow, W, H);
          applyCameraToContext(g.ctx, camF, W, H);
          renderEls(g.ctx, elsByLayer[i]);
          g.ctx.restore();
        } else {
          renderEls(g.ctx, elsByLayer[i]);
        }
      } else if (layer.mask) {
        // masque non masqué : rien à peindre directement (sa silhouette est
        // appliquée par les groupes qui le référencent)
      } else {
        renderEls(ctx, elsByLayer[i]);
      }
    }
    // aplatir les blocs masqués (dans l'ordre des calques, du fond vers le haut)
    const order = [];
    for (let i = 0; i < layers.length; i++) {
      const chain = chains[i];
      if (chain.length) {
        const key = JSON.stringify(chain);
        if (!order.includes(key)) order.push(key);
      }
    }
    for (const key of order) {
      const g = groups.get(key);
      // parallaxe du 1er calque du groupe pour l'aplatissement sur le ctx principal
      const firstIdx = layers.findIndex((l, i) => chains[i].length && JSON.stringify(chains[i]) === key);
      const pf = firstIdx >= 0 ? layers[firstIdx].parallax : null;
      const camF0 = (camNow && pf != null && pf < 1) ? parallaxCameraRuntime(camNow, pf, W, H) : null;
      if (camF0) { ctx.save(); invertCameraFromContext(ctx, camNow, W, H); applyCameraToContext(ctx, camF0, W, H); }
      for (const m of g.chain) {
        const maskEls = (elsByLayer[m] || []).map((e) => ({ ...e, strokeWidth: 0, stroke: undefined }));
        if (!maskEls.length) continue;
        g.ctx.save();
        g.ctx.globalCompositeOperation = 'destination-in';
        renderEls(g.ctx, maskEls);
        g.ctx.restore();
      }
      ctx.drawImage(g.canvas, 0, 0);
      if (camF0) ctx.restore();
    }
  }

  _renderInstance(ctx, el, parentFrame) {
    const symbol = this.data.symbols[el.symbolId];
    if (!symbol) return;
    ctx.save();
    ctx.translate(el.x, el.y);
    ctx.rotate((el.rotation || 0) * Math.PI / 180);
    ctx.scale(el.scaleX || 1, el.scaleY || 1);
    // Pivot explicite de l'instance (coordonnées du symbole) : le contenu
    // est décalé pour que le pivot tombe sur l'origine (parité éditeur).
    if (hasPivot(el)) ctx.translate(-el.pivotX, -el.pivotY);
    ctx.globalAlpha *= (el.opacity == null ? 1 : el.opacity);
    if (symbol.type === 'graphic') {
      const childFrame = parentFrame % Math.max(1, symbol.frameCount);
      this._renderLayers(ctx, symbol.layers, childFrame);
    } else {
      const child = this._children.get(el.id);
      if (child) {
        // La transformation propre de l'instance est déjà appliquée
        // ci-dessus ; l'enfant se dessine donc à l'origine locale.
        const savedX = child.x, savedY = child.y;
        child.x = 0; child.y = 0;
        child.draw(ctx);
        child.x = savedX; child.y = savedY;
      }
    }
    ctx.restore();
  }
}

export function createMovieClip(data, props) {
  return new MovieClip(data, props);
}
