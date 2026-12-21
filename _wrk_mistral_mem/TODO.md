# TODO — Idées et prochaines étapes TweenJS
*Mis à jour le 06/12/2026 — session 47 : brosses aquarelle/tampons/espacement/dégradé livrées ; avant session 46 : boîte « Scène courante » (accordéon par calques dans Bibliothèque/Scripts/Propriétés, clic = sélection), fix « Compiler un HTML » (virgule orpheline __tjsChild), fusion de todo.txt dans ce fichier (backlog brosses ci-dessous). Avant : colonne des calques escamotable + infobulle (session 39), scrollbars + piste caméra v2 + Scene.camera (pushés origin)*

---

## ✅ Livré le 29/10/2026 (commits 510572f..392e26d, pushés)

- [x] **Onion skinning** — fantômes bleus (passé) / rouges (futur), opacité dégressive, contrôles timeline, persisté. Harnais 31/31 + E2E 17/17.
- [x] **Couleurs transparentes** — `transparent` pour fill/stroke, bouton ∅ UNIQUEMENT dans les propriétés de la forme (demande user), tween fondu alpha (éditeur + runtime). Harnais 14/14 + E2E 11/11.
- [x] **Masque de calque** — layer.mask/masked, toggles timeline, layer Konva dédié par bloc + destination-in, fantôme gris 15% des parties rognées en édition seule, runtime offscreen. Harnais 9/9 + E2E 14/14.
- [x] **Motion guide** — layer.guide/guided, trajectoire Bézier par longueur d'arc, tween guidé partout, guide non rendu en lecture/export. Harnais 17/17 + E2E 8/8.

## 🎯 Prochaines priorités

- [x] **Dégradés (linéaire / radial)** — ✅ livré 29/10 : uniquement dans les propriétés de la forme (demande user), stops éditables avec ∅ transparent, tween interpolé, éditeur + tous les exports. Harnais 21/21 + E2E 13/13 (pixels éditeur + export).
- [x] **Export vidéo WebM** — ✅ livré 31/10, **v2 06/12 (session 52)** : bitrate/résolution/passes réglables via boîte de dialogue modale, **v3 06/12 : muxing audio** (checkbox « Inclure l'audio », AudioContext + MediaStreamDestination routé via state.videoAudioCtx, playFrameSounds avec createMediaElementSource, pistes combinées dans MediaRecorder). Harnais 26/26 + E2E 15/15. À valider en vrai navigateur (AudioContext headless shell sans device audio).

## 🔧 Confort / précision

- [x] **Grille + aimants (snap) + règles** — ✅ livré 29/10 : grille overlay (espacement réglable), snap des déplacements/créations, règles graduées haut/gauche + guides tirés depuis les règles (persistés doc.guides, clic droit supprime), persistés en prefs. Harnais 16/16 + E2E 7/7.
- [x] **Shape hints pour le morphing** — ✅ livré 31/10 : `core/shapeHints.js` (pur) — `el.shapeHints = [{id, pointIndex}]`, paires par même id des deux côtés (éléments appariés par id entre kf) ; `computePointMatch` = bijection par ordre circulaire global depuis le 1er hint (null si pas de hints communs → appariement par index historique). Branché dans `interpolateElement` (éditeur) + copie autonome dans tweenRuntime.js (runtime exporté). UI : section « Shape hints » du panneau Propriétés (formes à points). Harnais 16/16 (incl. copie runtime extraite du vrai source).
- [x] **Copier/coller entre les fenêtres-projets** — ✅ livré 29/10 : presse-papiers global partagé (Ctrl+C/X/V), assets (bitmaps) et symboles importés automatiquement dans le projet cible au collage. E2E 9/9 (rect + instance/symbole + bitmap cross-projets, Ctrl+X).
- [x] **Piste audio dans la timeline** — ✅ livré 29/10 (c9e9634) : import audio (menu Fichier), piste Audio dans la timeline (select + bouton +, dblclic cellule, clic droit supprime), son joué à la frame atteinte en lecture éditeur + exports. Harnais 12/12 + E2E 8/8 (espion Audio.play).
- [x] **Sons dans les scripts** — ✅ testé 29/10 : createjs.Sound embarqué mais AUCUN plugin ne s'active dans ce navigateur (activePlugin null, play -> playFailed) -> on ne s'appuie pas dessus. Remplacé par **`Scene.playSound(idOuNomOuUrl)`** (sceneRuntime + Scenes exportés) via Audio natif : vérifié éditeur (Exécuter) + export HTML (au chargement), espion Audio.play. Harnais repro_soundjs.mjs 4/4.
- [x] **Thème sombre Solarized dark** — ✅ livré 31/10 : le CSS était déjà en variables → bloc `[data-theme="dark"]` (bg-0 #002b36, text #839496, accents inchangés) + nouvelles vars `--ruler-bg`/`--stage-shadow` ; la feuille #stage-container reste blanche (c'est le document). Bascule Fichier > « Thème sombre » (icône lune), persistée pref `tweenjs:theme`, appliquée au chargement. style.css vanilla synchronisé. Harnais 6/6 (cohérence des vars) + E2E 11/11 (bascule, computed #002b36/#839496, pref, reload, feuille blanche, 0 pageerror).

## 💡 Gros projets (continuité workflow VS Code)

- [x] **Autocomplétion de l'API du clip dans CodeMirror** — ✅ livré 31/10 : module pur `src/ui/completions.js` (Scene racine vs scope clip selon la cible éditée, `createjs.` + sous-API Tween/Ease/Ticker/Sound + `Tween.get(...).`/`new LoadQueue().`, noms d'instances + props + API événements). Harnais 28/28 + probe CM6 (vrai CompletionContext) + E2E navigateur 7/7. Bug pré-existant corrigé au passage : les sources étaient passées en un seul array à `data.of` (completeFromList → crash FuzzyMatcher) — une extension `data.of` PAR source maintenant.
- [x] **Export "projet vers dossier"** — ✅ livré 31/10 : `src/export/projectExport.js`, menu Fichier > « Exporter projet vers dossier… ». Arborescence `projet.json` (tjsFormat=folder-project v1, metas scriptFile retirées, assets en `src: "assets/<fichier>"` sans dataUrl) + `assets/*` (binaires décodés, extensions depuis le type MIME, collisions gérées) + `scripts/*.js` (scripts nommés, `<sym>_class.js`, `<sym>_f<n>_<calque>.js`, `scene_f<n>_*.js`). Dossier FSA via showDirectoryPicker (Chromium), ZIP via makeZip en fallback. Harnais 18/18 + E2E navigateur 9/9 (faux handle FSA, arborescence vérifiée octet par octet).
- [x] **v2 « Ouvrir un dossier… »** — ✅ livré 31/10 : `loadProjectFromDirectory()` (readDirRecursive via handle.entries(), projet.json + assets relus en dataUrl + scripts/*.js réinjectés par `applyScriptFiles` — le .js écrase le code inline, match par convention de nommage de l'export ; fallback : code inline du JSON si .js absent). Ouvert dans une nouvelle fenêtre-projet. Harnais round-trip 9/9 + E2E 7/7 (export → modif .js « VS Code » → réouverture → v2 prioritaire, asset = octets exacts).

## 📖 PoC livre interactif

- [x] **Livre dont tu es le héros — la PoC** (12/11 soir) : `_wrk_mistral_mem/LIVRE_POC.test.json` (générateur : `gen_livre_poc.mjs`) — 7 pages labellisées p1..p7, boutons nommés cliquables (`Scene.onClick` + `gotoAndPlay`), 4 pages illustrées en vectoriel, page p4 avec `Scene.camera.set({zoom:1.25})`. Navigation épinglée via `onEnterFrame` (la timeline boucle en lecture). E2E `repro_e2e_livre_poc.mjs` 16/16 : éditeur (2 chemins complets, illustrations, zoom caméra 1.25 puis reset) + export HTML autonome (navigation OK, 0 pageerror). Chargeable via Ouvrir... dans l'app.

## 📋 Validations côté utilisateur — ✅ TOUTES VALIDÉES le 29/10/2026

- [x] Pivot déplaçable + Rotation (Q) + rotPin · Caméra (C) · script symbole + VS Code · retour arrière doc APK

## 📝 Backlog v2 (noté en session 18)

- [x] **Piste caméra dans la Timeline** — ✅ livré 12/11 : piste TOUJOURS visible en scène racine (même sans clé — c'est elle qui pose la 1re clé), bouton + = clé à l'image courante, double-clic image vide = poser / double-clic sur clé = supprimer, glisser = déplacer (contraintes de voisines), clic droit = cycle d'easing avec pastille colorée (easing-easeIn/Out/InOut), readout du zoom résolu à l'image courante dans la ligne. E2E `repro_e2e_camera_track.mjs` (v1, doc avec clés) toujours vert + `repro_e2e_camera_track2.mjs` 12/12 (doc SANS caméra) ; régressions mask 14/14 (sélecteurs positionnels corrigés), grid/onion/theme/guidesnap/scrollbars/touch_pan/projectopen/videoexport/guide OK.
- [x] **`Scene.camera` dans l'API scripts** — ✅ livré 12/11 : `Scene.camera` (x/y/zoom/rotation en lecture = état résolu à l'image courante, `hasKeyframes`, `set({...})` = pose une clé caméra à l'image courante, `remove()`) dans le runtime éditeur (sceneRuntime.js, scène racine) ET dans le bootstrap exporté (exportHTML.js, écrit DATA.camera, rendu via resolveCameraAtFrame/applyCameraToContext). Autocomplétion CodeMirror + référentiel docs v2 à jour. E2E `repro_e2e_scene_camera.mjs` 12/12 (éditeur : lecture f0/f10, set+read-after-write, remove, rendu scaleX=zoom en lecture ; export HTML : set+read EXPCAM2.5, 0 pageerror).
- [x] **Caméra v2** — ✅ livré 21/11 (session 50, branche TweenJS_camera.V.0.1) : parallaxe par calque (layer.parallax 0..1, bouton timeline, Group Konva par calque + caméra interpolée, runtime différentiel canvas), édition à travers la caméra (toggle cam-view, coordonnées doc inchangées), lien vivant FSA aussi sur les scripts d'image (kf.scriptFile, key frame:layer:kf), watch par polling 2 s des fichiers liés. Harnais 6/6 + E2E parallaxe 4/4 + E2E cam-view 5/5 + E2E frame-link 4/4. Hors Chromium, la lecture disque reste impossible sans serveur local (documenté).
- [x] **v2 masque : masques imbriqués + masque animé** — ✅ livré 21/11 (session 48, branche TweenJS_workflow.V.0.2) : computeMaskChain (chaîne externe->interne, un calque peut être mask+masked), rendu éditeur par groupe de chaîne (un dest-in par masque), runtime canvas offscreen en cascade, un calque mask+masked rendu en silhouette seule (sauf sélectionné). Masque animé = tween sur le calque masque, suivi frame par frame (éditeur + lecture). Harnais 9/9 + E2E v2 7/7 + non-régression E2E mask 14/14. · v2 guide ✅ livré 21/11 (session 49) : orientation selon la tangente (layer.guideOrient, bouton timeline, angleAt dans samplePath, resolve.js + runtime) + plusieurs calques guidés sur un même guide (déjà OK, validé E2E). Harnais 7/7 + E2E 9/9 + non-régression guide 21/21 + E2E 8/8.

## ⚙️ Améliorations pinceau

- [x] **5 nouveaux patterns de pinceau** — ✅ livré 09/11 : crayon, marqueur, aérographe, pinceau sec, craie (lignée Animate CC / Sketchbook), géométrie déterministe (grain par index, jamais Math.random). Harnais 63/63 + E2E 20/20 (dist + vanilla).
- [x] **Sensibilité à la pression du stylet** — ✅ livré 09/11 : toggle « Pression (stylet) » + sensibilité 0–100 % dans le panneau Pinceau, lu via PointerEvent.pressure (listener pointer sur le conteneur, Konva 9 émettant un MouseEvent sans pressure). Harnais 19/19 + E2E 7/7 (dist + vanilla, touch CDP avec force).
- [x] **Archives en ligne (./Archives, clé `?adm=4321`)** — ✅ livré 10/11 : section « En ligne » dans le menu Archives visible uniquement avec la clé (bouton « Sauvegarder en ligne » + liste/ouvrir/supprimer), endpoints `/api/archives` dans dev-server.py protégés par la clé (403 sinon, anti path-traversal), proxy Vite `/api` → dev-server.py, fallback téléchargement si hébergement statique. E2E 14/14 + curl (403/CRUD/traversal) + fallback vérifié.
- [x] **Texture bitmap + éclaboussures (spatter)** — ✅ livré 21/11 (session 47, branche TweenJS_workflow.V.0.2) : texture = asset image en mosaïque (fillPatternImage éditeur Konva, createPattern runtime canvas), éclaboussures = spatterDots() déterministe le long du core, aperçu live, panneau Pinceau (select Texture + checkbox/intensité). Harnais 9/9 + E2E 10/10, régressions pinceau 63/63 + 19/19.

## 🖱️ Zone de travail

- [x] **Colonne des calques escamotable + infobulle du nom** — ✅ livré 18/11 (session 39) : bouton `panelLeft` en tête de la toolbar timeline → classe `layers-hidden` sur `#timeline` (header + options masqués, `.tl-body` en `0px 1fr`, pistes pleine largeur), pref `timelineLayersHidden` persistée (repliée par défaut sur téléphone) ; `title` du `.layer-name` = nom complet + « double-clic pour renommer ». E2E `repro_e2e_layers_col.mjs` 15/15 ; régressions scrollbars 22/22, mask 14/14, camera_track2 OK.

- [x] **Scrollbars H/V quand la scène déborde** — ✅ livré 12/11 : `#stage-container` est lui-même le scroller (`overflow:auto`, `max-width/height:100%` dans `#stage-wrap`, centrage « sûr » par `margin:auto` — avec l'ancien `justify-content:center`, le débordement haut/gauche était coupé et inatteignable). Scrollbars natives dès que la feuille dépasse (zoom ou fenêtre étroite), plein écran compris (natif + repli CSS). Le pan (outil main) passe par le scroll natif (plus de transform CSS) : les scrollbars reflètent toujours la vue. Règles épinglées dans `#stage-wrap` (hors du scroller), graduations re-tracées à chaque scroll. Zoom (molette Ctrl / boutons) ancré au curseur / au centre via `applyZoom(anchor)`. E2E 22/22 (`repro_e2e_scrollbars.mjs`) + `repro_e2e_touch_pan.mjs` TOUS OK (pan tactile+souris, hors plein écran et en plein écran CSS) ; régressions grid/theme/guidesnap/onion/mask/projectopen/videoexport/camera_track/click OK. NB : repro_e2e_warp échoue P2/P3/P4 AUSSI sans ces changements (préexistant sur ce poste Linux).

## 🆕 Session 46 (06/12/2026)

- [x] **Boîte « Scène courante »** — accordéon par calques dans Bibliothèque/Scripts/Propriétés (`src/ui/SceneTree.js`), clic sur un élément = sélection dans la scène. E2E 8/8 (`repro_e2e_scenetree.mjs`), non-régression layers_col 15/15.
- [x] **Fix « Compiler un HTML »** — virgule orpheline dans les registres vides (`__tjsChild`) tuait `tweenjsStart()` (`exportCompiled.js`, fix `regBlock`). E2E 7/7 classique + compilé, navigation laby 7/7.
- [x] **Doc : sommaire en hyperliens** — ancres `chap1..14` + liens internes HTML **et PDF** (14 liens vérifiés), sync 3 emplacements (md5 1bc7799a…).
- [x] **Démo IIB 16:9** — `_wrk_mistral_mem/IIB_livre_16x9.test.json` : 5 scènes 1600×900, labyrinthe 2,5D raycasting en dernière frame, fix canvas fantôme à l'arrêt de lecture. E2E éditeur 4/4.
- [x] **Déploiements** — Electron AppImage (md5 6eb67b95… ×2) + APK flux canonique (md5 dcd3184b… ×4), 0 APK niché.

## 🎨 Backlog brosses (fusion de l'ancien todo.txt, 06/12/2026)

- - [x] Color dans la version mobile (color panel <-- personnel) -- Done Mistral 2026
- - [x] Timeline doit être scollable horizontallement -- Done Mistral 2026

-- Brosses prevues (inspirees Krita / Autodesk Sketchbook) --
Nouveaux motifs :
- [x] Copic / marqueur alcool (translucide alpha 0.55) -- Done Mistral 2026
- [x] Aquarelle a bords humides (bavure + granulation, 2 tons : core + bordure humide assombrie) -- Done Mistral 06/12 (session 47, motif 'watercolor')
- [x] Encre avec bavure (ink bleed, bords plumeux) -- Done Mistral 2026
- [x] Pastel gras (texture poudreuse, alpha 0.85) -- Done Mistral 2026
- [x] Bombe aerosol (bouffees douces alpha 0.28 + spatter) -- Done Mistral 2026
- [x] Tampons le long du trace (formes etoile/feuille/herbe/point, le long de l'arc, deterministes) -- Done Mistral 06/12 (session 47, motif 'stamp' + forme + espacement regglable)
- [x] Brosse a poils / bristles (5 sous-traits fins en eventail) -- Done Mistral 2026
- [x] Hachures (remplissage pattern de lignes diagonales, vectoriel) -- Done Mistral 2026
- [x] Double trait (2 sous-polygones paralleles) -- Done Mistral 2026
- [x] Neon / glow (halo shadowBlur, editeur + export) -- Done Mistral 2026
- [x] Surligneur (bande large alpha 0.35) -- Done Mistral 2026
Fonctionnalites transversales :
- [x] Jitter (variation deterministe de largeur a chaque point, 0..100 %) -- Done Mistral 2026
- [x] Espacement (spacing) des tampons -- Done Mistral 06/12 : 1..100 % de la taille (100 % = tampons jointifs), champ brushSpacing, E2E 25/50/100 % verifies
- [x] Symetrie (miroir H / V / H+V / radial 4x autour du centre) -- Done Mistral 2026
- [ ] Gomme / doigt smudge / color smudge -- EXCLU : necessite une couche raster, on reste vectoriel
- [x] Degrade de couleur le long du trait -- Done Mistral 06/12 (session 47) : quad par segment, lerp couleur depart -> couleur d'arrivee (brushGradient + brushGradientColor), editeur + runtime

---

## 🦴 Branche TweenJS_bones.V.0.1 — Bones déformant des objets Bézier (créée 15/12/2026 depuis workflow.V.0.3)

Contexte : le skinning existe déjà pour les formes `path`/`line` (points d'ancrage déformés par `calculateBoneWeightsForPoint` + `applyBoneTransformToPoint` dans `core/model.js`, branché dans `Stage.js` renderInto). **Il manque la déformation des poignées Bézier (cIn/cOut)** — seules les ancres bougent, les courbes restent droites entre les points. Feature flag `ENABLE_BONES = false` dans `src/config.js`.

- [x] **Activer ENABLE_BONES** — passer le flag à `true` dans `src/config.js`, vérifier que l'outil boneChain réapparaît dans la toolbar et que rien ne casse (régressions E2E à rejouer).
- [x] **Déformer les poignées cIn/cOut** — dans `Stage.js` renderInto, quand un point a des poignées Bézier (`cIn`/`cOut`), appliquer aussi `applyBoneTransformToPoint` sur chaque poignée (pas seulement sur le point d'ancrage). Le poids du point s'applique à ses poignées.
- [x] **Contrainte de symétrie des poignées** — option pour garder cIn/cOut symétriques après déformation (miroir par rapport à l'ancre), comme Animate. Champ `el.smoothHandles` ou pref globale.
- [x] **Poids par point éditables** — panneau Propriétés : pour une forme skinnée, afficher les poids de chaque point (liste ou heatmap overlay) et permettre de les éditer (0..1 par bone du squelette). Stockage : `el.pointWeights = [{pointIndex, boneId, weight}]`.
- [x] **Lissage du poids le long de la courbe** — interpolation linéaire du poids entre les points d'ancrage pour éviter les cassures visuelles sur les longs tracés (évite les angles durs là où le poids change brutalement).
- [x] **IK sur la courbe entière** — quand un bone cible est déplacé (IK CCD dans `solveIK`), recalculer les poignées Bézier pour que la courbe suive la nouvelle pose du squelette, pas seulement les ancres.
- [x] **Runtime exporté** — répercuter la déformation des poignées dans `tweenRuntime.js` (copie autonome de `calculateBoneWeightsForPoint`/`applyBoneTransformToPoint` + gestion cIn/cOut), couvrir HTML/compilé/PNG/objet de jeu.
- [x] **Onion skin des formes déformées** — les fantômes onion (bleu/rouge) doivent montrer la forme déformée par les bones à chaque frame voisine, pas la forme de base.
- [x] **Tween + bones combinés** — un élément peut être à la fois tweené (position globale) et skinné (déformation locale par les bones) : le tween déplace l'ensemble, les bones déforment localement. Vérifier l'ordre d'application (tween d'abord, puis skinning local).
- [x] **E2E** — repro_e2e_bones_bezier.mjs : tracer une courbe Bézier à 3 points avec poignées, poser un squelette 2 bones, déplacer le bone enfant, vérifier que les poignées cIn/cOut suivent (pas juste les ancres), en édition ET en lecture ET en export HTML.

---

*Règles : développement ADDITIF par défaut · AVANT chaque commit+push : synchroniser Animate_JS_PureVanilla (build:vanilla → cp bundle → cp style.css/README/docs/index.html) · builds dans l'ordre (vanilla → main) · déploiement production = JAMAIS par l'assistant (c'est l'utilisateur qui le fait) · push git = origin (GitHub) sur demande explicite · APK régénéré seulement sur demande explicite.*
