// Générateur : DM_dungeon_25d.test.json — démo Dungeon Crawler 2,5D façon
// Dungeon Master (1987) pour TweenJS. Chargeable via « Ouvrir… » dans l'app,
// et exportable en HTML autonome (les scripts sont embarqués).
//
//   node gen_dm_dungeon.mjs
//
// Le jeu vit dans le script d'image de la frame 1 (« game ») : un raycaster
// DDA texturé sur un canvas overlay, façon démo IIB existante.
import { writeFileSync } from 'fs';
import { fileURLToPath } from 'url';

// ---------------------------------------------------------------------------
// Carte 16x16 : 0 = sol, 1 = mur, 2 = porte. Construite par carving + BFS.
// ---------------------------------------------------------------------------
const MW = 16, MH = 16;
const map = Array.from({ length: MH }, () => Array(MW).fill(1));
function carve(x0, y0, x1, y1) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) map[y][x] = 0; }
carve(1, 1, 6, 5);    // salle A (départ)
carve(9, 1, 14, 5);   // salle B
carve(7, 2, 8, 4);    // couloir A <-> B
carve(1, 8, 14, 11);  // grand hall
carve(3, 7, 3, 7);    // puits vers le hall (porte en (3,6))
carve(11, 7, 11, 7);  // puits vers le hall (porte en (11,6))
carve(12, 13, 14, 14); // caveau
map[3][7] = 2;   // porte couloir (x=7, y=3, entre A et B)
map[6][3] = 2;   // porte A -> hall (x=3, y=6)
map[6][11] = 2;  // porte B -> hall (x=11, y=6)
map[12][13] = 2; // porte hall -> caveau (x=13, y=12)
map[9][5] = 1;  // piliers dans le hall
map[9][10] = 1;

// BFS depuis le départ (les portes sont franchissables pour la validation)
function bfs(sx, sy) {
  const seen = new Set([sx + ',' + sy]);
  const q = [[sx, sy]];
  while (q.length) {
    const [x, y] = q.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = nx + ',' + ny;
      if (nx < 0 || ny < 0 || nx >= MW || ny >= MH || seen.has(k)) continue;
      if (map[ny][nx] === 1) continue;
      seen.add(k); q.push([nx, ny]);
    }
  }
  return seen;
}
const reach = bfs(3, 3);
let bad = 0;
for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++)
  if (map[y][x] !== 1 && !reach.has(x + ',' + y)) { console.error('cellule inaccessible:', x, y); bad++; }
if (bad) { console.error(bad + ' cellules inaccessibles — carte invalide'); process.exit(1); }
console.log('carte OK, cellules marchables atteignables:', reach.size);

// ---------------------------------------------------------------------------
// Script d'image de la frame « game » : le raycaster complet.
// (pas de backticks ni de ${ ici : le code est embarqué tel quel dans le JSON)
// ---------------------------------------------------------------------------
const gameScript = `
// Dungeon Crawler 2,5D façon Dungeon Master — raycaster DDA texturé.
if (!window.__DM__) {
window.__DM__ = 1;
(function () {
  var W = 1280, H = 720, VIEW_H = H - 150, FOV = Math.PI / 3;
  var cv = null, ctx = null;
  function ensure() {
    if (cv && cv.parentNode) return;
    cv = document.createElement('canvas'); cv.id = 'dm-canvas';
    cv.width = W; cv.height = H;
    cv.style.cssText = 'position:absolute;left:0;top:0;z-index:9999;pointer-events:none;';
    (document.getElementById('stage-container') || document.body).appendChild(cv);
    ctx = cv.getContext('2d');
  }
  function hide() { if (cv && cv.parentNode) { try { cv.parentNode.removeChild(cv); } catch (e) {} } }

  var MAP = ${JSON.stringify(map)};
  var MW = MAP[0].length, MH = MAP.length;
  var doors = {};
  for (var y = 0; y < MH; y++) for (var x = 0; x < MW; x++)
    if (MAP[y][x] === 2) doors[x + ',' + y] = { x: x, y: y, open: 0, target: 0 };
  function doorAt(mx, my) { return doors[mx + ',' + my]; }
  function solid(x, y) {
    var mx = Math.floor(x), my = Math.floor(y);
    if (mx < 0 || my < 0 || mx >= MW || my >= MH) return true;
    var v = MAP[my][mx];
    if (v === 1) return true;
    if (v === 2) { var d = doorAt(mx, my); return !d || d.open < 1; }
    return false;
  }
  function hit(x, y) { var r = 0.18; return solid(x + r, y) || solid(x - r, y) || solid(x, y + r) || solid(x, y - r); }

  var px = 3.5, py = 3.5, pa = 0;          // joueur (tuiles, angle en rad)
  var hp = 100, dead = false, potions = 2, keysN = 0, kills = 0;
  var msg = 'Bienvenue dans le donjon.', msgT = 6;
  var monsters = [
    { x: 12.5, y: 3.5, hp: 2, alive: true, flash: 0, cd: 0 },
    { x: 5.5,  y: 10.5, hp: 2, alive: true, flash: 0, cd: 0 },
    { x: 9.5,  y: 9.5,  hp: 3, alive: true, flash: 0, cd: 0 }
  ];

  function hash(n) { var s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }
  function makeWallTex() {
    var t = document.createElement('canvas'); t.width = 64; t.height = 64;
    var g = t.getContext('2d');
    g.fillStyle = '#6f6f7d'; g.fillRect(0, 0, 64, 64);
    for (var row = 0; row < 4; row++) {
      var off = (row % 2) * 16;
      for (var col = -1; col < 3; col++) {
        var v = hash(row * 7 + col * 13 + 3);
        g.fillStyle = 'rgb(' + Math.floor(100 + v * 30) + ',' + Math.floor(100 + v * 28) + ',' + Math.floor(112 + v * 30) + ')';
        g.fillRect(col * 32 + off + 1, row * 16 + 1, 30, 14);
      }
    }
    g.fillStyle = 'rgba(0,0,0,0.28)';
    for (var i = 0; i < 40; i++) g.fillRect(Math.floor(hash(i) * 63), Math.floor(hash(i + 50) * 63), 2, 2);
    return t;
  }
  function makeDoorTex() {
    var t = document.createElement('canvas'); t.width = 64; t.height = 64;
    var g = t.getContext('2d');
    g.fillStyle = '#5a3d22'; g.fillRect(0, 0, 64, 64);
    for (var p = 0; p < 4; p++) {
      var v = hash(p * 3 + 11);
      g.fillStyle = 'rgb(' + Math.floor(80 + v * 30) + ',' + Math.floor(55 + v * 20) + ',' + Math.floor(30 + v * 12) + ')';
      g.fillRect(p * 16 + 1, 0, 14, 64);
    }
    g.fillStyle = '#2e2e33'; g.fillRect(0, 10, 64, 6); g.fillRect(0, 48, 64, 6);
    g.fillStyle = '#c9a227'; g.fillRect(50, 30, 6, 10);
    return t;
  }
  function makeGoblin() {
    var t = document.createElement('canvas'); t.width = 64; t.height = 64;
    var g = t.getContext('2d');
    g.fillStyle = '#3f7a2e'; g.beginPath(); g.ellipse(32, 40, 16, 18, 0, 0, 7); g.fill();
    g.fillStyle = '#4c8f38'; g.beginPath(); g.arc(32, 20, 12, 0, 7); g.fill();
    g.fillStyle = '#ff3b30'; g.fillRect(26, 17, 5, 5); g.fillRect(34, 17, 5, 5);
    g.fillStyle = '#274d1c'; g.fillRect(22, 34, 6, 14); g.fillRect(36, 34, 6, 14);
    g.fillStyle = '#2c5a20'; g.fillRect(24, 56, 7, 8); g.fillRect(33, 56, 7, 8);
    g.fillStyle = '#111'; g.fillRect(28, 24, 9, 3);
    return t;
  }
  var wallTex = makeWallTex(), doorTex = makeDoorTex(), goblinTex = makeGoblin();
  var vig = document.createElement('canvas'); vig.width = W; vig.height = H;
  (function () {
    var g = vig.getContext('2d');
    var r = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.8);
    r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = r; g.fillRect(0, 0, W, H);
  })();

  var keys = {};
  window.addEventListener('keydown', function (e) {
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    var k = e.key.toLowerCase(); keys[k] = true;
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].indexOf(k) >= 0) e.preventDefault();
    if (k === 'e') useDoor();
  });
  window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
  window.addEventListener('mousedown', function (e) {
    if (!cv || Scene.currentFrame !== 1) return;
    var r = cv.getBoundingClientRect();
    var cx = (e.clientX - r.left) * (W / r.width), cy = (e.clientY - r.top) * (H / r.height);
    if (cy >= VIEW_H) { hudClick(cx, cy); return; }
    attack();
  });

  function frontDoor() {
    for (var d = 0.9; d <= 2.3; d += 0.3) {
      var c = { x: Math.floor(px + Math.cos(pa) * d), y: Math.floor(py + Math.sin(pa) * d) };
      var dd = doorAt(c.x, c.y);
      if (dd) return dd;
    }
    return null;
  }
  function useDoor() {
    var d = frontDoor();
    if (d && d.open < 1) { d.target = 1; msg = "La porte s'ouvre..."; msgT = 2; blip(220, 0.08); }
  }
  function attack() {
    if (dead) return;
    var best = null, bd = 2.4;
    for (var i = 0; i < monsters.length; i++) {
      var m = monsters[i]; if (!m.alive) continue;
      var dx = m.x - px, dy = m.y - py, d = Math.sqrt(dx * dx + dy * dy);
      var aa = Math.atan2(dy, dx) - pa;
      while (aa > Math.PI) aa -= 2 * Math.PI; while (aa < -Math.PI) aa += 2 * Math.PI;
      if (Math.abs(aa) < 0.28 && d < bd) { bd = d; best = m; }
    }
    if (best) {
      best.hp--; best.flash = 0.25; blip(90, 0.1);
      if (best.hp <= 0) { best.alive = false; kills++; msg = 'Monstre vaincu ! (' + kills + '/3)'; msgT = 3; }
      else { msg = 'Hit !'; msgT = 1.5; }
      return;
    }
    var d = frontDoor();
    if (d && d.open < 1) { useDoor(); return; }
    msg = 'Rien...'; msgT = 1;
  }
  function hudSlots() {
    var x0 = W - 4 * 64 - 16, y0 = H - 150 + 46;
    return [
      { x: x0,       y: y0, type: 'weapon', label: 'Epee de fer' },
      { x: x0 + 64,  y: y0, type: 'potion', label: 'Potion x' + potions },
      { x: x0 + 128, y: y0, type: 'key',    label: 'Cle x' + keysN },
      { x: x0 + 192, y: y0, type: 'food',   label: 'Pain' }
    ];
  }
  function hudClick(cx, cy) {
    var s = hudSlots();
    for (var i = 0; i < s.length; i++) {
      var r = s[i];
      if (cx >= r.x && cx <= r.x + 56 && cy >= r.y && cy <= r.y + 56) {
        if (r.type === 'potion') {
          if (potions > 0 && hp < 100 && !dead) { potions--; hp = Math.min(100, hp + 30); msg = 'Potion bue (+30 PV)'; msgT = 2.5; blip(440, 0.12); }
          else { msg = potions > 0 ? 'PV deja au max.' : 'Plus de potion.'; msgT = 1.5; }
        } else { msg = r.label; msgT = 1.5; }
        return;
      }
    }
  }
  var AC = null;
  function blip(freq, dur) {
    try {
      if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
      var o = AC.createOscillator(), g = AC.createGain();
      o.frequency.value = freq; o.type = 'square';
      g.gain.setValueAtTime(0.06, AC.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, AC.currentTime + dur);
      o.connect(g); g.connect(AC.destination); o.start(); o.stop(AC.currentTime + dur);
    } catch (e) {}
  }
  function los(x0, y0, x1, y1) {
    var dx = x1 - x0, dy = y1 - y0, d = Math.sqrt(dx * dx + dy * dy);
    var steps = Math.ceil(d / 0.05);
    for (var i = 1; i < steps; i++) if (solid(x0 + dx * i / steps, y0 + dy * i / steps)) return false;
    return true;
  }

  function render() {
    var horizon = VIEW_H / 2, i, g;
    g = ctx.createLinearGradient(0, 0, 0, horizon);
    g.addColorStop(0, '#05050a'); g.addColorStop(1, '#1c1c28');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, horizon);
    g = ctx.createLinearGradient(0, horizon, 0, VIEW_H);
    g.addColorStop(0, '#241a10'); g.addColorStop(1, '#4a3826');
    ctx.fillStyle = g; ctx.fillRect(0, horizon, W, VIEW_H - horizon);
    // grille de perspective au sol
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1;
    for (i = 1; i < 10; i++) { var yy = horizon + (VIEW_H - horizon) * Math.pow(i / 10, 2); ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W, yy); ctx.stroke(); }
    for (i = -8; i <= 8; i++) { ctx.beginPath(); ctx.moveTo(W / 2 + i * 40, horizon); ctx.lineTo(W / 2 + i * W / 5, VIEW_H); ctx.stroke(); }

    // murs — DDA + textures (+ z-buffer pour les sprites)
    var cols = Math.floor(W / 2), cw = 2;
    if (!window.__ZBU || window.__ZBU.length !== cols) window.__ZBU = new Float32Array(cols);
    var zbuf = window.__ZBU;
    for (i = 0; i < cols; i++) {
      var ra = pa - FOV / 2 + (i + 0.5) / cols * FOV;
      var dx = Math.cos(ra), dy = Math.sin(ra);
      var mx = Math.floor(px), my = Math.floor(py);
      var ddx = Math.abs(1 / (dx || 1e-9)), ddy = Math.abs(1 / (dy || 1e-9));
      var sx, sy, sdx, sdy, side = 0, dist = 0, hitv = 0;
      if (dx < 0) { sx = -1; sdx = (px - mx) * ddx; } else { sx = 1; sdx = (mx + 1 - px) * ddx; }
      if (dy < 0) { sy = -1; sdy = (py - my) * ddy; } else { sy = 1; sdy = (my + 1 - py) * ddy; }
      for (var s = 0; s < 64; s++) {
        if (sdx < sdy) { dist = sdx; sdx += ddx; mx += sx; side = 0; }
        else { dist = sdy; sdy += ddy; my += sy; side = 1; }
        if (mx < 0 || my < 0 || mx >= MW || my >= MH) { hitv = 1; break; }
        hitv = MAP[my][mx]; if (hitv) break;
      }
      if (!hitv) { zbuf[i] = 64; continue; }
      var corr = dist * Math.cos(ra - pa); if (corr < 0.02) corr = 0.02;
      zbuf[i] = corr;
      var h = VIEW_H / corr, top = horizon - h / 2;
      var wallX = side === 0 ? py + dist * dy : px + dist * dx;
      wallX -= Math.floor(wallX);
      var tex = hitv === 2 ? doorTex : wallTex;
      var d2 = hitv === 2 ? doorAt(mx, my) : null;
      var tx = Math.floor(wallX * 63);
      if (d2 && d2.open > 0) tx = Math.min(63, tx + Math.floor(d2.open * 40));
      if ((side === 0 && dx > 0) || (side === 1 && dy < 0)) tx = 63 - tx;
      ctx.drawImage(tex, tx, 0, 1, 64, i * cw, top, cw + 1, h);
      if (side === 1) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(i * cw, top, cw + 1, h); }
      var fog = Math.min(0.85, corr / 13);
      if (fog > 0) { ctx.fillStyle = 'rgba(0,0,0,' + fog + ')'; ctx.fillRect(i * cw, top, cw + 1, h); }
    }

    // monstres — billboards, du plus loin au plus proche
    var arr = [];
    for (i = 0; i < monsters.length; i++) {
      var m = monsters[i]; if (!m.alive) continue;
      var mdx = m.x - px, mdy = m.y - py, d = Math.sqrt(mdx * mdx + mdy * mdy);
      var aa = Math.atan2(mdy, mdx) - pa;
      while (aa > Math.PI) aa -= 2 * Math.PI; while (aa < -Math.PI) aa += 2 * Math.PI;
      if (Math.abs(aa) < FOV / 2 + 0.3) arr.push({ m: m, d: d, aa: aa });
    }
    arr.sort(function (a, b) { return b.d - a.d; });
    for (i = 0; i < arr.length; i++) {
      var o = arr[i];
      var sx2 = W / 2 + (o.aa / (FOV / 2)) * (W / 2);
      var size = VIEW_H / o.d;
      var bot = horizon + 0.5 * VIEW_H / o.d, top2 = bot - size;
      // par tranches verticales, coupées par le z-buffer (pas à travers les murs)
      var perp = o.d * Math.cos(o.aa);
      var NS = 12;
      for (var sl = 0; sl < NS; sl++) {
        var f0 = sl / NS, f1 = (sl + 1) / NS;
        var col = Math.max(0, Math.min(cols - 1, Math.floor((sx2 - size / 2 + size * (f0 + f1) / 2) / cw)));
        if (perp > zbuf[col] + 0.05) continue;
        ctx.drawImage(goblinTex, 64 * f0, 0, 64 / NS, 64, sx2 - size / 2 + size * f0, top2, size / NS + 1, size);
        if (o.m.flash > 0) { ctx.fillStyle = 'rgba(255,0,0,' + Math.min(0.7, o.m.flash * 3) + ')'; ctx.fillRect(sx2 - size / 2 + size * f0, top2, size / NS + 1, size); }
        var fog2 = Math.min(0.85, o.d / 13);
        if (fog2 > 0) { ctx.fillStyle = 'rgba(0,0,0,' + fog2 + ')'; ctx.fillRect(sx2 - size / 2 + size * f0, top2, size / NS + 1, size); }
      }
    }

    ctx.drawImage(vig, 0, 0);
    // viseur
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 8, VIEW_H / 2); ctx.lineTo(W / 2 + 8, VIEW_H / 2);
    ctx.moveTo(W / 2, VIEW_H / 2 - 8); ctx.lineTo(W / 2, VIEW_H / 2 + 8);
    ctx.stroke();
    drawHUD();
  }

  function drawHUD() {
    var hy = VIEW_H;
    ctx.fillStyle = '#14100c'; ctx.fillRect(0, hy, W, H - hy);
    ctx.fillStyle = '#c9a227'; ctx.fillRect(0, hy, W, 3);
    // vie
    ctx.fillStyle = '#e8e0d0'; ctx.font = 'bold 20px Arial'; ctx.textAlign = 'left';
    ctx.fillText('VIE', 24, hy + 36);
    ctx.fillStyle = '#3a2a20'; ctx.fillRect(24, hy + 48, 260, 22);
    ctx.fillStyle = hp > 30 ? '#c0392b' : '#ff0000';
    ctx.fillRect(24, hy + 48, 260 * Math.max(0, hp) / 100, 22);
    ctx.strokeStyle = '#c9a227'; ctx.strokeRect(24, hy + 48, 260, 22);
    ctx.fillStyle = '#e8e0d0'; ctx.fillText(Math.max(0, Math.round(hp)) + ' / 100  —  monstres vaincus: ' + kills + '/3', 24, hy + 96);
    // message
    ctx.textAlign = 'center'; ctx.fillStyle = '#e8c860'; ctx.font = '22px Arial';
    if (msgT > 0) ctx.fillText(msg, W / 2, hy + 60);
    ctx.fillStyle = 'rgba(232,224,208,0.55)'; ctx.font = '14px Arial';
    ctx.fillText('Z/S avancer · Q/D tourner · E porte · clic attaquer · potion = clic sur le HUD', W / 2, hy + 96);
    // inventaire
    var s = hudSlots();
    for (var i = 0; i < s.length; i++) {
      var r = s[i];
      ctx.fillStyle = '#241c12'; ctx.fillRect(r.x, r.y, 56, 56);
      ctx.strokeStyle = '#6b5a3a'; ctx.strokeRect(r.x, r.y, 56, 56);
      if (r.type === 'weapon') {
        ctx.fillStyle = '#b8c0cc'; ctx.fillRect(r.x + 26, r.y + 6, 6, 34);
        ctx.fillStyle = '#6b4a2a'; ctx.fillRect(r.x + 18, r.y + 40, 22, 5);
        ctx.fillStyle = '#c9a227'; ctx.fillRect(r.x + 24, r.y + 46, 10, 6);
      } else if (r.type === 'potion') {
        ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(r.x + 28, r.y + 34, 12, 0, 7); ctx.fill();
        ctx.fillStyle = '#e8e0d0'; ctx.fillRect(r.x + 25, r.y + 12, 6, 10);
        ctx.fillStyle = '#fff'; ctx.font = 'bold 16px Arial'; ctx.textAlign = 'center'; ctx.fillText('' + potions, r.x + 44, r.y + 50);
      } else if (r.type === 'key') {
        ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(r.x + 22, r.y + 24, 9, 0, 7); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(r.x + 28, r.y + 30); ctx.lineTo(r.x + 42, r.y + 46); ctx.stroke();
        ctx.fillText('' + keysN, r.x + 44, r.y + 50);
      } else {
        ctx.fillStyle = '#a5763a'; ctx.beginPath(); ctx.ellipse(r.x + 28, r.y + 32, 14, 10, 0, 0, 7); ctx.fill();
      }
    }
    ctx.textAlign = 'left';
  }

  var last = performance.now();
  Scene.onEnterFrame(function () {
    if (Scene.currentFrame !== 1) { hide(); return; }
    ensure();
    var now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (keys['q'] || keys['arrowleft']) pa -= 2.6 * dt;
    if (keys['d'] || keys['arrowright']) pa += 2.6 * dt;
    var sp = 2.8, mv = 0;
    if (keys['z'] || keys['w'] || keys['arrowup']) mv += 1;
    if (keys['s'] || keys['arrowdown']) mv -= 1;
    if (mv && !dead) {
      var dx = Math.cos(pa) * sp * mv * dt, dy = Math.sin(pa) * sp * mv * dt;
      if (!hit(px + dx, py)) px += dx;
      if (!hit(px, py + dy)) py += dy;
    }
    for (var k in doors) { var d = doors[k]; if (d.target > d.open) { d.open = Math.min(1, d.open + dt * 1.6); } }
    for (var i = 0; i < monsters.length; i++) {
      var m = monsters[i]; if (!m.alive) continue;
      m.flash = Math.max(0, m.flash - dt);
      var dx = m.x - px, dy = m.y - py, d = Math.sqrt(dx * dx + dy * dy);
      if (!dead && d < 7 && los(px, py, m.x, m.y)) {
        var step = 0.9 * dt / (d || 0.01);
        if (!hit(m.x + dx * step, m.y)) m.x += dx * step;
        if (!hit(m.x, m.y + dy * step)) m.y += dy * step;
      }
      if (!dead && d < 0.75) {
        m.cd -= dt;
        if (m.cd <= 0) { hp -= 8; m.cd = 0.9; msg = 'Aie ! -8 PV'; msgT = 1.5; blip(70, 0.15); if (hp <= 0) { hp = 0; dead = true; msg = 'Vous etes mort... rechargez la page.'; msgT = 9999; } }
      }
    }
    if (msgT > 0 && msgT < 9000) msgT -= dt;
    render();
  });
})();
}
`;

// ---------------------------------------------------------------------------
// Script de scène « Lancer » : lance la lecture, épingle la frame titre tant
// que le joueur n'a pas cliqué sur « jouer ».
// ---------------------------------------------------------------------------
const lancerScript = `
Scene.play();
var __go = false;
Scene.onEnterFrame(function () {
  var want = __go ? 1 : 0;
  if (Scene.currentFrame !== want) Scene.currentFrame = want;
});
function __start() { if (!__go) { __go = true; Scene.gotoAndPlay('game'); } }
Scene.onClick('jouer', __start);
Scene.onKeyDown(function () { if (Scene.currentFrame === 0) __start(); });
// Secours éditeur : clic réel sur le bouton JOUER (bouton en 490,500 -> 790,570)
window.addEventListener('mousedown', function (e) {
  if (__go || Scene.currentFrame !== 0) return;
  var c = document.querySelector('#stage-container canvas');
  if (!c) return;
  var r = c.getBoundingClientRect();
  var x = (e.clientX - r.left) / r.width * Scene.width;
  var y = (e.clientY - r.top) / r.height * Scene.height;
  if (x >= 490 && x <= 790 && y >= 500 && y <= 570) __start();
});
`;

// ---------------------------------------------------------------------------
// Assemblage du document TweenJS (schéma src/core/model.js).
// ---------------------------------------------------------------------------
function text(id, x, y, w, h, str, size, fill, align = 'center') {
  return {
    kind: 'shape', id, name: '', shapeType: 'text',
    x, y, width: w, height: h, points: [],
    rotation: 0, scaleX: 1, scaleY: 1, opacity: 1,
    fill, stroke: 'transparent', strokeWidth: 0, closed: false,
    text: str, fontSize: size, fontFamily: 'Arial', align, lineHeight: 1.2,
    skeletonId: null, boneId: null,
  };
}
function rect(id, x, y, w, h, fill, stroke = 'transparent', strokeWidth = 0, name = '') {
  return {
    kind: 'shape', id, name, shapeType: 'rect',
    x, y, width: w, height: h, points: [],
    rotation: 0, scaleX: 1, scaleY: 1, opacity: 1,
    fill, stroke, strokeWidth, closed: false,
    text: '', fontSize: 24, fontFamily: 'Arial', align: 'center', lineHeight: 1.2,
    skeletonId: null, boneId: null,
  };
}

const titleElements = [
  rect('shape1', 0, 0, 1280, 720, '#0d0d16'),
  text('shape2', 90, 120, 1100, 110, 'D U N G E O N', 96, '#c9a227'),
  text('shape3', 90, 250, 1100, 50, 'Démo 2,5D façon Dungeon Master (1987) — propulsée par TweenJS', 26, '#e8e0d0'),
  text('shape4', 90, 340, 1100, 90,
    "Dans l'app : onglet Scripts → Exécuter « Lancer », puis cliquez JOUER.\n" +
    'Export HTML autonome : tout se lance tout seul, cliquez JOUER.', 20, '#9a917f'),
  rect('shape5', 490, 500, 300, 70, '#5a3d22', '#c9a227', 3, 'jouer'),
  text('shape6', 490, 516, 300, 40, '▶ JOUER', 30, '#ffe9b0'),
  text('shape7', 90, 620, 1100, 60,
    'Z/S : avancer/reculer · Q/D : tourner · E : ouvrir une porte · clic : attaquer\n' +
    'Vainquez les 3 monstres du donjon. Bonne chance, aventurier.', 18, '#6f6759'),
];

const doc = {
  id: 'doc1',
  name: 'Dungeon Crawler 2,5D — démo façon Dungeon Master',
  width: 1280,
  height: 720,
  frameRate: 24,
  backgroundColor: '#0d0d16',
  frameCount: 2,
  layers: [
    {
      id: 'layer1', name: 'pages', visible: true, locked: false,
      keyframes: [
        { index: 0, elements: titleElements, tween: null, script: '// écran titre — navigation gérée par le script de scène « Lancer »' },
        { index: 1, elements: [], tween: null, script: gameScript },
      ],
    },
  ],
  symbols: {},
  frameLabels: { 0: 'title', 1: 'game' },
  assets: {},
  scripts: [{ id: 'script1', name: 'Lancer', code: lancerScript }],
};

const out = fileURLToPath(new URL('./DM_dungeon_25d.test.json', import.meta.url));
writeFileSync(out, JSON.stringify(doc, null, 2));
console.log('écrit :', out, (JSON.stringify(doc).length / 1024).toFixed(1) + ' Ko');
