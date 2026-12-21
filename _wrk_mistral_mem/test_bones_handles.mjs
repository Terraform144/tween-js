// Test unitaire : déformation des poignées cIn/cOut par les bones
import { createDocument, createShape, createPathPoint, createBone, calculateBoneWeightsForPoint, applyBoneTransformToPoint, nextSkeletonId } from '/run/media/zulup/TOSHIBA EXT1/_SRC/__Debrouillard/Animate_JS_PRJ/src/core/model.js';

let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('  OK  ' + msg); } else { fail++; console.log('  FAIL ' + msg); } }

// --- Simule la logique de déformation de Stage.js renderInto ---
function deformPath(el, bones) {
  const deformed = JSON.parse(JSON.stringify(el));
  for (let i = 0; i < deformed.points.length; i++) {
    const point = deformed.points[i];
    const weights = calculateBoneWeightsForPoint(point, bones);
    if (weights.length > 0) {
      const d = applyBoneTransformToPoint(point, bones, weights);
      const np = { ...point, x: d.x, y: d.y };
      if (point.cOut) {
        const tip = { x: point.x + point.cOut.x, y: point.y + point.cOut.y };
        const dt = applyBoneTransformToPoint(tip, bones, weights);
        np.cOut = { x: dt.x - d.x, y: dt.y - d.y };
      }
      if (point.cIn) {
        const tip = { x: point.x + point.cIn.x, y: point.y + point.cIn.y };
        const dt = applyBoneTransformToPoint(tip, bones, weights);
        np.cIn = { x: dt.x - d.x, y: dt.y - d.y };
      }
      deformed.points[i] = np;
    }
  }
  return deformed;
}

// Scène : un bone horizontal de (0,0) à (100,0), rotation 0
const skel = nextSkeletonId();
const bone = createBone({ x: 0, y: 0, length: 100, rotation: 0, skeletonId: skel });
bone.influenceRadius = 60;

// Path : 3 points avec poignées, proche du bone
const el = createShape('path', {
  x: 50, y: 0,
  points: [
    createPathPoint(-40, 0, { cOut: { x: 20, y: 10 } }),
    createPathPoint(0, 0, { cIn: { x: -20, y: -10 }, cOut: { x: 20, y: 10 } }),
    createPathPoint(40, 0, { cIn: { x: -20, y: -10 } }),
  ],
  closed: false,
});

// 1. Sans déformation (bone à rotation 0, mais le point subit une translation nulle)
const d0 = deformPath(el, [bone]);
ok(d0.points[1].cIn && d0.points[1].cOut, 'poignées présentes après déformation');
ok(Math.abs(d0.points[1].cOut.x - 20) < 1e-6 && Math.abs(d0.points[1].cOut.y - 10) < 1e-6, 'poignée cOut inchangée quand bone rotation=0 (identité)');

// 2. Bone tourné à 90° -> les poignées doivent tourner aussi
const bone90 = { ...bone, rotation: 90 };
const d90 = deformPath(el, [bone90]);
// Le point (0,0) déformé par rotation 90° autour de (0,0) reste (0,0)
// Le bout cOut (20,10) -> rotation 90° : (-10, 20), donc cOut déformé = (-10, 20)
ok(Math.abs(d90.points[1].cOut.x - (-10)) < 1e-6 && Math.abs(d90.points[1].cOut.y - 20) < 1e-6,
  `cOut tourne avec le bone : attendu (-10,20), obtenu (${d90.points[1].cOut.x.toFixed(2)},${d90.points[1].cOut.y.toFixed(2)})`);
ok(Math.abs(d90.points[1].cIn.x - 10) < 1e-6 && Math.abs(d90.points[1].cIn.y - (-20)) < 1e-6,
  `cIn tourne avec le bone : attendu (10,-20), obtenu (${d90.points[1].cIn.x.toFixed(2)},${d90.points[1].cIn.y.toFixed(2)})`);

// 3. Anchor déformé correctement
const d90p0 = deformPath(el, [bone90]);
// point 0 = (-40,0) -> rotation 90° -> (0,-40)
ok(Math.abs(d90p0.points[0].x - 0) < 1e-6 && Math.abs(d90p0.points[0].y - (-40)) < 1e-6, 'ancre 0 déformée (0,-40)');

// 4. Sans weights (point loin du bone) -> pas de déformation
const farBone = { ...bone, x: 500, y: 500 };
const dFar = deformPath(el, [farBone]);
ok(dFar.points[1].cOut.x === 20 && dFar.points[1].cOut.y === 10, 'point loin : poignées inchangées');

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail > 0 ? 1 : 0);
