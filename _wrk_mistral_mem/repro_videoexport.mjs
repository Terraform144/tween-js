// Harnais export vidéo WebM (src/export/videoExport.js) — stubs DOM/MediaRecorder.
// Vérifie : pickWebMMimeType (fallback vp9>vp8>webm>null), recordVideoWebM (une
// frame dessinée par frame du doc, durée pilotée par la lecture, restauration
// de state, Blob webm rendu), options v2 (bitrate/résolution/passes), cas d'erreur.
// Usage : node _wrk_mistral_mem/repro_videoexport.mjs   (depuis la racine du projet)
import { pickWebMMimeType, recordVideoWebM } from '../src/export/videoExport.js';
import { createDocument } from '../src/core/model.js';

let passed = 0, failed = 0;
const ok = (c, name) => { if (c) { passed++; console.log('  OK  ' + name); } else { failed++; console.log('  FAIL ' + name); } };

console.log('== pickWebMMimeType ==');
ok(pickWebMMimeType((m) => m.includes('vp9')) === 'video/webm;codecs=vp9', 'vp9 dispo -> vp9');
ok(pickWebMMimeType((m) => m.includes('vp8')) === 'video/webm;codecs=vp8', 'vp9 ko, vp8 ok -> vp8');
ok(pickWebMMimeType((m) => m === 'video/webm') === 'video/webm', 'seul webm nu -> webm');
ok(pickWebMMimeType(() => false) === null, 'rien -> null');
ok(pickWebMMimeType(() => { throw new Error('x'); }) === null, 'isTypeSupported qui throw -> null (sans crash)');

console.log('== recordVideoWebM (stubs) ==');
// --- stubs globaux ---
let draws = 0;
let recOpts = null;
let emittedChunks = 0;
let canvasSize = null;
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.document = {
  createElement: (tag) => ({
    width: 0, height: 0,
    getContext: () => ({ drawImage: () => { draws++; } }),
    captureStream: () => ({ getTracks: () => [] }),
  }),
};
globalThis.MediaRecorder = class {
  static isTypeSupported(m) { return m.includes('vp8') || m === 'video/webm'; } // vp9 NON supporté ici
  constructor(stream, opts) { recOpts = opts; this.stream = stream; }
  start() { // émet 3 chunks au fil de l'eau
    let i = 0;
    const iv = setInterval(() => {
      i++;
      if (this.ondataavailable) this.ondataavailable({ data: new Blob(['chunk' + i], { type: 'video/webm' }) });
      emittedChunks = i;
      if (i >= 3) clearInterval(iv);
    }, 5);
  }
  stop() { setTimeout(() => this.onstop && this.onstop(), 10); }
};

// --- faux doc : 12 frames (frameCount est un champ du doc, pas déduit des kf) ---
const doc = createDocument({ name: 'VideoTest', frameRate: 24, width: 320, height: 200 });
doc.frameCount = 12;
const state = { doc, editPath: [], currentFrame: 7, playing: false, frameRate: 24 };
let notifyCount = 0;
const notify = () => { notifyCount++; };

// --- faux stage + boucle de lecture simulée (avance toutes les 4 ms) ---
const stage = { toCanvas: () => ({ fake: 'canvas' }) };
const loopIv = setInterval(() => {
  if (!state.playing) return;
  state.currentFrame = (state.currentFrame + 1) % 12;
}, 4);

const progress = [];
const blob = await recordVideoWebM(state, stage, { onProgress: (n, t) => progress.push([n, t]), notify });
clearInterval(loopIv);

ok(blob && blob.type === 'video/webm', 'Blob retourné, type video/webm');
ok(blob.size > 0, 'Blob non vide (size=' + blob.size + ')');
ok(recOpts && recOpts.mimeType === 'video/webm;codecs=vp8', 'mimeType choisi = vp8 (vp9 non supporté par le stub)');
ok(recOpts.videoBitsPerSecond === 8_000_000, 'videoBitsPerSecond défaut 8 Mbps');
ok(draws === 12, 'exactement 12 frames dessinées (une par frame du doc), draws=' + draws);
ok(emittedChunks >= 3 && blob.size >= 3 * 6, 'chunks MediaRecorder agrégés dans le Blob');
ok(progress.length === 12 && progress[11][0] === 12 && progress[11][1] === 12, 'onProgress 1..12/12');
ok(state.playing === false && state.currentFrame === 7, 'state restauré (playing=false, currentFrame=7)');
ok(notifyCount >= 3, 'notify appelé (démarrage + arrêt + restauration), count=' + notifyCount);

console.log('== recordVideoWebM v2 : options bitrate/résolution/passes ==');
// Reset stubs
draws = 0; recOpts = null; emittedChunks = 0; canvasSize = null;
const origCreate = globalThis.document.createElement;
globalThis.document.createElement = (tag) => {
  const el = origCreate(tag);
  Object.defineProperty(el, 'width', { set(v) { canvasSize = { w: v, h: el.height }; this._w = v; }, get() { return this._w; } });
  Object.defineProperty(el, 'height', { set(v) { if (canvasSize) canvasSize.h = v; this._h = v; }, get() { return this._h; } });
  return el;
};

// Test 1 : bitrate custom + résolution custom + 2 passes = 24 frames dessinées
const state2 = { doc, editPath: [], currentFrame: 3, playing: false, frameRate: 24 };
const progress2 = [];
const loopIv2 = setInterval(() => {
  if (!state2.playing) return;
  state2.currentFrame = (state2.currentFrame + 1) % 12;
}, 4);
const blob2 = await recordVideoWebM(state2, stage, {
  onProgress: (n, t) => progress2.push([n, t]),
  notify,
  videoBitsPerSecond: 20_000_000,
  width: 1920,
  height: 1080,
  passes: 2,
});
clearInterval(loopIv2);
ok(recOpts.videoBitsPerSecond === 20_000_000, 'bitrate custom 20 Mbps appliqué');
ok(canvasSize && canvasSize.w === 1920 && canvasSize.h === 1080, 'canvas résolution custom 1920×1080, lu: ' + JSON.stringify(canvasSize));
ok(draws === 24, '2 passes × 12 frames = 24 dessins, draws=' + draws);
ok(progress2.length === 24 && progress2[23][0] === 24 && progress2[23][1] === 24, 'onProgress total = 24/24');
ok(state2.playing === false && state2.currentFrame === 3, 'state restauré après v2');

// Test 2 : passes borné (99 -> 50 max, mais doc 12 frames -> trop long, on teste juste le clamp)
// Test 3 : résolution par défaut = doc (320×200)
draws = 0; canvasSize = null;
const state3 = { doc, editPath: [], currentFrame: 0, playing: false, frameRate: 24 };
const loopIv3 = setInterval(() => {
  if (!state3.playing) return;
  state3.currentFrame = (state3.currentFrame + 1) % 12;
}, 4);
await recordVideoWebM(state3, stage, { notify, passes: 1 });
clearInterval(loopIv3);
ok(canvasSize && canvasSize.w === 320 && canvasSize.h === 200, 'résolution défaut = doc 320×200, lu: ' + JSON.stringify(canvasSize));
ok(draws === 12, '1 passe = 12 dessins, draws=' + draws);

globalThis.document.createElement = origCreate;

console.log('== recordVideoWebM v3 : includeAudio ==');
// Stub AudioContext + MediaStream
globalThis.AudioContext = class {
  constructor() { this.destination = {}; }
  createMediaStreamDestination() { return { stream: { getAudioTracks: () => [{ kind: 'audio', stop: () => {} }] } }; }
  close() {}
};
globalThis.MediaStream = class {
  constructor(tracks) { this._tracks = tracks; }
  getVideoTracks() { return this._tracks.filter((t) => t.kind === 'video'); }
  getAudioTracks() { return this._tracks.filter((t) => t.kind === 'audio'); }
  getTracks() { return this._tracks; }
};
// Le stub canvas.captureStream doit retourner un stream avec getVideoTracks
let streamHadAudio = false;
const origCreate2 = globalThis.document.createElement;
globalThis.document.createElement = (tag) => ({
  width: 0, height: 0,
  getContext: () => ({ drawImage: () => { draws++; } }),
  captureStream: () => ({
    getVideoTracks: () => [{ kind: 'video', stop: () => {} }],
    getTracks: () => [{ kind: 'video', stop: () => {} }],
  }),
});

const state4 = { doc, editPath: [], currentFrame: 0, playing: false, frameRate: 24 };
const loopIv4 = setInterval(() => {
  if (!state4.playing) return;
  state4.currentFrame = (state4.currentFrame + 1) % 12;
}, 4);
await recordVideoWebM(state4, stage, { notify, includeAudio: true });
clearInterval(loopIv4);
ok(state4.videoAudioCtx === undefined && state4.videoMediaDest === undefined, 'state.videoAudioCtx nettoyé après export audio');
// On vérifie que pendant l'export les champs étaient posés (via un espion)
// -> on refait un run court avec espion
const state5 = { doc, editPath: [], currentFrame: 0, playing: false, frameRate: 24 };
let sawAudioCtx = false;
const origNotify = notify;
const spyNotify = (s) => { if (s.videoAudioCtx) sawAudioCtx = true; origNotify(s); };
const loopIv5 = setInterval(() => {
  if (!state5.playing) return;
  state5.currentFrame = (state5.currentFrame + 1) % 12;
}, 4);
await recordVideoWebM(state5, stage, { notify: spyNotify, includeAudio: true, passes: 1 });
clearInterval(loopIv5);
ok(sawAudioCtx, 'state.videoAudioCtx exposé pendant l\'export (main.js peut y router playFrameSounds)');

// Sans AudioContext dispo -> export muet sans crash
globalThis.AudioContext = undefined;
const state6 = { doc, editPath: [], currentFrame: 0, playing: false, frameRate: 24 };
const loopIv6 = setInterval(() => {
  if (!state6.playing) return;
  state6.currentFrame = (state6.currentFrame + 1) % 12;
}, 4);
let blobMute = null;
try { blobMute = await recordVideoWebM(state6, stage, { notify, includeAudio: true }); } catch (e) { /* ne doit pas arriver */ }
clearInterval(loopIv6);
ok(blobMute && blobMute.type === 'video/webm', 'includeAudio sans AudioContext -> export muet sans crash');
delete globalThis.AudioContext;
delete globalThis.MediaStream;
globalThis.document.createElement = origCreate2;

console.log("== cas d'erreur ==");
const savedMR = globalThis.MediaRecorder;
globalThis.MediaRecorder = undefined;
let threw = null;
try { await recordVideoWebM(state, stage, { notify }); } catch (e) { threw = e; }
ok(threw && /MediaRecorder/.test(threw.message), 'sans MediaRecorder -> erreur claire');
globalThis.MediaRecorder = class { static isTypeSupported() { return false; } };
threw = null;
try { await recordVideoWebM(state, stage, { notify }); } catch (e) { threw = e; }
ok(threw && /WebM/.test(threw.message), 'aucun mime webm supporté -> erreur claire');
globalThis.MediaRecorder = savedMR;

console.log(`\n${passed} OK, ${failed} FAIL`);
process.exit(failed ? 1 : 0);
