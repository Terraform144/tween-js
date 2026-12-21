import { smoothWeightsAlongCurve } from '/run/media/zulup/TOSHIBA EXT1/_SRC/__Debrouillard/Animate_JS_PRJ/src/core/model.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  OK  ' + m); } else { fail++; console.log('  FAIL ' + m); } };

// 3 points, 2 bones. Point 0: 100% b1, point 1: 100% b2, point 2: 100% b1
const w = [
  [{ boneId: 'b1', weight: 1 }],
  [{ boneId: 'b2', weight: 1 }],
  [{ boneId: 'b1', weight: 1 }],
];
const s = smoothWeightsAlongCurve(w);
// point 1 lissé: 0.25*b1(p0) + 0.5*b2(p1) + 0.25*b1(p2) = b1:0.5, b2:0.5 -> normalisé 0.5/0.5
const p1 = s[1];
const b1w = p1.find(x => x.boneId === 'b1')?.weight || 0;
const b2w = p1.find(x => x.boneId === 'b2')?.weight || 0;
ok(Math.abs(b1w - 0.5) < 1e-9 && Math.abs(b2w - 0.5) < 1e-9, 'point milieu lissé 50/50, got b1=' + b1w.toFixed(3) + ' b2=' + b2w.toFixed(3));

// bords : point 0 = 0.5*w0 + 0.5*w1 -> b1: 0.5*1 + 0.5*0 = 0.5, b2: 0.5*0+0.5*1=0.5 -> 0.5/0.5
const p0 = s[0];
ok(Math.abs((p0.find(x => x.boneId === 'b1')?.weight || 0) - 0.5) < 1e-9, 'bord p0 lissé 0.5');

// somme normalisée = 1 pour chaque point
for (let i = 0; i < s.length; i++) {
  const tot = s[i].reduce((a, x) => a + x.weight, 0);
  ok(Math.abs(tot - 1) < 1e-9, 'point ' + i + ' somme = 1');
}

// < 3 points -> inchangé
const w2 = [[{ boneId: 'b1', weight: 1 }], [{ boneId: 'b2', weight: 1 }]];
ok(smoothWeightsAlongCurve(w2) === w2, '< 3 points retourne tel quel');

// poids nuls partout -> garde le point courant
const w3 = [[], [{ boneId: 'b1', weight: 0 }], []];
const s3 = smoothWeightsAlongCurve(w3);
ok(s3[1].length >= 0, 'pas de crash sur poids nuls');

console.log('\n' + pass + ' OK, ' + fail + ' FAIL');
process.exit(fail > 0 ? 1 : 0);
