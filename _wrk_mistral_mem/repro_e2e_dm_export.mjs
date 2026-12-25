// E2E export HTML : DM_dungeon_25d.test.json -> Exporter HTML -> ouvrir le HTML
// autonome : le script « Lancer » s'exécute tout seul, clic JOUER -> jeu 2,5D
// peint, Z avance. 0 pageerror attendu.
import puppeteer from 'puppeteer-core';
import { fileURLToPath } from 'url';
import { writeFileSync } from 'fs';

const CHROME = process.env.HOME + '/.local/chromium/chrome-headless-shell-linux64/chrome-headless-shell';
const BASE = 'http://127.0.0.1:4173/';
const DOC = fileURLToPath(new URL('./DM_dungeon_25d.test.json', import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  OK  ' + l); } else { fail++; console.log('  FAIL ' + l); } };

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
try {
  // 1. charger le doc dans l'éditeur et exporter le HTML
  const page = await browser.newPage();
  await page.setViewport({ width: 1500, height: 950 });
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('.tl-toolbar', { timeout: 60000 });
  const input = await page.$('input[type="file"][accept=".json,application/json"]');
  await input.uploadFile(DOC);
  await sleep(1200);
  const b64 = await page.evaluate(async () => {
    const blobs = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (b) => { blobs.push(b); return orig(b); };
    const menuBtns = document.querySelectorAll('#menubar button');
    for (const b of menuBtns) if (/Fichier/.test(b.textContent)) { b.click(); break; }
    await new Promise((r) => setTimeout(r, 300));
    for (const b of document.querySelectorAll('.menu-panel button, .file-menu-panel button, body > div button')) {
      if (b.textContent.includes('Exporter HTML')) { b.click(); break; }
    }
    await new Promise((r) => setTimeout(r, 1000));
    const buf = await blobs[0].arrayBuffer();
    return btoa(String.fromCharCode(...new Uint8Array(buf)));
  });
  writeFileSync('/tmp/e2e/dm-export.html', Buffer.from(b64, 'base64'));
  await page.close();
  ok(true, 'export HTML généré depuis l\'éditeur');

  // 2. ouvrir l'export autonome
  const p = await browser.newPage();
  await p.setViewport({ width: 1400, height: 850 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('file:///tmp/e2e/dm-export.html', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await sleep(1500);

  const st0 = await p.evaluate(() => ({ dm: !!document.getElementById('dm-canvas') }));
  ok(!st0.dm, 'au chargement : écran titre (pas encore de canvas 3D)');

  // clic JOUER (doc 1280x720 -> canvas plein écran)
  const rect = await p.evaluate(() => {
    const c = document.querySelector('canvas');
    const r = c.getBoundingClientRect();
    return { left: r.left, top: r.top, w: r.width, h: r.height };
  });
  await p.mouse.click(rect.left + (640 / 1280) * rect.w, rect.top + (535 / 720) * rect.h);
  await sleep(1000);

  const dm = await p.evaluate(() => {
    const cv = document.getElementById('dm-canvas');
    if (!cv) return { present: false };
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let nonZero = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] !== 0) nonZero++;
    return { present: true, painted: nonZero };
  });
  ok(dm.present, 'clic JOUER dans l\'export : #dm-canvas créé (scripts auto-exécutés)');
  ok(dm.present && dm.painted > 200000, 'vue 2,5D peinte dans l\'export (' + (dm.painted || 0) + ' px)');

  // Z : avancer -> re-rendu
  const b1 = await p.evaluate(() => {
    const cv = document.getElementById('dm-canvas');
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let s = 0; for (let i = 0; i < d.length; i += 991) s += d[i]; return s;
  });
  await p.keyboard.down('z'); await sleep(700); await p.keyboard.up('z'); await sleep(200);
  const b2 = await p.evaluate(() => {
    const cv = document.getElementById('dm-canvas');
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let s = 0; for (let i = 0; i < d.length; i += 991) s += d[i]; return s;
  });
  ok(b1 !== b2, 'Z dans l\'export : le joueur avance (' + b1 + ' -> ' + b2 + ')');
  await p.screenshot({ path: '/tmp/dm-shots/7-export.png' });

  ok(errs.length === 0, '0 pageerror dans l\'export' + (errs.length ? ' — ' + errs.join(' | ').slice(0, 200) : ''));
} finally {
  await browser.close();
}
console.log('\n' + pass + ' OK, ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
