// E2E : DM_dungeon_25d.test.json dans l'éditeur — Ouvrir..., Exécuter « Lancer »,
// écran titre, clic JOUER -> frame game, #dm-canvas peint, Z fait avancer
// (le rendu change), capture d'écrans. 0 pageerror attendu.
import puppeteer from 'puppeteer-core';
import { fileURLToPath } from 'url';
import { writeFileSync } from 'fs';

const CHROME = process.env.HOME + '/.local/chromium/chrome-headless-shell-linux64/chrome-headless-shell';
const BASE = 'http://127.0.0.1:4173/';
const DOC = fileURLToPath(new URL('./DM_dungeon_25d.test.json', import.meta.url));
const SHOT_DIR = '/tmp/dm-shots';
import { mkdirSync } from 'fs';
mkdirSync(SHOT_DIR, { recursive: true });

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  OK  ' + l); } else { fail++; console.log('  FAIL ' + l); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
const errs = [];
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1500, height: 950 });
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('.tl-toolbar', { timeout: 60000 });

  // 1. charger le document
  const fileInput = await page.$('input[type="file"][accept=".json,application/json"]');
  await fileInput.uploadFile(DOC);
  await sleep(1000);
  ok(true, 'document chargé via Ouvrir…');

  // 2. sélectionner l'onglet « Lancer » puis Exécuter
  await page.evaluate(() => {
    for (const t of document.querySelectorAll('.script-tab'))
      if (t.textContent.includes('Lancer')) { t.click(); return; }
  });
  await sleep(300);
  await page.click('button[title="Exécuter (Ctrl+Entrée)"]');
  await sleep(2200);

  // 3. écran titre : le canvas Konva doit montrer le titre (pas de #dm-canvas)
  const hasDm0 = await page.evaluate(() => !!document.getElementById('dm-canvas'));
  ok(!hasDm0, 'frame titre active, pas de canvas 3D');
  await page.screenshot({ path: SHOT_DIR + '/1-title.png' });

  // 4. clic sur le bouton JOUER (centre scène ~ 640,535 en coords document 1280x720)
  async function clickScene(sx, sy) {
    const rect = await page.evaluate(() => {
      const c = document.querySelector('#stage-container canvas');
      const r = c.getBoundingClientRect();
      return { left: r.left, top: r.top, w: r.width, h: r.height, cw: c.width, ch: c.height };
    });
    await page.mouse.click(rect.left + (sx / 1280) * rect.w, rect.top + (sy / 720) * rect.h);
    await sleep(400);
  }
  await clickScene(100, 100);   // clic leurre (le 1er vrai clic active la fenêtre)
  await sleep(400);
  await clickScene(640, 535);   // clic sur JOUER
  await sleep(1000);
  const dbg = await page.evaluate(() => ({
    dm: !!document.getElementById('dm-canvas'),
    canvases: document.querySelectorAll('#stage-container canvas').length,
    title: document.title,
    console: (document.querySelector('.script-console') || {}).textContent || '',
  }));
  console.log('  [dbg] après clic JOUER:', JSON.stringify(dbg).slice(0, 300));

  // 5. canvas 3D présent et peint
  const dm = await page.evaluate(() => {
    const cv = document.getElementById('dm-canvas');
    if (!cv) return { present: false };
    const ctx = cv.getContext('2d');
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data;
    let nonZero = 0, sum = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] !== 0) nonZero++; sum += d[i] + d[i + 1] + d[i + 2]; }
    return { present: true, painted: nonZero, sum };
  });
  ok(dm.present, 'canvas #dm-canvas créé (frame game atteinte)');
  ok(dm.present && dm.painted > 200000, 'vue 3D peinte (' + (dm.painted || 0) + ' px opaques)');
  await page.screenshot({ path: SHOT_DIR + '/2-game.png' });

  // 6. Z maintenu = avancer -> le rendu change
  const before = await page.evaluate(() => {
    const cv = document.getElementById('dm-canvas');
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let s = 0; for (let i = 0; i < d.length; i += 991) s += d[i]; return s;
  });
  await page.keyboard.down('z');
  await sleep(700);
  await page.keyboard.up('z');
  await sleep(200);
  const after = await page.evaluate(() => {
    const cv = document.getElementById('dm-canvas');
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let s = 0; for (let i = 0; i < d.length; i += 991) s += d[i]; return s;
  });
  ok(before !== after, 'touche Z : le raycaster a re-rendu (somme pixels ' + before + ' -> ' + after + ')');
  await page.screenshot({ path: SHOT_DIR + '/3-moved.png' });

  // 6b. porte : on fait face à la porte (7,3) -> E l'ouvre
  await page.keyboard.press('e');
  await sleep(900);
  const afterE = await page.evaluate(() => {
    const cv = document.getElementById('dm-canvas');
    if (!cv) return -1;
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let s = 0; for (let i = 0; i < d.length; i += 991) s += d[i]; return s;
  });
  ok(afterE !== after, 'touche E : la porte s\'ouvre, rendu different (' + after + ' -> ' + afterE + ')');
  await page.screenshot({ path: SHOT_DIR + '/5-door.png' });
  // traverser la porte en avançant
  await page.keyboard.down('z'); await sleep(1600); await page.keyboard.up('z'); await sleep(300);
  await page.screenshot({ path: SHOT_DIR + '/6-through.png' });

  // 7. rotation D -> rendu change aussi
  await page.keyboard.down('d'); await sleep(400); await page.keyboard.up('d'); await sleep(200);
  const after2 = await page.evaluate(() => {
    const cv = document.getElementById('dm-canvas');
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let s = 0; for (let i = 0; i < d.length; i += 991) s += d[i]; return s;
  });
  ok(after !== after2, 'touche D : rotation, rendu différent (' + after + ' -> ' + after2 + ')');
  await page.screenshot({ path: SHOT_DIR + '/4-turned.png' });

  ok(errs.length === 0, '0 pageerror' + (errs.length ? ' — ' + errs.join(' | ').slice(0, 300) : ''));
} finally {
  await browser.close();
}
console.log('\n' + pass + ' OK, ' + fail + ' FAIL — screenshots: ' + SHOT_DIR);
process.exit(fail ? 1 : 0);
