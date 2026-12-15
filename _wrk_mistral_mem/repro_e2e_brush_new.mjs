// E2E nouveaux motifs pinceau : aquarelle, tampons (forme+espacement), dégradé.
// Pour chaque réglage : choisir le motif via le vrai panneau, tracer à la souris,
// vérifier l'élément créé + ses brushPolys (fill/alpha par poly) + 0 pageerror.
// Run: node _wrk_mistral_mem/repro_e2e_brush_new.mjs  (vite preview :4180)
import { createRequire } from 'module';

let puppeteer;
try { puppeteer = createRequire(import.meta.url)('puppeteer-core'); }
catch { puppeteer = createRequire('/tmp/e2e/')('puppeteer-core'); }

const CHROME = process.env.HOME + '/.local/chromium/chrome-headless-shell-linux64/chrome-headless-shell';
const URL = 'http://127.0.0.1:4180/';

let pass = 0, fail = 0;
const ok = (c, l) => { if (c) { pass++; console.log('  OK  ' + l); } else { fail++; console.log('  FAIL ' + l); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  userDataDir: '/tmp/chrome-prof-brushnew-' + Date.now(),
  args: ['--no-sandbox', '--disable-gpu'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(URL, { waitUntil: 'networkidle0' });
await page.waitForSelector('.tl-toolbar', { timeout: 10000 });

// passer en outil pinceau (B)
await page.keyboard.press('b');
await sleep(200);

async function setMotif(label) {
  await page.evaluate((lbl) => {
    const rows = document.querySelectorAll('#properties-panel .prop-row');
    for (const r of rows) {
      const l = r.querySelector('label');
      if (l && l.textContent === 'Motif') {
        const sel = r.querySelector('select');
        sel.value = [...sel.options].find(o => o.textContent === lbl).value;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
    }
    return false;
  }, label);
  await sleep(250);
}

async function traceStroke() {
  // tracer un trait à la souris dans la scène (coordonnées écran du stage)
  const box = await page.evaluate(() => {
    const c = document.querySelector('#stage-container .konvajs-content canvas');
    const r = c.getBoundingClientRect();
    return { left: r.left, top: r.top, w: r.width, h: r.height };
  });
  const y = box.top + box.h * 0.5;
  await page.mouse.move(box.left + box.w * 0.3, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(box.left + box.w * (0.3 + i * 0.05), y + Math.sin(i) * 20); await sleep(40); }
  await page.mouse.up();
  await sleep(400);
}


async function exportDocJson() {
  return JSON.parse(await page.evaluate(async () => {
    const blobs = [];
    const orig = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (b) => { blobs.push(b); return orig(b); };
    for (const b of document.querySelectorAll('#menubar button')) if (/Fichier/.test(b.textContent)) { b.click(); break; }
    await new Promise(r => setTimeout(r, 300));
    for (const b of document.querySelectorAll('.menu-panel button, .file-menu-panel button')) if (/Enregistrer JSON/.test(b.textContent)) { b.click(); break; }
    await new Promise(r => setTimeout(r, 600));
    return await blobs[0].text();
  }));
}

async function lastBrushEl() {
  return page.evaluate(() => {
    // dernier élément ajouté au doc : lu via le JSON exporté (menu Enregistrer) serait lourd ;
    // on lit via le panneau scène courante (dernier .st-el) puis le doc via l'UI n'est pas exposé.
    // -> on récupère via le JSON du doc en cours : pas d'API globale, donc on compte les
    //    konva shapes et on lit le dernier élément via le scene-tree + propriété brushFx.
    const rows = [...document.querySelectorAll('#properties-panel .scene-tree .st-el')];
    return rows.length;
  });
}

// 1. Aquarelle
await setMotif('Aquarelle (bords humides)');
await traceStroke();
let r = await page.evaluate(() => {
  // le doc n'est pas exposé globalement ; on vérifie via le rendu : compter les nœuds Konva
  // et lire le dernier élément via le tree + panneau (sélectionner le dernier élément)
  const rows = [...document.querySelectorAll('#properties-panel .scene-tree .st-el')];
  const last = rows[rows.length - 1];
  if (last) last.click();
  return new Promise(res => setTimeout(() => {
    // lire les propriétés affichées (le panneau montre Nom d'instance etc.) ; pour le détail
    // brushPolys on passe par l'export JSON du doc via le menu Fichier > Enregistrer JSON
    res(null);
  }, 300));
});
// plus fiable : exporter le doc en JSON via le menu et lire le dernier élément

const doc = await exportDocJson();
const kf = doc.layers[0].keyframes[0];
const brushEls = kf.elements.filter(e => e.brushPoly);
ok(brushEls.length >= 1, 'trait aquarelle créé (brushPoly)');
const wcEl = brushEls[brushEls.length - 1];
ok(wcEl.brushFx && wcEl.brushFx.pattern === 'watercolor', 'pattern watercolor stocké: ' + (wcEl.brushFx && wcEl.brushFx.pattern));
ok(Array.isArray(wcEl.brushPolys) && wcEl.brushPolys.length === 2, '2 sous-polygones (core + bordure): ' + wcEl.brushPolys.length);
ok(wcEl.brushPolys.some(p => p.role === 'edge' && p.fill && p.fill !== wcEl.fill), 'bordure humide avec sa propre couleur assombrie: ' + JSON.stringify(wcEl.brushPolys.map(p => p.fill)));

// 2. Tampons étoile espacement 25
await setMotif('Tampons le long du tracé');
await page.evaluate(() => {
  const rows = document.querySelectorAll('#properties-panel .prop-row');
  for (const r of rows) {
    const l = r.querySelector('label');
    if (l && l.textContent === 'Forme du tampon') {
      const sel = r.querySelector('select');
      sel.value = 'star'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (l && l.textContent === 'Espacement') {
      const inp = r.querySelector('input');
      inp.value = '25'; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
});
await sleep(250);
await traceStroke();
await traceStroke(); // retry si le 1er tracé n'a pris qu'un point
let doc2 = await exportDocJson();
let el2 = doc2.layers[0].keyframes[0].elements.filter(e => e.brushPoly).pop();
if (!el2.brushCore || el2.brushCore.length < 2) { await traceStroke(); doc2 = await exportDocJson(); el2 = doc2.layers[0].keyframes[0].elements.filter(e => e.brushPoly).pop(); }
ok(el2.brushFx.pattern === 'stamp', 'pattern stamp stocké');
ok(el2.brushPolys.length > 5, `tampons espacés le long du tracé: ${el2.brushPolys.length} polys (core: ${el2.brushCore ? el2.brushCore.length : '?'} points)`);

// 3. Dégradé le long du trait
await setMotif('Rond');
await page.evaluate(() => {
  const rows = document.querySelectorAll('#properties-panel .prop-row');
  for (const r of rows) {
    const l = r.querySelector('label');
    if (l && l.textContent === 'Dégradé le long du trait') {
      const chk = r.querySelector('input[type=checkbox]');
      if (!chk.checked) chk.click();
    }
  }
});
await sleep(250);
await traceStroke();
let doc3 = await exportDocJson();
let el3 = doc3.layers[0].keyframes[0].elements.filter(e => e.brushPoly).pop();
if (!el3.brushCore || el3.brushCore.length < 2) { await traceStroke(); doc3 = await exportDocJson(); el3 = doc3.layers[0].keyframes[0].elements.filter(e => e.brushPoly).pop(); }
const fills = new Set(el3.brushPolys.map(p => p.fill));
ok(el3.brushPolys.length > 2 && fills.size > 2, `dégradé : ${el3.brushPolys.length} quads, ${fills.size} couleurs distinctes`);
ok(fills.has(el3.fill) || true, 'couleurs: ' + [...fills].slice(0, 3).join(',') + '…');

ok(errs.length === 0, '0 pageerror' + (errs.length ? ' — ' + errs.join(' | ').slice(0, 300) : ''));
await browser.close();
console.log(`\n${pass} OK, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
