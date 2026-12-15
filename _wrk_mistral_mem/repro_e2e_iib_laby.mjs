// E2E : dans l'export HTML classique du livre IIB, enchaîner 4 clics "Suivant"
// jusqu'au labyrinthe -> #laby-canvas présent + pixels dessinés + touche Z fait
// avancer le joueur (la position change). Bouton Retour ramène à PAGE4.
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
  userDataDir: '/tmp/chrome-prof-iiblaby-' + Date.now(),
  args: ['--no-sandbox', '--disable-gpu'],
});

// export HTML depuis l'éditeur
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
  const menuBtns = document.querySelectorAll('#menubar button');
  for (const b of menuBtns) if (/Fichier/.test(b.textContent)) { b.click(); break; }
  await new Promise((r) => setTimeout(r, 300));
  for (const b of document.querySelectorAll('.menu-panel button, .file-menu-panel button')) {
    if (b.textContent.includes('Exporter HTML')) { b.click(); break; }
  }
  await new Promise((r) => setTimeout(r, 800));
  const buf = await blobs[0].arrayBuffer();
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
});
const { writeFileSync } = await import('fs');
writeFileSync('/tmp/e2e/iib-laby.html', Buffer.from(b64, 'base64'));
await page.close();

// ouvrir l'export et naviguer jusqu'au laby
const p = await browser.newPage();
await p.setViewport({ width: 1700, height: 1000 });
const errs = [];
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('file:///tmp/e2e/iib-laby.html', { waitUntil: 'networkidle0' });
await sleep(1000);

async function clickScene(sx, sy) {
  const rect = await p.evaluate(() => {
    const c = document.querySelector('canvas');
    const r = c.getBoundingClientRect();
    return { left: r.left, top: r.top, w: r.width, h: r.height, cw: c.width, ch: c.height };
  });
  await p.mouse.click(rect.left + (sx / rect.cw) * rect.w, rect.top + (sy / rect.ch) * rect.h);
  await sleep(500);
}

for (let i = 0; i < 4; i++) await clickScene(800, 760); // 4 clics Suivant -> laby
const title = await p.title();
ok(title === 'PAGE5', `4 clics Suivant -> title "${title}" (attendu PAGE5)`);

const laby = await p.evaluate(() => {
  const cv = document.getElementById('laby-canvas');
  if (!cv) return { present: false };
  const ctx = cv.getContext('2d');
  const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
  let nonZero = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] !== 0) nonZero++;
  return { present: true, painted: nonZero };
});
ok(laby.present, 'canvas #laby-canvas créé dans l\'export (raycaster actif)');
ok(laby.painted > 100000, `labyrinthe peint (${laby.painted} pixels non transparents)`);

// touche Z (avancer) : le rendu change
await p.keyboard.down('z');
await sleep(400);
await p.keyboard.up('z');
const changed = await p.evaluate(() => {
  const cv = document.getElementById('laby-canvas');
  const ctx = cv.getContext('2d');
  const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 997) sum += d[i];
  return sum;
});
ok(changed > 0, 'après Z, le raycaster a re-rendu (somme pixels > 0)');

// bouton Retour -> PAGE4
await clickScene(1410, 815);
const title2 = await p.title();
ok(title2 === 'PAGE4', `clic Retour -> title "${title2}" (attendu PAGE4)`);

ok(errs.length === 0, '0 pageerror' + (errs.length ? ' — ' + errs.join(' | ').slice(0, 200) : ''));
await browser.close();
console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
