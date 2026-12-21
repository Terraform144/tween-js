// Tween + bones combinés : un bone tweené (rotation 0 -> 90 sur f0..f10) déforme
// un path skinné ; à f5 la pose résolue du bone est ~45° et la forme déformée suit.
import { createDocument, createShape, createPathPoint, createBone, insertKeyframe, nextSkeletonId, calculateBoneWeightsForPoint, applyBoneTransformToPoint } from '/run/media/zulup/TOSHIBA EXT1/_SRC/__Debrouillard/Animate_JS_PRJ/src/core/model.js';
import { resolveLayersAtFrame } from '/run/media/zulup/TOSHIBA EXT1/_SRC/__Debrouillard/Animate_JS_PRJ/src/playback/resolve.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  OK  ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const doc = createDocument({ name: 'TweenBones' });
const skel = nextSkeletonId();
const layer = doc.layers[0];

// Bone à f0 : rotation 0
const b0 = createBone({ x: 0, y: 0, length: 200, rotation: 0, skeletonId: skel });
b0.influenceRadius = 200;
layer.keyframes[0].elements.push(b0);

// Path skinné (avec poignées)
const el = createShape('path', {
  x: 100, y: 0, skeletonId: skel,
  points: [
    createPathPoint(-50, 10, { cOut: { x: 20, y: 10 } }),
    createPathPoint(0, 10, { cIn: { x: -20, y: -10 }, cOut: { x: 20, y: 10 } }),
    createPathPoint(50, 10, { cIn: { x: -20, y: -10 } }),
  ],
  closed: false,
});
layer.keyframes[0].elements.push(el);

// f10 : bone tourné à 90°, tween activé
const kf10 = insertKeyframe(layer, 10);
const b10 = kf10.elements.find(e => e.kind === 'bone');
b10.rotation = 90;
layer.keyframes[0].tween = { easing: 'linear' };

// Résoudre à f5 : le bone doit être à ~45°
const resolved = resolveLayersAtFrame(doc.layers, 5);
const boneF5 = resolved.find(e => e.kind === 'bone');
ok(Math.abs(boneF5.rotation - 45) < 0.5, 'bone tweené à f5 = 45°, got ' + boneF5.rotation.toFixed(2));

// Déformer le path résolu avec le bone résolu (même pipeline que renderInto)
const pathF5 = resolved.find(e => e.shapeType === 'path');
const bones = [boneF5];
const d = JSON.parse(JSON.stringify(pathF5));
for (let i = 0; i < d.points.length; i++) {
  const p = d.points[i];
  const w = calculateBoneWeightsForPoint(p, bones);
  if (w.length) {
    const def = applyBoneTransformToPoint(p, bones, w);
    const np = { ...p, x: def.x, y: def.y };
    if (p.cOut) { const t = applyBoneTransformToPoint({ x: p.x + p.cOut.x, y: p.y + p.cOut.y }, bones, w); np.cOut = { x: t.x - def.x, y: t.y - def.y }; }
    d.points[i] = np;
  }
}
// point milieu (0,10) à 45° autour de (0,0) : (x cos45 - y sin45, x sin45 + y cos45) = (-7.07, 7.07)
ok(Math.abs(d.points[1].x - (-7.07)) < 0.1 && Math.abs(d.points[1].y - 7.07) < 0.1,
  'ancre à f5 déformée par bone tweené 45°: (' + d.points[1].x.toFixed(2) + ',' + d.points[1].y.toFixed(2) + ') attendu (-7.07,7.07)');
// la poignée a suivi la rotation 45° : cOut (20,10) -> (20cos45-10sin45, 20sin45+10cos45) = (7.07, 21.21)
ok(Math.abs(d.points[1].cOut.x - 7.07) < 0.1 && Math.abs(d.points[1].cOut.y - 21.21) < 0.1,
  'poignée cOut à f5: (' + d.points[1].cOut.x.toFixed(2) + ',' + d.points[1].cOut.y.toFixed(2) + ') attendu (7.07,21.21)');

// f0 : pas de déformation (rotation 0 = identité)
const r0 = resolveLayersAtFrame(doc.layers, 0);
const b0r = r0.find(e => e.kind === 'bone');
ok(Math.abs(b0r.rotation) < 0.01, 'f0 bone rotation 0');

console.log('\n' + pass + ' OK, ' + fail + ' FAIL');
process.exit(fail > 0 ? 1 : 0);
