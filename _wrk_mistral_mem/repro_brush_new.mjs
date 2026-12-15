// Harnais des nouvelles fonctions pinceau : couleurs, tampons, aquarelle, dégradé.
// Run: node _wrk_mistral_mem/repro_brush_new.mjs
import { shadeColor, lerpColorHex, stampDabs, gradientQuads, brushToPolys, brushToPoly } from '../src/util/brushGeom.js';

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  OK  ' + l); } else { fail++; console.log('  FAIL ' + l); } };

// --- couleurs ---
ok(shadeColor('#ff0000', 0.5) === '#800000', 'shadeColor assombrit: ' + shadeColor('#ff0000', 0.5));
ok(shadeColor('#000000', 2) === '#000000', 'shadeColor borne à 0');
ok(lerpColorHex('#000000', '#ffffff', 0) === '#000000', 'lerp t=0 = c1');
ok(lerpColorHex('#000000', '#ffffff', 1) === '#ffffff', 'lerp t=1 = c2');
ok(lerpColorHex('#ff0000', '#0000ff', 0.5) === '#800080', 'lerp milieu rouge->bleu: ' + lerpColorHex('#ff0000', '#0000ff', 0.5));
ok(shadeColor('pas-une-couleur', 0.5) === 'pas-une-couleur', 'shadeColor hex invalide = inchangé');

// --- tampons ---
const line = [[0, 0], [100, 0]];
const dabs25 = stampDabs(line, 10, 'star', 25);
const dabs50 = stampDabs(line, 10, 'star', 50);
const dabs100 = stampDabs(line, 10, 'star', 100);
ok(dabs25.length > dabs50.length && dabs50.length > dabs100.length, `espacement : 25% -> ${dabs25.length} tampons, 50% -> ${dabs50.length}, 100% -> ${dabs100.length}`);
ok(dabs100.length === 11, '100% de taille 10 sur 100px = 11 tampons (tous les 10px): ' + dabs100.length);
ok(JSON.stringify(stampDabs(line, 10, 'leaf', 25)) === JSON.stringify(stampDabs(line, 10, 'leaf', 25)), 'tampons déterministes (2 appels identiques)');
ok(stampDabs(line, 10, 'grass', 30).length > 0, 'tampons herbe = polys multiples (3 lames): ' + stampDabs(line, 10, 'grass', 30).length);
ok(stampDabs(line, 10, 'dot', 30)[0].points.length >= 8, 'tampon dot = disque rugueux');
ok(stampDabs(line, 10, 'star', 30)[0].points.length === 10, 'tampon étoile = 10 points');

// --- aquarelle via brushToPolys ---
const wc = brushToPolys(line, 10, 'watercolor', null, 0);
ok(wc.polys.length === 2, 'aquarelle = 2 polygones (core + bordure): ' + wc.polys.length);
ok(wc.polys[0].role === 'core' && wc.polys[1].role === 'edge', 'roles core/edge présents');
const coreW = wc.polys[0].w, edgeW = wc.polys[1].w;
ok(edgeW > coreW, `bordure humide plus large que le core (${edgeW.toFixed(1)} > ${coreW.toFixed(1)})`);
ok(JSON.stringify(brushToPolys(line, 10, 'watercolor')) === JSON.stringify(brushToPolys(line, 10, 'watercolor')), 'aquarelle déterministe');

// --- tampons via brushToPolys (opts) ---
const st = brushToPolys(line, 10, 'stamp', null, 0, { stampKind: 'star', spacing: 25 });
ok(st.polys.length === dabs25.length, 'brushToPolys stamp délègue à stampDabs: ' + st.polys.length);

// --- dégradé : quads colorés ---
const quads = gradientQuads(line.concat([[200, 50]]), 10);
ok(quads.length === 2, 'gradientQuads = 1 quad par segment (3 points -> 2 quads): ' + quads.length);
ok(quads[0].points.length === 4, 'chaque quad = 4 points');
ok(JSON.stringify(gradientQuads(line)) === JSON.stringify(gradientQuads(line)), 'gradientQuads déterministe');
const single = gradientQuads([[5, 5]], 10);
ok(single.length === 1, 'gradientQuads point isolé = 1 dab');

// --- rétrocompatibilité : round inchangé ---
const r1 = brushToPoly(line, 10, 'round', null);
const r2 = brushToPoly(line, 10, 'round');
ok(JSON.stringify(r1.points) === JSON.stringify(r2.points), 'brushToPoly round inchangé (pressureScale null)');
const rp = brushToPolys(line, 10, 'round', null, 0);
ok(rp.polys.length === 1 && Array.isArray(rp.polys[0].points), 'brushToPolys round = 1 poly tableau (format historique)');
const old = brushToPolys(line, 10, 'double', null, 0);
ok(old.polys.length === 2, 'double = toujours 2 polys');

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
