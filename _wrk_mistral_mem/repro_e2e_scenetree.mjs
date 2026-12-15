// E2E boîte « Scène courante » (accordéon par calques) dans Bibliothèque/Scripts/Propriétés.
// (1) .scene-tree présent dans les 3 panneaux ; (2) un <details> par calque avec
// le compte d'éléments ; (3) clic sur un .st-el -> ligne .selected + panneau
// Propriétés affiche le champ "Nom d'instance" (sélection propagée) ; 0 pageerror.
// Run: node _wrk_mistral_mem/repro_e2e_scenetree.mjs  (vite preview :4180)
import { createRequire } from 'module';

let puppeteer;
try { puppeteer = createRequire(import.meta.url)('puppeteer-core'); }
catch { puppeteer = createRequire('/tmp/e2e/')('puppeteer-core'); }

const CHROME = process.env.HOME + '/.local/chromium/chrome-headless-shell-linux64/chrome-headless-shell';
const URL = 'http://127.0.0.1:4180/';
import { copyFileSync } from 'fs';
import { fileURLToPath } from 'url';
const DOC = '/tmp/e2e/scenetree-test.json';
copyFileSync(fileURLToPath(new globalThis.URL('./IIB_livre_16x9.test.json', import.meta.url)), DOC);

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  OK  ' + l); } else { fail++; console.log('  FAIL ' + l); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  userDataDir: '/tmp/chrome-prof-scenetree-' + Date.now(),
  args: ['--no-sandbox', '--disable-gpu'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));

await page.goto(URL, { waitUntil: 'networkidle0' });
await page.waitForSelector('.tl-toolbar', { timeout: 10000 });

// charge le doc livre 16:9 via Ouvrir...
const input = await page.$('input[type=file][accept=".json,application/json"]');
await input.uploadFile(DOC);
await sleep(600);

// (1) la boîte est rendue dans les 3 panneaux
const trees = await page.evaluate(() => ({
  lib: !!document.querySelector('#library-panel .scene-tree'),
  scripts: !!document.querySelector('#scripts-panel .scene-tree'),
  props: !!document.querySelector('#properties-panel .scene-tree'),
}));
ok(trees.lib, 'boîte .scene-tree dans Bibliothèque');
ok(trees.scripts, 'boîte .scene-tree dans Scripts');
ok(trees.props, 'boîte .scene-tree dans Propriétés');

// (2) accordéon par calque avec compte d'éléments (frame 0 = 4 éléments)
const layerInfo = await page.evaluate(() => {
  const det = document.querySelector('#properties-panel .scene-tree details.st-layer');
  if (!det) return null;
  return { summary: det.querySelector('summary').textContent, els: det.querySelectorAll('.st-el').length };
});
ok(!!layerInfo && /pages \(4\)/.test(layerInfo.summary), 'accordéon calque "pages (4)" — summary=' + (layerInfo && layerInfo.summary));
ok(layerInfo && layerInfo.els === 4, '4 éléments listés dans l\'accordéon');

// (3) clic sur le 2e élément -> .selected + Propriétés affiche "Nom d'instance"
await page.evaluate(() => {
  const rows = document.querySelectorAll('#properties-panel .scene-tree details.st-layer .st-el');
  rows[1].click();
});
await sleep(300);
const after = await page.evaluate(() => ({
  selected: !!document.querySelector('#properties-panel .scene-tree .st-el.selected'),
  hasNameField: [...document.querySelectorAll('#properties-panel label')].some((l) => /Nom d'instance/.test(l.textContent)),
  transformerNodes: document.querySelectorAll('.konvajs-content canvas').length > 0,
}));
ok(after.selected, 'ligne cliquée passée en .selected');
ok(after.hasNameField, 'panneau Propriétés affiche "Nom d\'instance" (sélection propagée à la scène)');

ok(pageErrors.length === 0, '0 pageerror' + (pageErrors.length ? ' — ' + pageErrors.join(' | ') : ''));

await browser.close();
console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
