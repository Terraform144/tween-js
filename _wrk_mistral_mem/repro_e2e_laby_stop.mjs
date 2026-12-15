// E2E éditeur : après être allé dans le laby (frame 4) en lecture, appuyer sur
// stop (Entrée) -> le canvas #laby-canvas doit disparaître (vue réinitialisée).
// Ouvrir un 2e projet (+New) -> aucun canvas laby dans la vue.
import { createRequire } from 'module';

let puppeteer;
try { puppeteer = createRequire(import.meta.url)('puppeteer-core'); }
catch { puppeteer = createRequire('/tmp/e2e/')('puppeteer-core'); }

const CHROME = process.env.HOME + '/.local/chromium/chrome-headless-shell-linux64/chrome-headless-shell';
const URL = 'http://127.0.0.1:4180/';
const DOC = '/tmp/e2e/iib-export-test.json';

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  OK  ' + l); } else { fail++; console.log('  FAIL ' + l); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  userDataDir: '/tmp/chrome-prof-labystop-' + Date.now(),
  args: ['--no-sandbox', '--disable-gpu'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.evaluateOnNewDocument(() => { window.confirm = () => true; window.alert = () => {}; });
await page.goto(URL, { waitUntil: 'networkidle0' });
await page.waitForSelector('.tl-toolbar', { timeout: 10000 });
const input = await page.$('input[type=file][accept=".json,application/json"]');
await input.uploadFile(DOC);
await sleep(600);

// Exécuter le script "Lancer" (bouton Exécuter du panneau Scripts)
await page.evaluate(() => {
  for (const b of document.querySelectorAll('#scripts-panel button')) {
    if (/Exécuter/.test(b.title) || /Exécuter/.test(b.textContent)) { b.click(); break; }
  }
});
await sleep(500);

// aller à la frame laby : 4 clics sur le bouton Suivant de la scène
async function clickScene(sx, sy) {
  const pt = await page.evaluate(([sx, sy]) => {
    // coordonnées scène -> écran via le stage Konva
    const c = document.querySelector('#stage-container .konvajs-content canvas');
    const r = c.getBoundingClientRect();
    // le stage fait doc.width x doc.height scalé : récupérer l'échelle via Konva
    return { left: r.left, top: r.top, w: r.width, h: r.height };
  }, [sx, sy]);
  // trouver l'échelle du stage : width affiché / 1600
  const scale = pt.w / 1600;
  await page.mouse.click(pt.left + sx * scale, pt.top + sy * scale);
  await sleep(400);
}
for (let i = 0; i < 4; i++) await clickScene(800, 760);

const labyOn = await page.evaluate(() => {
  const cv = document.getElementById('laby-canvas');
  return !!(cv && cv.parentNode);
});
ok(labyOn, 'en lecture sur le laby : #laby-canvas présent');

// stop : clic sur le bouton Lecture/Pause de la timeline
await page.evaluate(() => {
  for (const b of document.querySelectorAll('.tl-toolbar button')) {
    if (/Entrée/.test(b.title)) { b.click(); break; }
  }
});
await sleep(700);
const labyOff = await page.evaluate(() => !document.getElementById('laby-canvas'));
ok(labyOff, 'après stop (Entrée) : #laby-canvas supprimé, vue réinitialisée');

// ouvrir un 2e projet (+New) -> vue propre
await page.evaluate(() => {
  const b = document.querySelector('.project-tab-new, #project-tabs button');
  if (b) b.click();
});
await sleep(600);
const clean = await page.evaluate(() => !document.getElementById('laby-canvas'));
ok(clean, 'dans le nouveau projet : aucun canvas laby dans la vue');

ok(errs.length === 0, '0 pageerror' + (errs.length ? ' — ' + errs.join(' | ').slice(0, 200) : ''));
await browser.close();
console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
