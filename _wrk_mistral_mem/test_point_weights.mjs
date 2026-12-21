import { createShape, createPathPoint, createBone, getPointWeightOverride, setPointWeight, clearPointWeights, calculateBoneWeightsForPoint, applyBoneTransformToPoint, nextSkeletonId } from '/run/media/zulup/TOSHIBA EXT1/_SRC/__Debrouillard/Animate_JS_PRJ/src/core/model.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  OK  ' + m); } else { fail++; console.log('  FAIL ' + m); } };

const skel = nextSkeletonId();
const b1 = createBone({ x: 0, y: 0, length: 100, rotation: 0, skeletonId: skel }); b1.influenceRadius = 60;
const b2 = createBone({ x: 100, y: 0, length: 100, rotation: 0, skeletonId: skel }); b2.influenceRadius = 60;
const bones = [b1, b2];

const el = createShape('path', { x: 50, y: 0, points: [createPathPoint(0, 0), createPathPoint(50, 0)], closed: false });

ok(getPointWeightOverride(el, 0) === null, 'pas d\'override -> null');

setPointWeight(el, 0, b1.id, 0.25);
setPointWeight(el, 0, b2.id, 0.75);
const w = getPointWeightOverride(el, 0);
ok(w && w.length === 2, 'override present avec 2 entrees');
ok(Math.abs(w.find(x => x.boneId === b1.id).weight - 0.25) < 1e-9, 'poids b1 = 0.25');
ok(Math.abs(w.find(x => x.boneId === b2.id).weight - 0.75) < 1e-9, 'poids b2 = 0.75');

setPointWeight(el, 1, b1.id, 2);
setPointWeight(el, 1, b2.id, 2);
const w1 = getPointWeightOverride(el, 1);
ok(Math.abs(w1[0].weight - 0.5) < 1e-9, 'normalisation 2+2 -> 0.5/0.5');

const b1r = { ...b1, rotation: 90 };
const p = { x: 50, y: 0 };
const dRot = applyBoneTransformToPoint(p, [b1r, b2], [{ boneId: b1r.id, weight: 1 }]);
ok(Math.abs(dRot.x) < 1e-6 && Math.abs(dRot.y - 50) < 1e-6, 'override 100% b1 rot90 -> (0,50), got (' + dRot.x.toFixed(1) + ',' + dRot.y.toFixed(1) + ')');

clearPointWeights(el, 0);
ok(getPointWeightOverride(el, 0) === null, 'clear -> retour null (auto)');
ok(getPointWeightOverride(el, 1) !== null, 'autre point conserve');

console.log('\n' + pass + ' OK, ' + fail + ' FAIL');
process.exit(fail > 0 ? 1 : 0);
