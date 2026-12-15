// Export vidéo WebM : enregistre la LECTURE réelle de l'éditeur (boucle loop de
// main.js, donc caméra, tweens, scripts d'image, clips imbriqués...) via
// MediaRecorder sur un canvas 2D alimenté par stage.toCanvas(), puis télécharge
// un .webm.
//
// v2 (06/12/2026) : options réglables — bitrate (Mbps), résolution (scale ou
// dimensions explicites), boucle N passes (la timeline est relue N fois,
// utile pour les animations en boucle parfaite ou moyenner le bruit).
//
// v1 : vidéo seule (pas de piste audio — les sons de la timeline sont joués
// pendant l'enregistrement mais non muxés ; voir TODO v2).
//
// La partie "choix du mimeType" est pure (testable Node) ; recordVideoWebM
// reçoit state + stage + notify en paramètres (testable avec des stubs DOM).
import { getContextFrameCount } from '../core/model.js';
import { downloadBlobFile } from '../util/download.js';

// Premier conteneur WebM supporté (vp9 > vp8 > webm nu). Retourne null si rien.
export function pickWebMMimeType(isTypeSupported) {
  const supported = isTypeSupported || ((m) => (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)));
  for (const m of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) {
    try { if (supported(m)) return m; } catch (e) { /* isTypeSupported peut throw sur un mime invalide */ }
  }
  return null;
}

// Enregistre la lecture et retourne le Blob webm.
// - state : état éditeur (currentFrame remis à 0, playing forcé, restauré après)
// - stage : stage Konva (stage.toCanvas() fournit l'image de la scène, zoom/caméra inclus)
// - opts :
//     onProgress(count, totalFrames)  — totalFrames = fc * passes
//     notify(state)                   — appelé après chaque mutation d'état
//     videoBitsPerSecond (défaut 8_000_000)
//     width, height  (défaut = doc.width/height) — résolution de la vidéo
//     passes (défaut 1, min 1)        — nombre de boucles complètes frame 0 → fc-1
//     includeAudio (défaut false)     — muxer la piste audio de la timeline dans le WebM
// La durée de la vidéo = fc * passes / frameRate (pilotée par la boucle de lecture
// en temps réel) ; on ne dessine le canvas d'enregistrement que quand la frame
// affichée change, donc une frame vidéo par frame du document.
export async function recordVideoWebM(state, stage, { onProgress = () => {}, notify = () => {}, videoBitsPerSecond = 8_000_000, width, height, passes = 1, includeAudio = false } = {}) {
  if (typeof MediaRecorder === 'undefined') throw new Error('MediaRecorder non disponible dans ce navigateur');
  const mime = pickWebMMimeType();
  if (!mime) throw new Error('Aucun conteneur WebM supporté par ce navigateur (vp9/vp8)');

  const fc = Math.max(1, getContextFrameCount(state.doc, state.editPath) | 0);
  const fps = Math.max(1, state.doc.frameRate | 0);
  const frameMs = 1000 / fps;
  const nPasses = Math.max(1, Math.min(50, passes | 0)); // borné [1, 50]
  const totalFrames = fc * nPasses;

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width || state.doc.width || 1));
  canvas.height = Math.max(1, Math.round(height || state.doc.height || 1));
  const ctx = canvas.getContext('2d');
  const videoStream = canvas.captureStream(); // capture à chaque changement du canvas

  // v3 : piste audio muxée. On crée un AudioContext + MediaStreamDestination :
  // main.js route les sons de la timeline via state.videoAudioCtx pendant
  // l'enregistrement, et on combine les 2 pistes dans le MediaRecorder.
  let audioCtx = null;
  let mediaDest = null;
  let combinedStream = videoStream;
  if (includeAudio && typeof AudioContext !== 'undefined') {
    try {
      audioCtx = new AudioContext();
      mediaDest = audioCtx.createMediaStreamDestination();
      combinedStream = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...mediaDest.stream.getAudioTracks(),
      ]);
      // Exposé sur state pour que main.js y route playFrameSounds
      state.videoAudioCtx = audioCtx;
      state.videoMediaDest = mediaDest;
    } catch (e) {
      // AudioContext indisponible : on exporte en muet (pas de crash)
      audioCtx = null;
      mediaDest = null;
      combinedStream = videoStream;
    }
  }

  const rec = new MediaRecorder(combinedStream, { mimeType: mime, videoBitsPerSecond: Math.max(100_000, videoBitsPerSecond | 0) });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise((res) => { rec.onstop = res; });

  const wasPlaying = state.playing;
  const startFrame = state.currentFrame;
  state.currentFrame = 0;
  state.playing = true;
  notify(state);

  const maxMs = totalFrames * frameMs * 3 + 5000; // garde-fou : 3x la durée normale + marge
  const t0 = performance.now();
  let drawn = -1;   // dernière frame du doc dessinée sur le canvas d'enregistrement
  let count = 0;    // nombre de frames distinctes dessinées
  rec.start(200);   // timeslice 200 ms : les chunks arrivent au fil de l'eau

  try {
    await new Promise((resolve) => {
      const watch = () => {
        const f = state.currentFrame | 0;
        if (f !== drawn) {
          drawn = f;
          count++;
          // stage.toCanvas() composite tous les layers (zoom + caméra inclus)
          ctx.drawImage(stage.toCanvas(), 0, 0, canvas.width, canvas.height);
          onProgress(Math.min(count, totalFrames), totalFrames);
        }
        const finished = count >= totalFrames || !state.playing; // un script a peut-être fait Scene.stop()
        const timedOut = performance.now() - t0 > maxMs;
        if (finished || timedOut) {
          state.playing = false;
          notify(state);
          try { rec.stop(); } catch (e) { /* déjà arrêté */ }
          resolve();
          return;
        }
        setTimeout(() => requestAnimationFrame(watch), 4);
      };
      requestAnimationFrame(watch);
    });
    await stopped;
  } finally {
    // Restaure l'état de lecture d'avant l'export + nettoie l'audio
    state.playing = wasPlaying;
    state.currentFrame = startFrame;
    delete state.videoAudioCtx;
    delete state.videoMediaDest;
    notify(state);
    try { videoStream.getTracks().forEach((t) => t.stop()); } catch (e) { /* stream déjà mort */ }
    if (audioCtx) { try { audioCtx.close(); } catch (e) { /* déjà fermé */ } }
  }

  if (!chunks.length) throw new Error("Aucun donnée vidéo reçue du MediaRecorder");
  return new Blob(chunks, { type: 'video/webm' });
}

function safeName(name) {
  return (name || 'document').replace(/[^a-z0-9_\-]+/gi, '_');
}

// Enregistre puis télécharge <nom du doc>.webm. Curseur "wait" pendant l'export.
export async function downloadVideoWebM(state, stage, opts = {}) {
  const notify = opts.notify || (() => {});
  const prevCursor = document.body.style.cursor;
  document.body.style.cursor = 'wait';
  try {
    const blob = await recordVideoWebM(state, stage, opts);
    downloadBlobFile(blob, safeName(state.doc.name) + '.webm');
    return blob;
  } finally {
    document.body.style.cursor = prevCursor;
  }
}
