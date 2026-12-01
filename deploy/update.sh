#!/usr/bin/env bash
# Actualiza Turonet Lab a la última versión de GitHub y reinicia el servicio.
# Uso (como root dentro del contenedor):
#   bash /opt/turonet-lab/deploy/update.sh
# Tu .env y tus datos (data/) no se tocan: no están en el repositorio.
set -euo pipefail

APP_DIR=/opt/turonet-lab
cd "$APP_DIR"

# La carpeta es del usuario 'turonet' y git se ejecuta como root: hay que marcarla como segura
git config --global --get-all safe.directory 2>/dev/null | grep -qx "$APP_DIR" || git config --global --add safe.directory "$APP_DIR"

echo "==> Versión actual: $(git log -1 --format='%h %s')"
git fetch --quiet origin
if [ "$(git rev-parse HEAD)" = "$(git rev-parse '@{u}')" ]; then
  echo "    Ya tienes la última versión. Nada que hacer."
  exit 0
fi
echo "==> Cambios nuevos:"
git log --oneline HEAD..'@{u}'
git pull --ff-only --quiet
echo "==> Nueva versión: $(git log -1 --format='%h %s')"

bash deploy/install.sh
