// Boîte « Scène courante » : liste tous les éléments de la scène (ou du
// symbole en cours d'édition) dans un accordéon par calque. Clic sur un
// élément -> sélection de l'objet dans la scène (selectedElementIds + notify).
// Rendue en bas des panneaux Bibliothèque / Scripts / Propriétés.
import { getContextLayers, getActiveKeyframe } from '../core/model.js';
import { notify } from '../state.js';

// État ouvert/fermé des accordéons, mémorisé par id de calque (session only).
const openLayers = new Set();

function elementLabel(el) {
  const type = el.kind === 'shape' ? el.shapeType : el.kind;
  return (el.name ? el.name + '  ' : '') + '(' + type + ' ' + el.id + ')';
}

export function renderSceneTree(host, state) {
  const box = document.createElement('div');
  box.className = 'scene-tree';

  const title = document.createElement('div');
  title.className = 'scene-tree-title';
  const layers = getContextLayers(state.doc, state.editPath);
  const inSymbol = state.editPath.length > 0;
  title.textContent = (inSymbol ? 'Symbole en édition' : 'Scène courante') +
    ' — ' + layers.length + ' calque' + (layers.length > 1 ? 's' : '');
  box.appendChild(title);

  for (const layer of layers) {
    const kf = getActiveKeyframe(layer, state.currentFrame);
    const els = kf ? kf.elements : [];

    const det = document.createElement('details');
    det.className = 'st-layer';
    if (openLayers.has(layer.id)) det.open = true;
    det.addEventListener('toggle', () => {
      if (det.open) openLayers.add(layer.id); else openLayers.delete(layer.id);
    });

    const sum = document.createElement('summary');
    sum.className = 'st-layer-name' + (layer.id === state.selectedLayerId ? ' active' : '');
    sum.textContent = layer.name + ' (' + els.length + ')';
    det.appendChild(sum);

    if (!els.length) {
      const empty = document.createElement('div');
      empty.className = 'st-el empty';
      empty.textContent = '(vide à l\'image ' + (state.currentFrame + 1) + ')';
      det.appendChild(empty);
    }
    for (const el of els) {
      const row = document.createElement('div');
      row.className = 'st-el' + (state.selectedElementIds.includes(el.id) ? ' selected' : '');
      row.textContent = elementLabel(el);
      row.title = 'Cliquer pour sélectionner dans la scène';
      row.addEventListener('click', () => {
        state.selectedLayerId = layer.id;
        state.selectedElementIds = [el.id];
        notify(state);
      });
      det.appendChild(row);
    }
    box.appendChild(det);
  }
  host.appendChild(box);
}
