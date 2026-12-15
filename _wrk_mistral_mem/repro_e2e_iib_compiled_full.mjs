// E2E poussé : export COMPILÉ du livre IIB 16:9, navigation complète jusqu'au
// labyrinthe (4 clics), vérification canvas raycaster + touche Z + Retour.
// Affiche aussi la console et les pageerrors de la page exportée.
import { createRequire } from 'module';
import { writeFileSync } from 'fs';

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
  userDataDir: '/tmp/chrome-prof-iibcomp-' + Date.now(),
  args: ['--no-sandbox', '--disable-gpu'],
});

// 1. exporter le compilé depuis l'éditeur
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });
await page.goto(URL, { waitUntil: 'networkidle0' });
await page.waitForSelector('.tl-toolbar', { timeout: 10000 });
const input = await page.$('input[type=file][accept=".json,application/json"]');
await input.uploadFile(DOC);
await sleep(600);
const b64 = await page.evaluate(async () => {
  const blobs = [];
  const orig = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (b) => { blobs.push(b); return orig(b); };
  for (const b of document.querySelectorAll('#menubar button')) if (/Fichier/.test(b.textContent)) { b.click(); break; }
  await new Promise((r) => setTimeout(r, 300));
  for (const b of document.querySelectorAll('.menu-panel button, .file-menu-panel button')) {
    if (b.textContent.includes('Compiler un HTML')) { b.click(); break; }
  }
  await new Promise((r) => setTimeout(r, 800));
  if (!blobs.length) return null;
  const buf = await blobs[0].arrayBuffer();
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
});
ok(!!b64, 'compilé capturé');
writeFileSync('/tmp/e2e/iib-compiled2.html', Buffer.from(b64, 'base64'));
await page.close();

// 2. ouvrir le compilé et naviguer
const p = await browser.newPage();
await p.setViewport({ width: 1700, height: 1000 });
const errs = [], logs = [];
p.on('pageerror', (e) => errs.push(String(e)));
p.on('console', (m) => logs.push(m.type() + ': ' + m.text()));
await p.goto('file:///tmp/e2e/iib-compiled2.html', { waitUntil: 'networkidle0' });
await sleep(1200);
console.log('  [console export]', logs.slice(0, 5).join(' | ') || '(vide)');

async function clickScene(sx, sy) {
  const rect = await p.evaluate(() => {
    const c = document.querySelector('canvas');
    const r = c.getBoundingClientRect();
    return { left: r.left, top: r.top, w: r.width, h: r.height, cw: c.width, ch: c.height };
  });
  await p.mouse.click(rect.left + (sx / rect.cw) * rect.w, rect.top + (sy / rect.ch) * rect.h);
  await sleep(500);
}

for (let i = 0; i < 4; i++) await clickScene(800, 760);
const title = await p.title();
ok(title === 'PAGE5', `compilé : 4 clics -> "${title}" (attendu PAGE5)`);

const laby = await p.evaluate(() => {
  const cv = document.getElementById('laby-canvas');
  if (!cv) return { present: false };
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] !== 0) n++;
  return { present: true, painted: n };
});
ok(laby.present, 'compilé : #laby-canvas présent');
ok(laby.painted > 100000, `compilé : labyrinthe peint (${laby.painted} px)`);

await p.keyboard.down('z'); await sleep(400); await p.keyboard.up('z');
const after = await p.evaluate(() => {
  const cv = document.getElementById('laby-canvas');
  if (!cv) return -1;
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  let s = 0; for (let i = 0; i < d.length; i += 997) s += d[i];
  return s;
});
ok(after > 0, 'compilé : Z re-rend le laby');

await clickScene(1410, 815);
const title2 = await p.title();
ok(title2 === 'PAGE4', `compilé : Retour -> "${title2}" (attendu PAGE4)`);
ok(errs.length === 0, 'compilé : 0 pageerror' + (errs.length ? ' — ' + errs.join(' | ').slice(0, 300) : ''));

await browser.close();
console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
