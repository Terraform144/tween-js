// E2E diagnostic : export HTML + compilé du livre IIB 16:9, ouverture en file://,
// clic sur le bouton "Suivant" -> document.title doit passer à PAGE2.
// Run: node _wrk_mistral_mem/repro_e2e_iib_export.mjs  (vite preview :4180)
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
  userDataDir: '/tmp/chrome-prof-iibexport-' + Date.now(),
  args: ['--no-sandbox', '--disable-gpu'],
});

// ---------- 1. charger le doc dans l'éditeur et exporter ----------
const page = await browser.newPage();
await page.setViewport({ width: 1400, height: 900 });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
await page.goto(URL, { waitUntil: 'networkidle0' });
await page.waitForSelector('.tl-toolbar', { timeout: 10000 });
const input = await page.$('input[type=file][accept=".json,application/json"]');
await input.uploadFile(DOC);
await sleep(600);

async function exportVia(menuLabel, outFile) {
  const p = await browser.newPage();
  await p.setViewport({ width: 1400, height: 900 });
  await p.goto(URL, { waitUntil: 'networkidle0' });
  await p.waitForSelector('.tl-toolbar', { timeout: 10000 });
  const inp = await p.$('input[type=file][accept=".json,application/json"]');
  await inp.uploadFile(DOC);
  await sleep(600);
  const blob = await p.evaluate(async (label) => {
    const blobs = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (b) => { blobs.push(b); return orig(b); };
    // ouvrir le menu Fichier
    const menuBtns = document.querySelectorAll('#menubar button, #menubar .menu-btn');
    let fileBtn = null;
    for (const b of menuBtns) if (/Fichier/.test(b.textContent)) fileBtn = b;
    if (!fileBtn) return { err: 'menu Fichier introuvable' };
    fileBtn.click();
    await new Promise((r) => setTimeout(r, 300));
    const items = document.querySelectorAll('.file-menu-panel button, .menu-panel button');
    for (const b of items) if (b.textContent.includes(label)) { b.click(); break; }
    await new Promise((r) => setTimeout(r, 800));
    if (!blobs.length) return { err: 'aucun blob capturé pour ' + label };
    const buf = await blobs[0].arrayBuffer();
    return { b64: btoa(String.fromCharCode(...new Uint8Array(buf))) };
  }, menuLabel);
  await p.close();
  if (blob.err) return blob.err;
  writeFileSync(outFile, Buffer.from(blob.b64, 'base64'));
  return null;
}

const errHtml = await exportVia('Exporter HTML', '/tmp/e2e/iib-classic.html');
ok(!errHtml, 'export HTML classique capturé' + (errHtml ? ' — ' + errHtml : ''));
const errComp = await exportVia('Compiler un HTML', '/tmp/e2e/iib-compiled.html');
ok(!errComp, 'export compilé capturé' + (errComp ? ' — ' + errComp : ''));

// ---------- 2. ouvrir chaque export en file:// et cliquer Suivant ----------
async function testExport(file, label) {
  const p = await browser.newPage();
  await p.setViewport({ width: 1700, height: 1000 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto('file://' + file, { waitUntil: 'networkidle0' });
  await sleep(1200); // laisser la lecture démarrer (scripts doc auto-exécutés)
  const title0 = await p.title();
  // coordonnées du bouton Suivant en scène : (800, 760) sur 1600x900
  const rect = await p.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return { left: r.left, top: r.top, w: r.width, h: r.height, cw: c.width, ch: c.height };
  });
  if (!rect) { ok(false, label + ' : canvas introuvable'); await p.close(); return; }
  const cx = rect.left + (800 / rect.cw) * rect.w;
  const cy = rect.top + (760 / rect.ch) * rect.h;
  await p.mouse.click(cx, cy);
  await sleep(800);
  const title1 = await p.title();
  ok(title1 === 'PAGE2', `${label} : clic Suivant -> title "${title1}" (attendu PAGE2; avant="${title0}")`);
  ok(errs.length === 0, `${label} : 0 pageerror` + (errs.length ? ' — ' + errs.join(' | ').slice(0, 300) : ''));
  await p.close();
}

await testExport('/tmp/e2e/iib-classic.html', 'HTML classique');
await testExport('/tmp/e2e/iib-compiled.html', 'HTML compilé');

ok(pageErrors.length === 0, 'éditeur: 0 pageerror');
await browser.close();
console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
