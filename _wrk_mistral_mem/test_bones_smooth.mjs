import { enforceHandleSymmetry, createPathPoint } from '/run/media/zulup/TOSHIBA EXT1/_SRC/__Debrouillard/Animate_JS_PRJ/src/core/model.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  OK  ' + m); } else { fail++; console.log('  FAIL ' + m); } };

// Point smooth avec poignées non symétriques
const p = createPathPoint(0, 0, { cIn: { x: -30, y: 0 }, cOut: { x: 10, y: 0 }, smooth: true });
enforceHandleSymmetry(p);
ok(Math.abs(p.cOut.x - 20) < 1e-9 && p.cOut.y === 0, `cOut = longueur moyenne (20,0), got (${p.cOut.x},${p.cOut.y})`);
ok(Math.abs(p.cIn.x + 20) < 1e-9 && p.cIn.y === 0, `cIn = miroir (-20,0), got (${p.cIn.x},${p.cIn.y})`);

// Point non smooth -> inchangé
const p2 = createPathPoint(0, 0, { cIn: { x: -30, y: 5 }, cOut: { x: 10, y: -3 }, smooth: false });
enforceHandleSymmetry(p2);
ok(p2.cIn.x === -30 && p2.cIn.y === 5 && p2.cOut.x === 10, 'point non smooth inchangé');

// Point smooth sans cIn -> inchangé
const p3 = createPathPoint(0, 0, { cOut: { x: 10, y: 0 }, smooth: true });
enforceHandleSymmetry(p3);
ok(p3.cOut.x === 10 && p3.cIn === null, 'cIn null reste null');

// Longueur nulle des deux côtés
const p4 = createPathPoint(0, 0, { cIn: { x: 0, y: 0 }, cOut: { x: 0, y: 0 }, smooth: true });
enforceHandleSymmetry(p4);
ok(p4.cOut.x === 0 && p4.cIn.x === 0, 'longueurs nulles -> 0 sans NaN');

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail > 0 ? 1 : 0);
