// Boîte de dialogue modale pour régler l'export vidéo WebM avant lancement :
// bitrate (Mbps), résolution (presets ou dimensions explicites), nombre de
// passes (boucles complètes de la timeline).
// Retourne une Promise<{videoBitsPerSecond, width, height, passes} | null>
// (null = annulé).

const RES_PRESETS = [
  { label: 'Natif (taille du document)', scale: 1 },
  { label: 'HD 1280×720', w: 1280, h: 720 },
  { label: 'Full HD 1920×1080', w: 1920, h: 1080 },
  { label: '480p 854×480', w: 854, h: 480 },
  { label: 'Moitié (50 %)', scale: 0.5 },
  { label: 'Double (200 %)', scale: 2 },
  { label: 'Personnalisé…', custom: true },
];

export function showVideoExportDialog(doc, prefs = {}) {
  return new Promise((resolve) => {
    const natW = Math.max(1, doc.width | 0);
    const natH = Math.max(1, doc.height | 0);

    const overlay = document.createElement('div');
    overlay.className = 'vex-overlay';
    overlay.innerHTML = `
      <div class="vex-dialog" role="dialog" aria-modal="true" aria-label="Exporter vidéo WebM">
        <div class="vex-title">Exporter vidéo WebM</div>
        <div class="vex-body">
          <label class="vex-row">
            <span>Bitrate</span>
            <span class="vex-inline">
              <input type="number" class="vex-bitrate" min="1" max="100" step="1" value="${prefs.bitrateMbps ?? 8}">
              <span class="vex-unit">Mbps</span>
            </span>
          </label>
          <label class="vex-row">
            <span>Résolution</span>
            <select class="vex-res">
              ${RES_PRESETS.map((p, i) => `<option value="${i}">${p.label}${p.scale ? ` (${Math.round(natW * p.scale)}×${Math.round(natH * p.scale)})` : p.w ? ` (${p.w}×${p.h})` : ''}</option>`).join('')}
            </select>
          </label>
          <div class="vex-row vex-custom" style="display:none">
            <span>Largeur × Hauteur</span>
            <span class="vex-inline">
              <input type="number" class="vex-cw" min="16" max="7680" step="2" value="${natW}">
              <span class="vex-unit">×</span>
              <input type="number" class="vex-ch" min="16" max="4320" step="2" value="${natH}">
              <span class="vex-unit">px</span>
            </span>
          </div>
          <label class="vex-row">
            <span>Passes (boucles)</span>
            <span class="vex-inline">
              <input type="number" class="vex-passes" min="1" max="10" step="1" value="${prefs.passes ?? 1}">
              <span class="vex-unit">× la timeline</span>
            </span>
          </label>
          <label class="vex-row vex-audio-row">
            <span>Inclure l'audio</span>
            <span class="vex-inline">
              <input type="checkbox" class="vex-audio" ${prefs.includeAudio ? 'checked' : ''}>
              <span class="vex-unit">piste sonore de la timeline dans le WebM</span>
            </span>
          </label>
          <div class="vex-info">Durée estimée : <span class="vex-duration"></span></div>
        </div>
        <div class="vex-actions">
          <button class="vex-btn vex-cancel">Annuler</button>
          <button class="vex-btn vex-ok">Exporter</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);

    const bitrateEl = overlay.querySelector('.vex-bitrate');
    const resEl = overlay.querySelector('.vex-res');
    const customRow = overlay.querySelector('.vex-custom');
    const cwEl = overlay.querySelector('.vex-cw');
    const chEl = overlay.querySelector('.vex-ch');
    const passesEl = overlay.querySelector('.vex-passes');
    const audioEl = overlay.querySelector('.vex-audio');
    const durEl = overlay.querySelector('.vex-duration');
    const okBtn = overlay.querySelector('.vex-ok');
    const cancelBtn = overlay.querySelector('.vex-cancel');

    // Pré-sélectionne le preset préféré (dernier utilisé) ou natif
    resEl.value = String(prefs.resPreset ?? 0);

    function updateCustomVisibility() {
      const p = RES_PRESETS[Number(resEl.value)];
      customRow.style.display = (p && p.custom) ? '' : 'none';
    }
    function updateDuration() {
      const fc = Math.max(1, doc.frameCount | 0);
      const fps = Math.max(1, doc.frameRate | 0);
      const passes = Math.max(1, Math.min(10, passesEl.value | 0));
      const secs = (fc * passes) / fps;
      durEl.textContent = secs < 60 ? secs.toFixed(1) + ' s' : Math.floor(secs / 60) + ' min ' + Math.round(secs % 60) + ' s';
    }
    resEl.addEventListener('change', () => { updateCustomVisibility(); });
    passesEl.addEventListener('input', updateDuration);
    updateCustomVisibility();
    updateDuration();

    function close(result) {
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      resolve(result);
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); close(null); }
      if (e.key === 'Enter' && document.activeElement !== cancelBtn) { e.preventDefault(); e.stopPropagation(); doOk(); }
    }
    function doOk() {
      const bitrateMbps = Math.max(1, Math.min(100, bitrateEl.value | 0));
      const passes = Math.max(1, Math.min(10, passesEl.value | 0));
      const p = RES_PRESETS[Number(resEl.value)];
      let width, height;
      if (p.custom) {
        width = Math.max(16, cwEl.value | 0);
        height = Math.max(16, chEl.value | 0);
      } else if (p.w) {
        width = p.w; height = p.h;
      } else {
        width = Math.max(1, Math.round(natW * p.scale));
        height = Math.max(1, Math.round(natH * p.scale));
      }
      close({ videoBitsPerSecond: bitrateMbps * 1_000_000, width, height, passes, includeAudio: audioEl.checked, resPreset: Number(resEl.value), bitrateMbps });
    }
    document.addEventListener('keydown', onKey, true);
    okBtn.addEventListener('click', doOk);
    cancelBtn.addEventListener('click', () => close(null));
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(null); });
    bitrateEl.focus();
    bitrateEl.select();
  });
}
