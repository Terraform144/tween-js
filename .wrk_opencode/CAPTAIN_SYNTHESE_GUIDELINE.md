# Notes personnelles du Captain — Synthèse & Guideline TweenJS

*Rédigé le 25/12/2026 après lecture complète des notes du projet et de l'état git.*
*Branche courante : `TweenJS_bones.V.0.2` (renommée de `Workflow_Bones_1` le 25/12 ; `ENABLE_BONES = true`, 10/10 todos bones Bézier cochés, a917648).*

---

## 0. HIÉRARCHIE DE FIABILITÉ DES NOTES (à lire avant toute intervention)

Les notes du dépôt se contredisent par endroits : **toujours se fier à la source la plus récente**, et vérifier dans le code.

| Fiabilité | Source | Date / état |
|---|---|---|
| **Vraie vérité** | `git log`, `git status`, fichiers `src/` | temps réel |
| **Vive** | `_wrk_mistral_mem/TODO.md`, `NOTES_SYNTHESE.md` (en-tête + sessions), `MEMO_ANTI_GEL.md`, `README.md` (sauf § « Limites connues v1 ») | 06/12/2026 + sessions bones 15/12 |
| **Historique détaillé mais partiellement périmé** | `_wrk_mistral_mem/session_log.md`, `NOTES_SYNTHESE.md` (corps) | sessions 1→52 |
| **Figées / obsolètes** | `.wrk_opencode/*.md`, `docs/README.md`, `docs/SHARED_SYMBOLS.md`, `src/export/README.md`, `src/shared/README.md` | 08/2026 – 02/10/2026 |
| **Divers** | `Notes.txt` (vide), `Nouveau Document texte.txt` (brouillon de Mistral sans outils, liste les choix d'architecture initiaux) | — |

**Décalages pièges détectés :**
- `.wrk_opencode/*.md` et `docs/README.md` décrivent une v1 : `ENABLE_BONES=false`, Vite 5.4, pas de zoom/pan, pas de dégradés, pas de shape hints, pas de undo… **tout est faux aujourd'hui**.
- `README.md` § « Limites connues (v1) » est périmé de la même façon (undo, dégradés, bitmaps, zoom/pan, shape hints sont livrés).
- `package.json` `build:pure-vanilla` est cassé (commande Windows `copy` + mauvais chemin `..Animate_JS_PureVanilla`) → utiliser la séquence manuelle §2.
- `NOTES_SYNTHESE.md` parle de `TweenJS_workflow.V.0.3` en en-tête ; la branche réelle est `Workflow_Bones_1`.

---

## 1. SYNTHÈSE DU PROJET

### 1.1 Identité & stack
**TweenJS** = éditeur d'animation vectorielle image par image inspiré d'Adobe Animate / Flash.
- JS vanilla (ES modules), **aucun framework UI** ; **Konva 9.3** pour le rendu Canvas 2D de la scène ; **Vite 8.2** (build/dev).
- Licence **CC BY-NC 4.0** ; libs CreateJS 1.0.x (EaselJS/TweenJS/SoundJS/PreloadJS) embarquées en MIT dans `public/libs/createjs`.
- Thème **Solarisé clair** par défaut + `[data-theme="dark"]` Solarized dark ; toutes les icônes sont des SVG au trait dans `src/ui/icons.js` (`currentColor`, trait 1.7, viewBox 24).
- Responsive : TV/4K (≥1920), desktop, tablette/mobile (≤1024 = sidebar tiroir, cibles tactiles), `stage.scale()` natif — **jamais de transform CSS pour le zoom de scène**.
- Cibles livrées : web (`dist`), **PureVanilla** autonome (`Animate_JS_PureVanilla/`), PWA hors ligne (`public/sw.js`, manifeste, icônes), **APK Android** (Capacitor 8, JDK 21), **AppImage Electron** (`_APP/`, Tauri abandonné).

### 1.2 Architecture & flux de données
```
action (Stage / Timeline / Panel / Menu / Toolbar)
  → mutation de state.doc (modèle JSON simple)
  → notify(state)  [pub/sub src/state.js]
  → renderAll() / update() de chaque panneau + stage.render()
```
- `src/core/model.js` : **objets JSON simples** (pas de classes) — Document, Layer, Keyframe, Element (shape/instance/bitmap/bone), Symbol, Asset (`dataUrl` base64). `nextId(prefix)` global **monotone** (`bumpIdCounterPastDocument` après undo/ouverture).
- `src/state.js` : état mutable + pub/sub ; **façade multi-projets** (les champs par projet pointent sur la fenêtre active ; `main.js` gère les `sessions = {history, minimized, saved}`, onglets `ProjectTabs.js`, plafond 4 fenêtres, pause auto).
- `src/history.js` : snapshots **JSON du seul `state.doc`** (15 niveaux), filtrés par comparaison de string, `attach()`/`detach()` par session.
- `src/playback/` : `resolve.js` (résolution d'image, calques invisibles, `getActiveKeyframe`, interpolation si `kf.tween`, appariement par ID), `interpolate.js` (numérique, couleurs, morphing point à point, shape hints).
- `src/stage/Stage.js` (~135 Ko) : `Konva.Stage` + `bgLayer`, `contentLayer` (ou `contentStack` pour masques), `overlayLayer`, `onionLayer`, `gridGroup`/`guidesGroup`, outils, sélection, pivot, caméra, bones.
- `src/ui/` : `MenuBar`, `Toolbar`, `Timeline`, `LibraryPanel`, `PropertiesPanel`, `ScriptsPanel`, `ProjectTabs`, `Panel`, `icons`, `colorPalette`, `completions`, `externalScripts`, `SceneTree`, `videoExportDialog`.
- `src/runtime/sceneRuntime.js` : API `Scene`/`Game` de l'éditeur (scripts live, événements EaselJS à portées `run`/`frame`, `Scene.playSound`, `Scene.camera`, `onEnterFrame` par clip).
- `src/export/` : `tweenRuntime.js` (runtime `MovieClip` autonome sans dépendance), `exportHTML.js` (HTML autonome + port complète des scripts/pointer/CreateJS conditionnel), `compiledPlayer.js` + `exportCompiled.js` (**Compiler un HTML**, sans `eval`/`new Function`), `exportSymbol.js` (classe `extends MovieClip` + runtime), `exportPNG.js` (ZIP stored/CRC32 maison), `videoExport.js` (+ dialogue), `projectExport.js` (dossier FSA / ZIP + réouverture).
- `src/core/*.js` modules purs testables Node : `pivot`, `camera`, `mask`, `guide`, `gradient`, `grid`, `onionSkin`, `audio`, `shapeHints`, `warp`, `model` ; `src/util/brushGeom.js` = géométrie pinceau pure.

### 1.3 Ce qui est livré (état réel)
- **Outils** : Sélection, Sous-sélection (ancres/poignées), Rectangle, Ellipse, Ligne, Plume Bézier, Texte, Pinceau (B), Rotation (Q, autour du pivot), Caméra (C), Main/pan (M), Os/Chaîne d'os (`ENABLE_BONES=true`).
- **Pinceau 100 % vectoriel et déterministe** : 20 motifs (round, taper, calligraphy, pencil, marker, airbrush, drybrush, chalk, copic, ink bleed, pastel, spray, highlighter, neon/glow, hatching, double, bristles, watercolor bords humides, stamps + espacement), pression stylet, texture bitmap en mosaïque, éclaboussures, jitter, symétrie H/V/H+V/radial 4×, dégradé le long du trait. Gomme/smudge **exclus** (demanderaient une couche raster).
- **Timeline** : calques (renommage, visibilité, verrouillage, colonne escamotable, infobulle), F6/F7, tween 4 easings, labels, drag de clés contraint entre voisines, molette horizontale, peau d'oignon (bleu passé / rouge futur, opacité dégressive), grille + snap + règles + guides, pistes Caméra et Audio.
- **Effets/rendu** : `transparent` (∅ uniquement dans Propriétés), dégradés linéaire/radial à stops, pivot déplaçable + `rotPin`, caméra de scène (pan/zoom/rotation, parallaxe par calque, édition à travers la caméra, `Scene.camera`), masques imbriqués + animés (fantôme gris 15 % en édition), motion guide + orient-to-path + multi-guidés, shape hints pour le morphing, simplification RDP, import SVG, bones Bézier (cIn/cOut, smoothHandles, poids par point, lissage, IK CCD, skinning runtime + onion skin + combinaison tween/bones).
- **Scripts & workflow** : CodeMirror 6 + autocomplétion (Scene/createjs/instances, une extension `data.of` par source), CreateJS complet, `Scene.playSound` (ne pas compter sur `createjs.Sound` : aucun plugin ne s'active), script constructeur par MovieClip, fichiers `.js` externes (Import/Export, `vscode://`, lien vivant FSA polling 2 s sur scripts de scène/frame/symbole), `promptText.js` (pont IPC prompt Electron).
- **Exports** : HTML autonome, HTML compilé sans eval, objet de jeu (`MovieClip` + classe), JSON, PNG (ZIP toutes frames), WebM v3 (bitrate/résolution/passes + muxing audio), projet vers dossier (FSA/ZIP) et **Ouvrir un dossier…** (le dossier = source de vérité, `.js` écrase le code inline). Symboles partagés `.SWC-like` dans `src/shared/` (`SymbolRegistry.js`, `exportSharedSymbol.js`, `Button.json`, `manifest.json`) avec doc `docs/SHARED_SYMBOLS.md`.
- **Infra** : PWA offline (cache-first empreintes, network-first le reste, `CACHE_URLS` au 1er chargement), archives locales (indexées par `doc._archiveId`, homonymes OK) + en ligne (`?adm=4321`, `/api/archives` via `dev-server.py`, fallback téléchargement), `SceneTree.js` (accordéon par calques dans les 3 panneaux).
- **Tests** : dizaines de harnais `_wrk_mistral_mem/repro_*.mjs` (unitaires + E2E puppeteer-core / `chrome-headless-shell`), quasi tous verts ; `repro_e2e_warp` P2/P3/P4 KO préexistant sur cette machine Linux.

### 1.4 Ce qui reste ouvert / fragile
- Validation **visuelle utilisateur** en attente sur les dernières livraisons : WebM v3 muxing audio (AudioContext bloqué en headless sans device), bones Bézier (`Workflow_Bones_1`), démo DM 2.5D non commitée.
- Electron : `window.confirm()` muet (création symbole MovieClip/Graphic) → pont IPC analogue à `promptText.js` si demandé.
- Lecture live de fichiers `.js` hors Chromium impossible sans serveur local (`vscode://` reste disponible).
- Docs `docs/Animate-JS-Documentation.html/.pdf` (chapitres 1→14, sommaire en hyperliens) et `public/docs` / `PureVanilla/docs` à resynchroniser quand la doc évolue.

---

## 2. RÈGLES NON NÉGOCIABLES (utilisateur)

1. **Développement ADDITIF par défaut** (03/10) : sauf refactor/modification explicite demandée, on **ajoute** (nouveaux fichiers, fonctions, entrées, champs optionnels) à côté de l'existant. Un bug signalé autorise une correction **minimale** dans la section fautive, pas un refactor.
2. **Production INTERDITE à l'assistant** (30/09, renforcé 29/10) : **jamais** de push/prod ni de déploiement de `dist`, même sur demande explicite — c'est l'utilisateur seul. `git push` = **`origin` uniquement** (GitHub), **au plus une fois par branche et par session**, et uniquement sur demande explicite (« pousse »). Aucun secret/identifiant dans le dépôt (purge historique faite par `git-filter-repo` le 30/09).
3. **Sync `Animate_JS_PureVanilla` AVANT chaque commit+push** : bundle, `style.css`, `README.md`, docs HTML/PDF si modifiés. **Ne JAMAIS copier `index.html` de la racine** (mode dev `/src/main.js`) : le vanilla a son propre template.
4. **Ordre des builds (impératif)** : `npm run build:vanilla` → `cp dist/tweenjs-bundle.iife.js Animate_JS_PureVanilla/tweenjs-bundle.js` (+ `cp src/style.css Animate_JS_PureVanilla/`) → `npm run build` en dernier. Raison : `vite.vanilla.config.js` vide `dist/` (`emptyOutDir` par défaut) ; build main avant vanilla = `dist` sans `index.html`. Ne jamais réintroduire le plugin `handle-raw-imports` (double transformation `?raw` → export HTML page blanche, session 10).
5. **Déploiements Android / Electron / prod = sur demande explicite uniquement.** Flux canonique APK : retirer `public/app-debug.apk` et `dist/apk-debug.apk` **avant** build (+ résidu `android/app/src/main/assets/public/`), `npm run build` → `npx cap sync android` → `JAVA_HOME=/home/zulup/jdk21 ./gradlew assembleDebug` → recopier vers `public/`, `dist/`, `Animate_JS_PureVanilla/` et vérifier **0 APK niché** + md5 identique ×4. Electron : `-c.directories.output=/tmp/electron-release` (exFAT interdit les symlinks), ne pas écraser `download.js`/`README.md` variantes Electron.
6. **Anti-gel (OOM 06/12)** : builds **séquentiels**, jamais en parallèle ; zram 8 Go actif au boot ; `gradle.properties` `-Xmx1536m`, `workers.max=2`, `parallel=false` ; gros builds node avec `NODE_OPTIONS=--max-old-space-size=2048`.
7. **Avant de conclure à un verrou de fichiers** : tuer un éventuel `npm run dev` (son watcher chokidar tient des handles) et tester un `rm -rf` manuel avant de parler de redémarrage.

---

## 3. GUIDELINE TECHNIQUE

### 3.1 Modèle, état, historique
- Champs **toujours optionnels** sur le modèle : absence = comportement historique strict, zéro migration des docs existants.
- Toute mutation de `state.doc` passe par `insertKeyframe` si besoin, puis `notify(state)` ; **jamais de `notify()`/`render()` pendant un drag** (on committe au `dragend`/`mouseup`).
- `nextId()` global monotone ; `addAsset()` attribue un id manquant (bug session 11 : clé `'undefined'` → écrasement au 2e import) ; cache d'images decoded **clé par `dataUrl`**, jamais par `assetId`.
- `editPath` (`[]` racine, `[symbolId, ...]` édition isolée) : toujours résoudre calques/frameCount/labels via `getContextLayers` / `getContextFrameCount` / `getFrameLabels`.
- `state` = façade multi-projets ; `history.attach()/detach()` : seul l'historique actif écoute `notify`.

### 3.2 Scène / Konva — règles d'or
- **Toujours `getRelativePointerPosition()`** (`stagePointer()`), jamais `getPointerPosition()` (bug « quart haut-gauche » sur mobile zoomé).
- **Sélection ne reconstruit JAMAIS la scène** : `selectElement` ne rafraîchit que le Transformer + `onSelectionChange` (sinon Konva perd la référence du drag en cours).
- `rowHeight()` Timeline (24 souris / 34 tactile) synchronisé avec le CSS `.tl-layer-row`/`.tl-track-row`.
- Pivot : `el.x/el.y` **est la position du pivot** ; `offsetX/offsetY = pivotNodeOffset` ; le Transformer de Konva tourne autour du **centre de boîte**, pas de l'offset → `rotPin` restaure `x/y` pendant une rotation pure ; `pivotHitShift` pour le hit-test.
- Masques : **un Konva.Layer dédié par bloc** (un `globalCompositeOperation` s'applique à tout le canvas du layer) + **un Group englobant** (un gco sur enfant direct de layer se comporte mal) + **masque cloné `strokeWidth: 0`** (un stroke casse `destination-in`) + `listening:false` sur les feuilles, pas sur le conteneur gco. Layer dédié aussi pour le fantôme gris 15 % (`destination-out`).
- Dégradés : `setAttrs({ fill: null, ... fillPriority:'gradient' })` — **ne jamais poser `fill(...)`** avec un gradient actif (remet `fillPriority:'color'` → noir) ; `fillRadialGradientEndRadius` obligatoire.
- Double-clic natif fragile après rebuild DOM d'une ligne (1er clic = `notify` → reconstruction) → détection manuelle avec seuil ~450 ms (leçon `layersCol`, cellules caméra).
- `pointer: coarse` / tactile : listeners **DOM `pointerdown/pointermove`** pour la pression stylet (Konva 9 émet un `MouseEvent` sans `pressure`) ; `preventDefault` sur `touchstart` de la scène tue l'émulation souris → `sceneRuntime.js` a ses propres listeners `touch*` synthétisant les événements.

### 3.3 Parité éditeur ↔ exports (le point le plus critique)
`exportHTML.js`, `compiledPlayer.js`, `exportSymbol.js` et `videoExport.js` embarquent des sources via `?raw`, donc **aucun import n'est possible** dans `tweenRuntime.js` : la logique y est **copiée autonomément** (interpolation, `lerpColor`/`transparent`, pivot, caméra, masque, guide, shapeHints, skinning bones, brushGeom, audio, `computeMaskChain`, `samplePath`, ...).

> **Règle** : toute modification d'une logique de rendu/interpolation doit être répercutée dans **toutes** les copies concernées et validée par un harnais de parité qui extrait le vrai source (ex. `repro_pivot.mjs`, `repro_camera.mjs`, `repro_transparent.mjs`, `repro_shapehints.mjs`).

Autres invariants :
- `lerpColor('transparent')` = `rgba(0,0,0,0)` ; fondu vers/depuis transparent = **interpolation du seul alpha**, RGB conservé (sinon rouge→transparent à 0,5 donne un rouge sombre).
- Géométrie pinceau **100 % déterministe** (grain par index, `grain(i, salt)`) : jamais `Math.random` (l'aperçu est recalculé à chaque point et doit égaler le trait final).
- Format `brushPolys` : ancien format (tableau de points) et nouveau (`{points, fill?, alpha?, role?}`) tous deux supportés éditeur + runtime.
- Exports : `<` échappé en `\u003c` dans le JSON embarqué ; scripts utilisateur inlineés conditionnellement si `\bcreatejs\b` ; `exportCompiled.js#regBlock` n'émet de virgule que si le registre est non vide (virgule orpheline = `tweenjsStart()` mort).
- Ne jamais capturer `window.__tjsX` au chargement du player compilé (registres définis par des `<script>` ultérieurs → accès paresseux).

### 3.4 UI, scripts, autocomplétion
- Nouveau panneau latéral → `createPanel()` (`src/ui/Panel.js`) ; icône → `icons.js` ; dialogs natifs → `promptText.js` (pont IPC Electron, `window.prompt` muet sous Electron) ; sélecteur couleur → `colorPalette.js` ; **bouton ∅ réservé aux Propriétés** (jamais dans la toolbar, choix utilisateur session 20).
- Menus : portail monté dans `document.body`, **ou dans l'élément plein écran actif** (`menuPortal()`) sinon menus morts en fullscreen.
- Scripts : registre à **portées** `run`/`frame` (purger `'frame'` avant chaque script d'image, jamais `'run'` — sinon `onClick` posé par Exécuter est effacé au 1er script d'image) ; `Scene.playSound(idOuNomOuUrl)` au lieu de `createjs.Sound` ; `Scene.camera` en racine ; constructeur MovieClip exécuté **une fois par instance avant les scripts d'image**, `Scene` scopé au clip, `onEnterFrame` par clip (un clip arrêté ne tick pas).
- Autocomplétion CM6 : **une extension `javascriptLanguage.data.of({ autocomplete: s })` PAR source** (un seul array → `completeFromList` → crash `FuzzyMatcher`). `new Function` ne voit pas les variables de module d'un harness Node → passer par `globalThis` pour observer.

### 3.5 Pièges opérationnels mémorisés
- `npm run build:vanilla` vide `dist/` → toujours vanilla **avant** main.
- `pkill -f <pattern>` dont le pattern figure dans sa propre commande tue le shell courant → tuer par PID (`fuser` pour voir les verrous).
- `window.alert()` bloque le renderer headless → stubber pour lire le message.
- `page.keyboard.type` n'écrit rien dans CodeMirror 6 → `Input.insertText` + `startCompletion` (Ctrl+Espace) ; charger le script via le document sinon.
- `showDirectoryPicker()` retourne un **array** (`const [dirHandle] = await ...`).
- `URL.createObjectURL` + `revokeObjectURL` immédiat casse la capture de blob en E2E → patcher `URL.createObjectURL` côté page.
- Chemins avec espaces à quoter ; disque exFAT = pas de symlinks (`puppeteer-core` dans `/tmp/e2e` copié dans `_wrk_mistral_mem/node_modules`) ; `copy` est `cmd.exe` → utiliser `cp`.
- Ne jamais stocker identifiants/IP/hôte de production dans les notes ou le code.

---

## 4. CHECKLIST POUR UNE NOUVELLE FONCTIONNALITÉ

1. Lire l'en-tête de `_wrk_mistral_mem/TODO.md` + `NOTES_SYNTHESE.md`, vérifier `git status` et la branche (ne pas écraser le travail en cours).
2. Écrire un **module pur** `src/core/` ou `src/util/` testable sous Node (champs optionnels, rétrocompat).
3. Brancher l'éditeur : modèle + `Stage.js` / `Timeline.js` / `PropertiesPanel.js` / `MenuBar.js` / `icons.js` / `style.css` (+ copie CSS vers PureVanilla).
4. Brancher **tous** les exports concernés : copies autonomes dans `tweenRuntime.js`, `exportHTML.js`, `compiledPlayer.js`, `exportCompiled.js`, `exportSymbol.js`, `exportPNG.js`, `videoExport.js`, `projectExport.js`.
5. Harnais unitaire + E2E (`repro_*.mjs`, puppeteer-core + `chrome-headless-shell`, `vite preview :4180` / vanilla `:4185`) + **non-régression** (`repro_createjs`, `repro_pivot`, `repro_camera`, `repro_sessions`, etc.).
6. Rebuild **ordre canonique** (vanilla → cp → main), `node --check` sur les bundles, présence des marqueurs dans les **deux** bundles.
7. Mettre à jour `README.md` / `TODO.md` si pertinent ; sync `Animate_JS_PureVanilla` ; **commit/push/APK/AppImage/prod uniquement sur demande explicite**.

---

## 5. ÉTAT DU WORKTREE À LA LECTURE (25/12/2026)

- Branche `TweenJS_bones.V.0.2` (ex-`Workflow_Bones_1`), dernier commit `a917648` (TODO bones 10/10 coché), non poussée.
- Modifiés non commités : `_wrk_mistral_mem/doc-camera2-e2e.json`, `_wrk_mistral_mem/doc-e2e.json`.
- Non suivis : `DM_dungeon_25d.test.json`, `DM_dungeon_25d_EXPORT.html`, `gen_dm_dungeon.mjs`, `repro_e2e_dm.mjs`, `repro_e2e_dm_export.mjs` (démo donjon 2,5D) → **traiter comme travail utilisateur, ne pas écraser**.
