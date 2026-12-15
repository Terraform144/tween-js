import { createDocument, createShape, createBitmap, addAsset, getContextFrameCount, nextId, insertKeyframe, getContextLayers } from './core/model.js';
import { createEditorState, subscribe, notify } from './state.js';
import { createHistory } from './history.js';
import { createStage } from './stage/Stage.js';
import { mountToolbar } from './ui/Toolbar.js';
import { mountTimeline } from './ui/Timeline.js';
import { mountLibraryPanel } from './ui/LibraryPanel.js';
import { mountScriptsPanel } from './ui/ScriptsPanel.js';
import { mountPropertiesPanel } from './ui/PropertiesPanel.js';
import { mountMenuBar } from './ui/MenuBar.js';
import { mountProjectTabs } from './ui/ProjectTabs.js';
import { createSceneRuntime } from './runtime/sceneRuntime.js';
import { downloadVideoWebM } from './export/videoExport.js';
import { showVideoExportDialog } from './ui/videoExportDialog.js';
import { downloadProjectFolder, loadProjectFromDirectory } from './export/projectExport.js';
import { getClipState, clearClipStates } from './runtime/clipStates.js';
import { resolveLayersAtFrame } from './playback/resolve.js';
import { sanitizeOnionSkin } from './core/onionSkin.js';
import { sanitizeGrid } from './core/grid.js';
import { playFrameSounds } from './core/audio.js';
import { getPref, setPref, hasPref } from './util/prefs.js';
import { toggleFullscreen, isElementFullscreen, onFullscreenChange } from './util/fullscreen.js';
import { ICONS } from './ui/icons.js';
import { isNarrowViewport, isTouchLike, isPhoneSize, isLargeScreen } from './util/responsive.js';

const doc = createDocument({ name: 'Sans titre' });

const state = createEditorState(doc);

// Peau d'oignon : réglage d'interface global (pas par projet), persisté.
state.onionSkin = sanitizeOnionSkin(getPref('onionSkin', state.onionSkin));
// Grille + snap + règles : idem.
state.grid = sanitizeGrid(getPref('gridPrefs', state.grid));

// Thème de l'interface (light | dark — Solarized), persisté pref 'theme'.
// La feuille de la scène reste blanche dans les deux thèmes (c'est le document).
document.documentElement.dataset.theme = getPref('theme', 'light') === 'dark' ? 'dark' : 'light';

// --- Fenêtres-projets (multi-documents) ----------------------------------
// `state` sert de façade : ses champs par projet (doc, editPath, sélection,
// image courante, lecture) pointent toujours sur la fenêtre active. Les
// panneaux et la scène lisent la façade dynamiquement, donc un seul montage
// d'UI suffit pour N projets ; chaque projet garde son propre historique,
// attaché seulement quand il est actif (attach/detach dans history.js).
const stageWrapEl = document.getElementById('stage-wrap');

const PER_PROJECT_FIELDS = ['doc', 'editPath', 'currentFrame', 'selectedLayerId', 'selectedElementIds', 'selectedKeyframe', 'focusFrameScript', 'playing'];
let sessions = [];
let currentSession = null;
let projectNameCounter = 1;
const MAX_PROJECT_WINDOWS = 4;

function createSession(newDoc) {
  const history = createHistory(state);
  history.detach(); // rattaché à l'activation (baseline = doc du projet)
  return {
    history,
    minimized: false,
    saved: {
      doc: newDoc,
      editPath: [],
      currentFrame: 0,
      selectedLayerId: newDoc.layers[0]?.id || null,
      selectedElementIds: [],
      selectedKeyframe: null,
      focusFrameScript: null,
      playing: false,
    },
  };
}

// Repli les champs façade dans le projet courant avant de basculer.
function saveFacadeIntoSession() {
  if (!currentSession) return;
  for (const f of PER_PROJECT_FIELDS) currentSession.saved[f] = state[f];
}

function setCurrentSession(session) {
  if (session === currentSession) return;
  saveFacadeIntoSession();
  if (currentSession) currentSession.history.detach();
  currentSession = session;
  Object.assign(state, session.saved);
  state.playing = false; // pause auto : jamais de lecture en arrière-plan
  session.history.attach();
  clearClipStates();
  stageWrapEl.classList.toggle('minimized', session.minimized);
  stage.resize(false);
  notify(state);
}

// Ouvre un document dans une nouvelle fenêtre-projet (bouton +, Archives,
// Ouvrir…, Nouveau) — non destructif pour le projet courant. Plafonné à
// MAX_PROJECT_WINDOWS fenêtres simultanées.
function openProjectWindow(newDoc) {
  if (sessions.length >= MAX_PROJECT_WINDOWS) {
    alert('Maximum ' + MAX_PROJECT_WINDOWS + ' fenêtres-projets ouvertes — fermez une fenêtre pour en ouvrir une autre.');
    return;
  }
  const session = createSession(newDoc);
  sessions.push(session);
  setCurrentSession(session);
}

function nextProjectName() {
  projectNameCounter += 1;
  return `Sans titre ${projectNameCounter}`;
}

// Clic sur un onglet : basculer vers la fenêtre, ou réduire/restaurer si
// c'est déjà la fenêtre affichée.
function activateProjectTab(session) {
  if (session === currentSession) {
    session.minimized = !session.minimized;
    if (session.minimized) state.playing = false; // pause auto en réduisant
    else stage.resize(false);
    stageWrapEl.classList.toggle('minimized', session.minimized);
    notify(state);
  } else {
    session.minimized = false;
    setCurrentSession(session);
  }
}

function closeProjectSession(session) {
  const name = (session === currentSession ? state.doc.name : session.saved.doc.name) || 'Sans titre';
  if (!confirm(`Fermer « ${name} » ? Le travail non sauvegardé sera perdu.`)) return;
  const idx = sessions.indexOf(session);
  if (idx === -1) return;
  sessions.splice(idx, 1);
  if (session === currentSession) {
    session.history.detach();
    currentSession = null;
    const next = sessions[idx] || sessions[idx - 1];
    if (next) setCurrentSession(next);
    else openProjectWindow(createDocument({ name: nextProjectName() })); // toujours au moins une fenêtre
  } else {
    notify(state); // rafraîchit le bandeau d'onglets
  }
}

function updateProjectTabsUI() {
  projectTabsCtl.update(sessions.map(s => ({
    id: s,
    name: (s === currentSession ? state.doc.name : s.saved.doc.name) || 'Sans titre',
    active: s === currentSession,
    minimized: s.minimized,
  })), { canNew: sessions.length < MAX_PROJECT_WINDOWS });
}

// Session initiale : la façade montre déjà ce document ; on branche son
// historique tôt (comme l'ancien createHistory à ce même endroit).
const initialSession = createSession(doc);
sessions.push(initialSession);
currentSession = initialSession;
initialSession.history.attach();

// Doit être déclaré avant renderAll() (appelé plus bas dès le montage) car
// il y est référencé.
let tick = 0;

// Créer timeline et properties d'abord (ils sont référencés dans onSelectionChange du stage)
const timelineCtl = mountTimeline(document.getElementById('timeline'), state);
const propertiesCtl = mountPropertiesPanel(document.getElementById('properties-panel'), state);

const stageContainer = document.getElementById('stage-container');
const stage = createStage({
  container: stageContainer,
  state,
  // Une sélection ne change pas le document : on ne redessine que les
  // panneaux qui en dépendent, jamais la scène elle-même (voir Stage.js).
  onSelectionChange: () => {
    toolbarCtl.update();
    propertiesCtl.update();
    timelineCtl.update();
  },
});

// Bouton carré posé sur la feuille (coin haut droit) : ne met en plein écran
// QUE la feuille de travail, pas toute l'application. L'icône change selon
// l'état (entrer/quitter), et la scène est recalculée pour remplir l'écran.
const stageFullscreenBtn = document.createElement('button');
stageFullscreenBtn.type = 'button';
stageFullscreenBtn.className = 'stage-fullscreen-btn';
const isSheetFullscreen = () => isElementFullscreen(stageContainer);
const updateFsBtn = () => {
  const active = isSheetFullscreen();
  stageFullscreenBtn.innerHTML = ICONS[active ? 'exitFullscreen' : 'fullscreen'];
  stageFullscreenBtn.title = active ? 'Quitter le plein écran (Échap)' : 'Plein écran de la feuille de travail';
};
stageFullscreenBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleFullscreen(stageContainer);
});
// La classe body.sheet-fullscreen (voir style.css) fait passer le contrôle de
// zoom en fixed en haut à gauche de l'écran pendant le plein écran de la
// feuille ; à la sortie il retrouve le coin bas-gauche de la feuille.
// Synchronise l'UI au plein écran de la feuille. Les boutons flottants
// (contrôle de zoom + bouton plein écran) changent de parent selon le mode :
// hors plein écran ils vivent dans #stage-wrap — ancrés au viewport de la
// zone scène, ils restent visibles quand le pan scrolle la feuille
// (voir Stage.js) ; en plein écran ils retournent dans
// #stage-container car l'API native ne rend QUE le sous-arbre de l'élément
// fullscreen (body.sheet-fullscreen fixe déjà le contrôle de zoom en haut
// à gauche). NB : référencé après la création de btnHand/zoomControls (plus
// bas) pour éviter la TDZ.
const updateFsUi = () => {
  const fs = isSheetFullscreen();
  document.body.classList.toggle('sheet-fullscreen', fs);
  const host = fs ? stageContainer : stageWrapEl;
  if (zoomControls.parentElement !== host) host.appendChild(zoomControls);
  if (stageFullscreenBtn.parentElement !== host) host.appendChild(stageFullscreenBtn);
};
onFullscreenChange(() => { updateFsBtn(); updateFsUi(); stage.resize(); });

// --- Contrôle de zoom (loupe + pourcentage + boutons +/- + main) ---
const zoomControls = document.createElement('div');
zoomControls.className = 'stage-zoom-controls';

const btnHand = document.createElement('button');
btnHand.type = 'button';
btnHand.className = 'zoom-hand-btn';
btnHand.title = 'Main — déplacer la scène (M)';
btnHand.innerHTML = ICONS.hand;
btnHand.addEventListener('click', () => {
  if (state.currentTool === 'hand') {
    state.currentTool = 'select';
  } else {
    state.currentTool = 'hand';
  }
  notify(state);
});

const zoomSep = document.createElement('span');
zoomSep.className = 'zoom-sep';

const btnZoomOut = document.createElement('button');
btnZoomOut.type = 'button';
btnZoomOut.title = 'Diminuer le zoom (Ctrl+molette)';
btnZoomOut.innerHTML = ICONS.zoomOut;
btnZoomOut.addEventListener('click', () => stage.zoomOut());

const zoomPercent = document.createElement('span');
zoomPercent.className = 'zoom-percent';
zoomPercent.title = 'Réinitialiser le zoom';
zoomPercent.textContent = stage.getZoomPercent() + '%';
zoomPercent.addEventListener('click', () => { stage.zoomReset(); stage.resetPan(); });

const btnZoomIn = document.createElement('button');
btnZoomIn.type = 'button';
btnZoomIn.title = 'Agrandir le zoom (Ctrl+molette)';
btnZoomIn.innerHTML = ICONS.zoomIn;
btnZoomIn.addEventListener('click', () => stage.zoomIn());

zoomControls.append(btnHand, zoomSep, btnZoomOut, zoomPercent, btnZoomIn);
stageContainer.appendChild(zoomControls);

// Montage initial du bouton plein écran et synchronisation de l'UI associée
// (fait ici car updateFsUi() référence btnHand, déclaré ci-dessus).
stageContainer.appendChild(stageFullscreenBtn);
updateFsBtn();
updateFsUi();

function updateZoomUI() {
  zoomPercent.textContent = stage.getZoomPercent() + '%';
  btnHand.classList.toggle('active', state.currentTool === 'hand');
  stageContainer.classList.toggle('panning', state.currentTool === 'hand');
}
stage.setOnZoomChange(updateZoomUI);


const toolbarCtl = mountToolbar(document.getElementById('toolbar'), state, {
  onDelete: stage.deleteSelected,
});

const banner = document.createElement('div');
banner.className = 'edit-path-banner';
banner.style.display = 'none';
banner.addEventListener('click', () => {
  state.editPath = state.editPath.slice(0, -1);
  state.selectedElementIds = [];
  state.currentFrame = 0;
  notify(state);
});
document.getElementById('stage-wrap').appendChild(banner);

const libraryCtl = mountLibraryPanel(document.getElementById('library-panel'), state, {
  addInstanceAt: stage.addInstanceAt,
});

// stageContainer/toScenePoint branchent Scene.onClick() sur la scène réelle :
// les clics écran sont convertis en coordonnées document via pointFromClient.
const sceneRuntime = createSceneRuntime({
  state,
  onResize: () => stage.resize(),
  stageContainer: document.getElementById('stage-container'),
  toScenePoint: (cx, cy) => stage.pointFromClient(cx, cy),
});

const scriptsCtl = mountScriptsPanel(document.getElementById('scripts-panel'), state, {
  runtime: sceneRuntime,
});

// Un undo/redo remplace state.doc en bloc — la taille de scène peut avoir
// changé (ex. on annule un redimensionnement), donc on redimensionne le
// Konva.Stage en plus du re-rendu déjà déclenché par notify().
const history = {
  undo: () => { if (currentSession) { currentSession.history.undo(); stage.resize(); } },
  redo: () => { if (currentSession) { currentSession.history.redo(); stage.resize(); } },
  canUndo: () => (currentSession ? currentSession.history.canUndo() : false),
  canRedo: () => (currentSession ? currentSession.history.canRedo() : false),
};

const menuBarCtl = mountMenuBar(document.getElementById('menubar'), state, {
  onDocReplaced: (newDoc) => openProjectWindow(newDoc),
  onStageResize: () => stage.resize(),
  history,
  onSvgImport: (elements) => {
    // Trouver le calque actif
    const layers = getContextLayers(state.doc, state.editPath);
    const layer = layers.find((l) => l.id === state.selectedLayerId) || layers[layers.length - 1];
    if (!layer || layer.locked) return;
    const kf = insertKeyframe(layer, state.currentFrame);
    // Ajouter tous les éléments importés
    for (const el of elements) {
      // S'assurer que chaque élément a un ID unique
      if (!el.id) el.id = nextId('shape');
      el.layerId = layer.id;
      kf.elements.push(el);
    }
    notify(state);
  },
  onImageImport: (asset) => {
    addBitmapAsset(asset, { x: state.doc.width / 2, y: state.doc.height / 2 });
  },
  onAudioImport: (asset) => {
    state.audioAssetId = asset.id; // sélectionné par défaut sur la piste audio
  },
  onProjectLoad: (doc) => {
    // Ouvrir un projet des archives dans une NOUVELLE fenêtre (non destructif)
    openProjectWindow(doc);
  },
  onToggleTheme: () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    setPref('theme', next);
    notify(state);
  },
  onOpenProjectFolder: async () => {
    // v2 export dossier : rouvre un projet éclaté (projet.json + assets/ + scripts/).
    // Les .js du dossier scripts/ écrasent le code inline ; les assets src relatifs
    // sont relus en binaire. Ouvert dans une NOUVELLE fenêtre-projet (non destructif).
    try {
      const { doc, scriptsLinked } = await loadProjectFromDirectory();
      openProjectWindow(doc);
      console.log(`[ouvrir dossier] projet chargé, ${scriptsLinked} script(s) .js réinjectés`);
    } catch (err) {
      if (err && err.name === 'AbortError') return; // dossier annulé
      console.error(err);
      alert('Ouvrir le dossier impossible : ' + (err && err.message ? err.message : err));
    }
  },
  onExportProject: async () => {
    // Export "projet vers dossier" : arborescence projet.json + assets/ + scripts/
    // en dossier FSA (Chromium) ou ZIP (fallback) — voir export/projectExport.js.
    try {
      const r = await downloadProjectFolder(state.doc);
      console.log(`[export projet] ${r.mode === 'dir' ? 'dossier' : 'ZIP'} « ${r.name} » écrit`);
    } catch (err) {
      if (err && err.name === 'AbortError') return; // dossier annulé par l'utilisateur
      console.error(err);
      alert('Export projet impossible : ' + (err && err.message ? err.message : err));
    }
  },
  onExportVideo: async () => {
    // Export WebM de la lecture réelle (caméra, tweens, scripts...) — boîte de
    // dialogue pour régler bitrate / résolution / passes, puis export (voir
    // export/videoExport.js + ui/videoExportDialog.js).
    try {
      const prefs = getPref('videoExportPrefs', {});
      const opts = await showVideoExportDialog(state.doc, prefs);
      if (!opts) return; // annulé
      setPref('videoExportPrefs', { bitrateMbps: opts.bitrateMbps, resPreset: opts.resPreset, passes: opts.passes, includeAudio: opts.includeAudio });
      await downloadVideoWebM(state, stage.konvaStage, {
        notify,
        videoBitsPerSecond: opts.videoBitsPerSecond,
        width: opts.width,
        height: opts.height,
        passes: opts.passes,
        includeAudio: opts.includeAudio,
        onProgress: (n, total) => { console.log(`[export vidéo] frame ${n}/${total}`); },
      });
    } catch (err) {
      console.error(err);
      alert('Export vidéo impossible : ' + (err && err.message ? err.message : err));
    }
  },
});

// Bandeau de fenêtres-projets : un onglet par projet ouvert, sous le menu.
const projectTabsCtl = mountProjectTabs(document.getElementById('project-tabs'), {
  onActivate: (session) => activateProjectTab(session),
  onClose: (session) => closeProjectSession(session),
  onNew: () => openProjectWindow(createDocument({ name: nextProjectName() })),
});
const stagePlaceholderEl = document.getElementById('stage-placeholder');
stagePlaceholderEl.innerHTML = ICONS.movieclip + '<span>Fenêtre réduite — cliquer sur son onglet pour l\'afficher</span>';

// Place une image importée (asset déjà créé dans doc.assets par le menu) dans
// la keyframe active du calque actif, à la position donnée (centre de la
// scène pour l'import via le menu, point de dépôt pour le glisser-déposer).
// La taille d'affichage est plafonnée pour que l'image tienne dans la scène
// (proportions conservées), au lieu de déborder aux dimensions naturelles.
function addBitmapAsset(asset, pos) {
  const layers = getContextLayers(state.doc, state.editPath);
  const layer = layers.find((l) => l.id === state.selectedLayerId) || layers[layers.length - 1];
  if (!layer || layer.locked) return;
  const kf = insertKeyframe(layer, state.currentFrame);
  const el = createBitmap(asset.id, { x: pos.x, y: pos.y, ...fitBitmapInScene(asset) });
  kf.elements.push(el);
  state.selectedElementIds = [el.id];
  notify(state);
}

// Taille d'affichage d'un bitmap importé : au plus 90 % de la scène en largeur
// et en hauteur, sans jamais agrandir une image déjà plus petite que ça.
function fitBitmapInScene(asset) {
  const doc = state.doc;
  const natW = asset.width || 100, natH = asset.height || 100;
  const scale = Math.min(1, (doc.width * 0.9) / natW, (doc.height * 0.9) / natH);
  return { width: Math.max(1, Math.round(natW * scale)), height: Math.max(1, Math.round(natH * scale)) };
}

// Glisser-déposer d'un fichier image directement sur la scène : le point de
// dépôt (en coordonnées document) est converti via stage.pointFromClient.
stageContainer.addEventListener('dragenter', (e) => e.preventDefault());
stageContainer.addEventListener('dragover', (e) => e.preventDefault());
stageContainer.addEventListener('drop', (e) => {
  e.preventDefault();
  const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
  const file = files.find((f) => (f.type || '').startsWith('image/'));
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const asset = addAsset(state.doc, {
        name: file.name,
        type: file.type || 'image/png',
        dataUrl: reader.result,
        width: img.naturalWidth,
        height: img.naturalHeight,
      });
      const pos = stage.pointFromClient(e.clientX, e.clientY);
      addBitmapAsset(asset, pos);
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});

function updateBanner() {
  if (state.editPath.length) {
    const symbolId = state.editPath[state.editPath.length - 1];
    const symbol = state.doc.symbols[symbolId];
    banner.innerHTML = `${ICONS.pencil} <span>Édition de « ${symbol ? symbol.name : '?'} » — cliquer pour revenir à la scène</span>`;
    banner.style.display = 'block';
  } else {
    banner.style.display = 'none';
  }
}

// ------------------------------------------------ redimensionnement latéral
// Le panneau bibliothèque, le panneau propriétés et tout futur panneau
// empilé dans #sidebar partagent la même colonne de grille : élargir cette
// colonne les élargit tous ensemble (voir Panel.js pour l'empilement).
//
// Sous ce seuil (tablette/mobile), le panneau ne pousse plus la scène : il
// devient un tiroir en position fixe par-dessus, avec un fond cliquable
// pour le refermer — plus de glisser-déposer pour le redimensionner dans ce
// mode (peu fiable au doigt), juste le bouton pour l'ouvrir/fermer.
const isOverlayMode = isNarrowViewport;
function toolbarWidth() {
  if (isTouchLike()) return 56;
  if (isLargeScreen()) return 58; // TV/4K : contrôles plus grands, voir style.css
  return 44;
}

const mainEl = document.getElementById('main');
const sidebarEl = document.getElementById('sidebar');
const sidebarResizer = document.getElementById('sidebar-resizer');

const sidebarToggleBtn = document.createElement('button');
sidebarToggleBtn.id = 'sidebar-toggle-btn';
sidebarToggleBtn.title = 'Afficher / masquer le panneau latéral';
sidebarResizer.appendChild(sidebarToggleBtn);

const sidebarBackdrop = document.createElement('div');
sidebarBackdrop.id = 'sidebar-backdrop';
sidebarBackdrop.addEventListener('click', () => {
  sidebarCollapsed = true;
  setPref('sidebarFullyCollapsed', true);
  applySidebarCollapse();
});
document.body.appendChild(sidebarBackdrop);

// Côté du panneau latéral (pref 'sidebarSide') : 'right' (défaut) ou 'left' —
// pour un droitier, le panneau à gauche dégage la droite de la scène.
let sidebarSide = getPref('sidebarSide', 'right') === 'left' ? 'left' : 'right';
const sidebarSideBtn = document.getElementById('sidebar-side-btn');

function applySidebarWidth(px) {
  const tb = toolbarWidth();
  if (isOverlayMode()) {
    mainEl.style.gridTemplateColumns = `${tb}px 1fr 34px`;
  } else if (sidebarSide === 'left') {
    mainEl.style.gridTemplateColumns = `${tb}px ${px}px 5px 1fr`;
  } else {
    mainEl.style.gridTemplateColumns = `${tb}px 1fr 5px ${px}px`;
  }
}

function applySidebarSide() {
  mainEl.classList.toggle('sidebar-left', sidebarSide === 'left');
  if (sidebarSideBtn) {
    sidebarSideBtn.innerHTML = ICONS.sidebarSide;
    sidebarSideBtn.title = sidebarSide === 'left'
      ? 'Panneau à droite (‹ | ›)'
      : 'Panneau à gauche (‹ | ›)';
  }
  applySidebarWidth(sidebarCollapsed ? 0 : sidebarWidth);
}
if (sidebarSideBtn) {
  sidebarSideBtn.addEventListener('click', () => {
    sidebarSide = sidebarSide === 'left' ? 'right' : 'left';
    setPref('sidebarSide', sidebarSide);
    applySidebarSide();
    stage.resize();
  });
}

let sidebarWidth = getPref('sidebarWidth', isLargeScreen() ? 320 : 260);
// Premier chargement (aucune préférence enregistrée) : replié par défaut sur
// mobile/tablette pour laisser la scène occuper tout l'écran — dès que
// l'utilisateur touche au réglage, son choix est mémorisé et prime toujours.
let sidebarCollapsed = hasPref('sidebarFullyCollapsed') ? getPref('sidebarFullyCollapsed', false) : isNarrowViewport();

// Bandeau d'info cookies : aucun cookie n'est posé (voir mentions-legales.html),
// la fermeture est donc simplement mémorisée en préférence locale comme le
// reste de la mise en page, pas un consentement à tracer.
const cookieBar = document.getElementById('cookie-bar');
if (cookieBar) {
  if (getPref('cookieBarDismissed', false)) cookieBar.style.display = 'none';
  document.getElementById('cookie-bar-close')?.addEventListener('click', () => {
    setPref('cookieBarDismissed', true);
    cookieBar.style.display = 'none';
  });
}

function applySidebarCollapse() {
  const overlay = isOverlayMode();
  sidebarEl.classList.toggle('overlay-mode', overlay);
  sidebarEl.style.display = sidebarCollapsed ? 'none' : '';
  sidebarBackdrop.classList.toggle('visible', overlay && !sidebarCollapsed);
  applySidebarWidth(sidebarCollapsed ? 0 : sidebarWidth);
  sidebarToggleBtn.innerHTML = ICONS[sidebarCollapsed ? 'chevronLeft' : 'chevronRight'];
}
applySidebarCollapse();
applySidebarSide();

sidebarToggleBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  sidebarCollapsed = !sidebarCollapsed;
  setPref('sidebarFullyCollapsed', sidebarCollapsed);
  applySidebarCollapse();
});

let resizingSidebar = false;
sidebarResizer.addEventListener('mousedown', (e) => {
  if (e.target === sidebarToggleBtn || sidebarCollapsed || isOverlayMode()) return;
  resizingSidebar = true;
  sidebarResizer.classList.add('dragging');
  e.preventDefault();
});
window.addEventListener('mousemove', (e) => {
  if (!resizingSidebar) return;
  const rect = mainEl.getBoundingClientRect();
  // Panneau à droite : largeur = distance au bord droit ; à gauche : distance
  // au bord gauche moins la colonne outils.
  sidebarWidth = sidebarSide === 'left'
    ? Math.max(200, Math.min(600, e.clientX - rect.left - toolbarWidth()))
    : Math.max(200, Math.min(600, rect.right - e.clientX));
  applySidebarWidth(sidebarWidth);
  stage.resize();
});
window.addEventListener('mouseup', () => {
  if (!resizingSidebar) return;
  resizingSidebar = false;
  sidebarResizer.classList.remove('dragging');
  setPref('sidebarWidth', sidebarWidth);
});

// La scène se met à l'échelle disponible (voir Stage.js#resize) : il faut
// donc la recalculer à chaque redimensionnement de fenêtre, et réévaluer au
// passage le mode tiroir/poussée du panneau latéral si on franchit le seuil.
let resizeRaf = null;
window.addEventListener('resize', () => {
  if (resizeRaf) return;
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = null;
    applySidebarCollapse();
    stage.resize();
    timelineCtl.update(); // la hauteur des lignes dépend du seuil tactile/étroit
  });
});

function renderAll() {
  stage.render(tick);
  toolbarCtl.update();
  timelineCtl.update();
  libraryCtl.update();
  scriptsCtl.update();
  propertiesCtl.update();
  menuBarCtl.update();
  updateBanner();
  updateZoomUI();
  updateProjectTabsUI();
}

subscribe(state, renderAll);
renderAll();
stage.resize(); // ajuste l'échelle initiale de la scène à l'espace réellement disponible

// ---------------------------------------------------------------- playback
let lastTime = null;
let acc = 0;
let wasPlaying = false;

// Avance les timelines indépendantes des MovieClip enfants (comportement
// Animate CC : chaque clip a son propre isPlaying/currentFrame).
function advanceClipsForLayer(layers, parentFrame) {
  const elements = resolveLayersAtFrame(layers, parentFrame, { includeGuides: false });
  for (const el of elements) {
    if (el.kind !== 'instance') continue;
    const symbol = state.doc.symbols[el.symbolId];
    if (!symbol || symbol.type !== 'movieclip') continue;
    const clipState = getClipState(el.id);
    // Script de symbole (classe AS3-like) : UNE fois par vie d'instance,
    // AVANT les scripts d'image de la première image (le constructeur).
    if (!clipState._symbolScriptRan) {
      clipState._symbolScriptRan = true;
      sceneRuntime.runClipSymbolScript(symbol, clipState);
    }
    // Scripts d'image AVANT l'avancement (comportement Animate CC) :
    // on exécute le script de l'image courante, puis on avance si le clip
    // n'a pas été arrêté par Scene.stop().
    if (clipState._lastScriptFrame !== clipState.currentFrame) {
      clipState._lastScriptFrame = clipState.currentFrame;
      sceneRuntime.runClipFrameScripts(symbol, clipState.currentFrame, clipState);
    }
    if (clipState.isPlaying) {
      clipState.currentFrame = (clipState.currentFrame + 1) % symbol.frameCount;
    }
    // Récursion : avancer les clips imbriqués dans ce clip
    advanceClipsForLayer(symbol.layers, clipState.currentFrame);
    // Boucle de jeu du clip (onEnterFrame posé par son script de symbole).
    // Un clip arrêté ne tick pas (sémantique Animate).
    if (clipState.isPlaying) {
      for (const cb of clipState._enterFrameCbs) {
        try { cb(clipState.currentFrame); } catch (err) { console.error(err); }
      }
    }
  }
}

function loop(time) {
  requestAnimationFrame(loop);

  // TweenJS (createjs.Tween) avance sur l'horloge de son propre Ticker ;
  // on le met en pause hors lecture pour que les tweens créés par script
  // s'arrêtent avec l'éditeur (même modèle que les scripts d'image).
  const createjs = globalThis.createjs;
  if (createjs && createjs.Ticker) createjs.Ticker.paused = !state.playing;

  if (state.playing && !wasPlaying) { lastTime = time; acc = 0; clearClipStates(); sceneRuntime.runFrameScripts(state.currentFrame); }
  wasPlaying = state.playing;
  if (!state.playing) return;

  if (lastTime === null) lastTime = time;
  const dt = time - lastTime;
  lastTime = time;
  const frameDuration = 1000 / state.doc.frameRate;
  acc += dt;
  let advanced = false;
  while (acc >= frameDuration) {
    acc -= frameDuration;
    const fc = getContextFrameCount(state.doc, state.editPath);
    state.currentFrame = (state.currentFrame + 1) % fc;
    tick++;
    advanced = true;
  }
  if (advanced) {
    sceneRuntime.onFrame(state.currentFrame);
    sceneRuntime.runFrameScripts(state.currentFrame);
    // Piste audio : à chaque image atteinte pendant la lecture (scène racine
    // seulement), on joue les sons posés sur cette image. Si un export vidéo
    // est en cours avec audio, on route aussi vers le MediaRecorder.
    if (!state.editPath.length) playFrameSounds(state.doc, state.currentFrame, state.videoAudioCtx || null, state.videoMediaDest || null);
    // Re-vérifier state.playing : un script racine peut appeler Scene.stop()
    // ce qui met state.playing = false. Dans ce cas on rend l'image courante
    // (pour refléter l'arrêt) mais on n'avance plus les clips ni la timeline.
    if (!state.playing) { stage.render(tick); timelineCtl.update(); return; }
    advanceClipsForLayer(getContextLayers(state.doc, state.editPath), state.currentFrame);
    timelineCtl.update();
  }
  // Rendu à chaque rAF pendant la lecture (et pas seulement à chaque
  // avancée d'image) : les tweens createjs avancent à l'horloge du Ticker
  // (typiquement 60 fps), indépendamment du frameRate du document.
  stage.render(tick);
}
requestAnimationFrame(loop);
