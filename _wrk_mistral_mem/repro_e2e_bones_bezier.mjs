// E2E bones Bézier — preuve de bout en bout (éditeur + export HTML).
// Doc : chaîne de 2 os (squelette) + courbe Bézier 3 points AVEC poignées
// (cIn/cOut), skinnée au squelette. f0 : os horizontaux ; f10 : bone enfant
// tourné à 90° (tween). Vérifie :
//  1) éditeur f0 : la courbe est tracée (pixels non blancs sur le tracé)
//  2) éditeur f10 : les pixels du tracé ont CHANGÉ (déformation par les os,
//     poignées comprises — la courbe tourne)
//  3) export HTML autonome : 0 pageerror, skinning présent dans le code,
//     tracé présent au chargement (f0)
// Run: node _wrk_mistral_mem/repro_e2e_bones_bezier.mjs  (vite preview :4180 + :4173)
import { createRequire } from 'module';
import { writeFileSync } from 'fs';
import { pathToFileURL } from 'url';
import { createDocument, createShape, createPathPoint, createBone, insertKeyframe, nextSkeletonId } from '../src/core/model.js';

const require = createRequire('/tmp/e2e/');
const puppeteer = require('puppeteer-core');
const CHROME = process.env.HOME + '/.local/chromium/chrome-headless-shell-linux64/chrome-headless-shell';
const URL = 'http://127.0.0.1:4180/';

// ---- document test avec le VRAI modèle ----
const doc = createDocument({ name: 'BonesBezier', width: 550, height: 400 });
const layer = doc.layers[0];
const skel = nextSkeletonId();

// Chaîne de 2 os horizontale à y=300
const b1 = createBone({ x: 100, y: 300, length: 100, rotation: 0, skeletonId: skel });
b1.influenceRadius = 120;
const b2 = createBone({ x: 100, y: 0, length: 100, rotation: 0, parentBoneId: b1.id, skeletonId: skel });
b2.influenceRadius = 120;
layer.keyframes[0].elements.push(b1, b2);

// Courbe Bézier 3 points AVEC poignées, skinnée au squelette, proche des os
const path = createShape('path', {
  x: 150, y: 290, skeletonId: skel,
  stroke: '#000000', strokeWidth: 4, fill: null,
  points: [
    createPathPoint(0, 0, { cOut: { x: 30, y: -40 } }),
    createPathPoint(50, 10, { cIn: { x: -30, y: 40 }, cOut: { x: 30, y: -40 }, smooth: true }),
    createPathPoint(100, 0, { cIn: { x: -30, y: 40 } }),
  ],
  closed: false,
});
layer.keyframes[0].elements.push(path);

// f10 : le bone enfant tourne à 90° -> tween
const kf10 = insertKeyframe(layer, 10);
kf10.elements.find(e => e.kind === 'bone' && e.parentBoneId).rotation = 90;
layer.keyframes[0].tween = { easing: 'linear' };

writeFileSync('/tmp/e2e/bones-bezier.json', JSON.stringify(doc));

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  OK  ' + l); } else { fail++; console.log('  FAIL ' + l); } };

const browser = await puppeteer.launch({ executablePath: CHROME, args: ['--no-sandbox', '--disable-gpu', '--allow-file-access-from-files'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1500, height: 950 });
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 20000 });
  await page.waitForSelector('.tl-toolbar');
  const input = await page.$('input[type=file][accept=".json,application/json"]');
  await input.uploadFile('/tmp/e2e/bones-bezier.json');
  await new Promise(r => setTimeout(r, 600));

  // helper : compte les pixels sombres d'une zone par lectures 1x1 (getImageData
  // pleine trame peu fiable en headless) + dataURL pour comparaison de trames
  const scan = () => page.evaluate(() => {
    const st = Konva.stages[0];
    const cv = st.children[2].canvas._canvas;
    const ctx = cv.getContext('2d');
    let dark = 0;
    for (let y = 200; y < 360; y += 2) {
      for (let x = 120; x < 320; x += 2) {
        const d = ctx.getImageData(x, y, 1, 1).data;
        if (d[0] < 120 && d[3] > 100) dark++;
      }
    }
    return { dark, sig: cv.toDataURL().length + ':' + cv.toDataURL().slice(1000, 1400) };
  });

  // 1) f0 : tracé présent (zone autour de la courbe 150..250 x 250..310)
  const cells0 = await page.$$('.tl-ruler .cell');
  await cells0[0].click();
  await new Promise(r => setTimeout(r, 300));
  const s0 = await scan();
  ok(s0.dark > 30, `f0 : tracé visible (${s0.dark} px sombres)`);

  // 2) f10 : bone enfant à 90° -> la courbe a bougé (signature différente)
  const cells10 = await page.$$('.tl-ruler .cell');
  await cells10[10].click();
  await new Promise(r => setTimeout(r, 300));
  const s10 = await scan();
  ok(s0.sig !== s10.sig, 'f10 : la courbe est déformée (signature canvas différente de f0)');
  ok(s10.dark > 30, `f10 : tracé toujours visible (${s10.dark} px sombres)`);

  // 3) les outils os sont présents dans la toolbar
  const tools = await page.$$eval('.tool-btn', b => b.map(x => x.title));
  ok(tools.some(t => t.includes('Os —')), 'outil Os dans la toolbar');
  ok(tools.some(t => t.includes('Chaîne')), 'outil Chaîne d\'os dans la toolbar');

  // 4) export HTML autonome
  await page.evaluate(() => {
    window.__capture = null;
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { blob.text().then(t => { window.__capture = t; }); return orig(blob); };
  });
  await page.click('button[title="Ouvrir, importer, enregistrer, exporter"]');
  await new Promise(r => setTimeout(r, 300));
  const clicked = await page.evaluate(() => {
    const btns = document.querySelectorAll('.file-menu-panel button');
    for (const b of btns) if (b.textContent.includes('Exporter HTML')) { b.click(); return true; }
    return false;
  });
  ok(clicked, 'menu Exporter HTML cliqué');
  let html = null;
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 250));
    html = await page.evaluate(() => window.__capture);
    if (html) break;
  }
  ok(!!html, 'export HTML capturé');
  ok(html && html.includes('_applySkinningRuntime'), 'export contient le skinning runtime');
  ok(html && html.includes('skeletonId'), 'export contient skeletonId dans les données');
  writeFileSync('/tmp/e2e/bones-bezier-export.html', html || '');

  // 5) l'export chargé en file:// : 0 pageerror + tracé présent en f0
  const p2 = await browser.newPage();
  const errs2 = [];
  p2.on('pageerror', (e) => errs2.push(String(e)));
  await p2.goto(pathToFileURL('/tmp/e2e/bones-bezier-export.html').href, { waitUntil: 'load', timeout: 20000 });
  await new Promise(r => setTimeout(r, 800));
  const darkExp = await p2.evaluate(() => {
    const cvs = document.querySelectorAll('canvas');
    if (!cvs.length) return { has: false };
    const cv = cvs[0];
    // canvas de référence vide de mêmes dimensions
    const blank = document.createElement('canvas');
    blank.width = cv.width; blank.height = cv.height;
    const bctx = blank.getContext('2d');
    bctx.fillStyle = '#ffffff'; bctx.fillRect(0, 0, blank.width, blank.height);
    return { has: true, len: cv.toDataURL().length, blankLen: blank.toDataURL().length };
  });
  ok(darkExp.has && darkExp.len > darkExp.blankLen + 500, `export HTML : tracé rendu (dataURL ${darkExp.len} > vide ${darkExp.blankLen})`);
  ok(errs2.length === 0, 'export HTML : 0 pageerror' + (errs2.length ? ' — ' + errs2[0] : ''));

  ok(pageErrors.length === 0, 'éditeur : 0 pageerror' + (pageErrors.length ? ' — ' + pageErrors[0] : ''));
} finally {
  await browser.close();
}

console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail > 0 ? 1 : 0);
