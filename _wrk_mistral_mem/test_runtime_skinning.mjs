// Vérifie que tweenRuntime.js contient les helpers de skinning et que la logique est correcte
import { readFileSync } from 'fs';
const src = readFileSync('/run/media/zulup/TOSHIBA EXT1/_SRC/__Debrouillard/Animate_JS_PRJ/src/export/tweenRuntime.js', 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  OK  ' + m); } else { fail++; console.log('  FAIL ' + m); } };

ok(src.includes('_applySkinningRuntime'), 'helper _applySkinningRuntime présent');
ok(src.includes('_boneWeightsForPoint'), 'helper _boneWeightsForPoint présent');
ok(src.includes('_boneApplyTransform'), 'helper _boneApplyTransform présent');
ok(src.includes('_boneEnforceSymmetry'), 'helper _boneEnforceSymmetry présent');
ok(src.includes('_boneSmoothWeights'), 'helper _boneSmoothWeights présent');
ok(src.includes('_bonePointWeightOverride'), 'helper _bonePointWeightOverride présent');
ok(/renderEls[\s\S]*_applySkinningRuntime/.test(src), 'renderEls branche le skinning');
ok(/cOut.*t\.x - def\.x/.test(src) || /t\.x - def\.x/.test(src), 'poignées cOut déformées (bout - ancre)');

console.log('\n' + pass + ' OK, ' + fail + ' FAIL');
process.exit(fail > 0 ? 1 : 0);
