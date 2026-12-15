// E2E export vidéo WebM — preuve dans un vrai navigateur (headless).
// Scénario : doc 12 frames avec un rect qui bouge (x 50 → 450) ; on intercepte
// URL.createObjectURL pour capturer le Blob téléchargé ; menu Fichier >
// "Exporter vidéo WebM…" ; la boîte de dialogue v2 s'ouvre (bitrate/résolution/
// passes) ; on choisit 2 passes + 4 Mbps + résolution moitié ; on vérifie :
// blob video/webm non vide, EBML valide, lecture restaurée, 0 pageerror.
// Run: node _wrk_mistral_mem/repro_e2e_videoexport.mjs   (vite preview :4180 + puppeteer-core /tmp/e2e)
import { createRequire } from 'module';
import { writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { createDocument, createShape, insertKeyframe } from '../src/core/model.js';

const require = createRequire(fileURLToPath(new globalThis.URL('.', import.meta.url)) + 'node_modules/');
const puppeteer = require('puppeteer-core');

const CHROME = process.env.HOME + '/.local/chromium/chrome-headless-shell-linux64/chrome-headless-shell';
const URL = 'http://127.0.0.1:4180/';

// ---- doc test : 12 frames, rect qui traverse la scène ----
const doc = createDocument({ name: 'VideoE2E', frameRate: 24, width: 320, height: 200 });
doc.frameCount = 12;
const layer = doc.layers[0];
layer.keyframes[0].elements = [createShape('rect', { x: 50, y: 100, width: 30, height: 30, fill: '#cb4b16' })];
const kf11 = insertKeyframe(layer, 11);
kf11.elements = [createShape('rect', { x: 450, y: 100, width: 30, height: 30, fill: '#cb4b16' })];
kf11.tween = { easing: 'linear' }; // interpolation entre les 2 keyframes
writeFileSync('/tmp/e2e/video-test.json', JSON.stringify(doc));

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  OK  ' + l); } else { fail++; console.log('  FAIL ' + l); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  args: ['--no-sandbox', '--disable-gpu', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));

// capture le Blob passé à createObjectURL (downloadBlobFile)
await page.evaluateOnNewDocument(() => {
  const orig = URL.createObjectURL.bind(URL);
  window.__captured = [];
  URL.createObjectURL = (blob) => { window.__captured.push(blob); return orig(blob); };
});

await page.goto(URL, { waitUntil: 'networkidle0' });
await page.waitForSelector('.tl-toolbar', { timeout: 10000 });

// charge le doc via Ouvrir...
const input = await page.$('input[type=file][accept=".json,application/json"]');
await input.uploadFile('/tmp/e2e/video-test.json');
await sleep(400);

// MediaRecorder dispo ?
const mrOk = await page.evaluate(() => typeof MediaRecorder !== 'undefined' && !!['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)));
ok(mrOk, 'MediaRecorder + WebM supportés dans ce navigateur');

// ouvre le menu Fichier et clique "Exporter vidéo WebM…"
await page.click('.file-menu-btn');
await page.waitForSelector('.file-menu-panel.open', { timeout: 3000 });
const clicked = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.file-menu-panel.open button')];
  const b = btns.find((x) => x.textContent.includes('WebM'));
  if (!b) return false;
  b.click();
  return true;
});
ok(clicked, 'entrée "Exporter vidéo WebM…" présente et cliquée');

// la boîte de dialogue v2 doit s'ouvrir
await page.waitForSelector('.vex-dialog', { timeout: 3000 });
ok(true, 'boîte de dialogue .vex-dialog ouverte');

// vérifie les champs présents
const fields = await page.evaluate(() => ({
  bitrate: !!document.querySelector('.vex-bitrate'),
  res: !!document.querySelector('.vex-res'),
  passes: !!document.querySelector('.vex-passes'),
  ok: !!document.querySelector('.vex-ok'),
  duration: document.querySelector('.vex-duration')?.textContent || '',
}));
ok(fields.bitrate && fields.res && fields.passes && fields.ok, 'champs bitrate/résolution/passes/bouton OK présents');
ok(/\d/.test(fields.duration), 'durée estimée affichée: "' + fields.duration + '"');

// règle : bitrate 4 Mbps, résolution "Moitié (50 %)" (index 4), passes 2
// NB : on ne coche PAS la checkbox audio ici — AudioContext bloque en headless
// shell sans périphérique audio ; le muxing est couvert par le harnais unitaire.
await page.evaluate(() => {
  const b = document.querySelector('.vex-bitrate');
  b.value = '4';
  b.dispatchEvent(new Event('input', { bubbles: true }));
  const r = document.querySelector('.vex-res');
  r.value = '4'; // Moitié (50 %) -> 160×100
  r.dispatchEvent(new Event('change', { bubbles: true }));
  const p = document.querySelector('.vex-passes');
  p.value = '2';
  p.dispatchEvent(new Event('input', { bubbles: true }));
});
const audioPresent = await page.evaluate(() => !!document.querySelector('.vex-audio'));
ok(audioPresent, 'checkbox "Inclure l\'audio" présente dans la boîte de dialogue');
const durAfter = await page.evaluate(() => document.querySelector('.vex-duration')?.textContent);
ok(/1\.0 s/.test(durAfter), 'durée mise à jour après 2 passes: "' + durAfter + '" (attendu ~1.0 s)');

// clique Exporter
await page.click('.vex-ok');

// attend le blob téléchargé (24 frames à 24 fps ≈ 1 s + overhead)
let blob = null;
for (let i = 0; i < 100; i++) {
  await sleep(200);
  const caps = await page.evaluate(() => window.__captured.map((b) => ({ type: b.type, size: b.size })));
  const webm = caps.find((c) => c.type.includes('webm'));
  if (webm) { blob = webm; break; }
}
ok(!!blob, 'Blob webm téléchargé (capture createObjectURL)');
if (blob) {
  ok(blob.type === 'video/webm', 'type video/webm (' + blob.type + ')');
  ok(blob.size > 500, 'taille non vide (' + blob.size + ' octets)');
  // en-tête WebM = EBML (0x1A45DFA3)
  const head = await page.evaluate(async () => {
    const b = window.__captured.find((x) => x.type.includes('webm'));
    const buf = new Uint8Array(await b.slice(0, 4).arrayBuffer());
    return [...buf].map((x) => x.toString(16).padStart(2, '0')).join('');
  });
  ok(head === '1a45dfa3', 'en-tête EBML valide (1a45dfa3), lu: ' + head);
}

// la boîte de dialogue est fermée après export
await sleep(300);
const dialogGone = await page.evaluate(() => !document.querySelector('.vex-dialog'));
ok(dialogGone, 'boîte de dialogue fermée après export');

// l'état de lecture est restauré après l'export
const playing = await page.evaluate(() => {
  const b = document.querySelector('.tl-toolbar button[title*="Lecture"], .tl-toolbar button[title*="lecture"]');
  return b ? !b.classList.contains('active') : null;
});
ok(playing === true, 'lecture arrêtée après export (bouton lecture inactif)');

// les prefs sont persistées
const prefs = await page.evaluate(() => JSON.parse(localStorage.getItem('tweenjs:videoExportPrefs') || 'null'));
ok(prefs && prefs.bitrateMbps === 4 && prefs.passes === 2 && prefs.resPreset === 4, 'prefs videoExportPrefs persistées: ' + JSON.stringify(prefs));

ok(pageErrors.length === 0, '0 pageerror' + (pageErrors.length ? ' : ' + pageErrors.join(' | ') : ''));

await browser.close();
console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
