import { createDocument, createShape, createPathPoint, createBone, solveIK, calculateBoneWeightsForPoint, applyBoneTransformToPoint, nextSkeletonId } from '/run/media/zulup/TOSHIBA EXT1/_SRC/__Debrouillard/Animate_JS_PRJ/src/core/model.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  OK  ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const doc = createDocument({ name: 'IKTest' });
const skel = nextSkeletonId();
// Un seul bone, rayon large pour garder le point dans l'influence
const b1 = createBone({ x: 0, y: 0, length: 200, rotation: 0, skeletonId: skel });
b1.influenceRadius = 200;
const kf = doc.layers[0].keyframes[0];
kf.elements.push(b1);

const el = createShape('path', {
  x: 100, y: 0, skeletonId: skel,
  points: [
    createPathPoint(-50, 20, { cOut: { x: 20, y: 15 } }),
    createPathPoint(0, 20, { cIn: { x: -20, y: -15 }, cOut: { x: 20, y: 15 } }),
  ],
  closed: false,
});

function deform(el, bones) {
  const d = JSON.parse(JSON.stringify(el));
  for (let i = 0; i < d.points.length; i++) {
    const p = d.points[i];
    const w = calculateBoneWeightsForPoint(p, bones);
    if (w.length > 0) {
      const def = applyBoneTransformToPoint(p, bones, w);
      const np = { ...p, x: def.x, y: def.y };
      if (p.cOut) { const t = applyBoneTransformToPoint({ x: p.x + p.cOut.x, y: p.y + p.cOut.y }, bones, w); np.cOut = { x: t.x - def.x, y: t.y - def.y }; }
      if (p.cIn) { const t = applyBoneTransformToPoint({ x: p.x + p.cIn.x, y: p.y + p.cIn.y }, bones, w); np.cIn = { x: t.x - def.x, y: t.y - def.y }; }
      d.points[i] = np;
    }
  }
  return d;
}

const dBefore = deform(el, [b1]);
// IK : tourner le bone vers (100, 150) -> rotation ~56.3°
solveIK(kf, b1.id, 100, 150);
const rot = kf.elements[0].rotation;
const dAfter = deform(el, kf.elements.filter(e => e.kind === 'bone'));

ok(Math.abs(rot - 56.31) < 1, 'IK a tourné le bone à ~56.3°, got ' + rot.toFixed(2));
ok(Math.abs(dAfter.points[1].x - dBefore.points[1].x) > 1 || Math.abs(dAfter.points[1].y - dBefore.points[1].y) > 1, 'ancre suivie par IK');
const cChanged = Math.abs(dAfter.points[1].cOut.x - dBefore.points[1].cOut.x) > 0.5 || Math.abs(dAfter.points[1].cOut.y - dBefore.points[1].cOut.y) > 0.5;
ok(cChanged, 'poignée cOut suivie par IK: (' + dBefore.points[1].cOut.x.toFixed(1) + ',' + dBefore.points[1].cOut.y.toFixed(1) + ') -> (' + dAfter.points[1].cOut.x.toFixed(1) + ',' + dAfter.points[1].cOut.y.toFixed(1) + ')');

console.log('\n' + pass + ' OK, ' + fail + ' FAIL');
process.exit(fail > 0 ? 1 : 0);
