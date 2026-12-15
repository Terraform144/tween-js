# Mémo anti-gel (OOM) — 06/12/2026 — ✅ RÉSOLU

## Cause du gel du 06/12 00:48-00:58
16 Go RAM, **0 swap** -> OOM killer a tué 2 processus java (Gradle) dans la session
terminal (00:48:00 et 00:54:46), bureau inerte -> crash 00:58.
Déclenché par builds concurrents (2 demons Gradle -Xmx1536m + electron-builder + Vite + navigateur).

## ✅ Fait (06/12, via pkexec — polkit permissif sur la session)
- **zram actif** : /etc/systemd/zram-generator.conf ([zram0] zram-size = min(ram/2, 8192), zstd)
  + `systemctl daemon-reload` + `systemctl start systemd-zram-setup@zram0`
  -> `swapon --show` = /dev/zram0 7,7G prio 100. L'unité est static + liée au boot par le
  générateur : le swap zram sera recréé automatiquement à chaque démarrage.
- **gradle.properties** (android/) : jvmargs -Xmx1536m -XX:MaxMetaspaceSize=512m, workers.max=2, parallel=false
- **Serveurs fermés au démarrage** : `systemctl disable --now sshd cups cups.socket cups.path`
  (ports 2222/631 fermés). Conteneurs docker tempo-light-* : restart=no, stoppés.
  Reste un seul listener : 127.0.0.1:43473 (IPC local Vibe).
- Pour rouvrir : `pkexec systemctl enable --now sshd` / `docker start tempo-light-db-1 tempo-light-app-1`

## Règle de conduite
Builds **séquentiels** (vanilla -> main -> cap sync -> gradlew -> electron-builder), jamais en
parallèle. Gros builds node : NODE_OPTIONS=--max-old-space-size=2048 npm run build
