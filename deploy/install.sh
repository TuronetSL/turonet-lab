#!/usr/bin/env bash
# Instala o actualiza Turonet Lab dentro de un contenedor Debian/Ubuntu.
# Uso (como root, con el proyecto ya en /opt/turonet-lab):
#   bash /opt/turonet-lab/deploy/install.sh
# Se puede ejecutar otra vez para actualizar: conserva tu .env y tus datos.
set -euo pipefail

APP_DIR=/opt/turonet-lab
APP_USER=turonet

[ "$(id -u)" -eq 0 ] || { echo "Ejecútalo como root"; exit 1; }
cd "$APP_DIR"

echo "==> 1/5 Node.js"
need_node=1
if command -v node >/dev/null 2>&1; then
  major=$(node -p 'process.versions.node.split(".")[0]')
  minor=$(node -p 'process.versions.node.split(".")[1]')
  if [ "$major" -gt 22 ] || { [ "$major" -eq 22 ] && [ "$minor" -ge 13 ]; }; then need_node=0; fi
fi
if [ "$need_node" -eq 1 ]; then
  apt-get update
  apt-get install -y curl ca-certificates
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
echo "    Node $(node --version)"

echo "==> 2/5 Usuario de sistema '$APP_USER' (el servicio no corre como root)"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"

echo "==> 3/5 Dependencias y compilación de la web"
npm ci --no-audit --no-fund
npm run build
npm prune --omit=dev --no-audit --no-fund

echo "==> 4/5 Configuración y permisos"
new_env=0
if [ ! -f .env ]; then
  cp .env.example .env
  sed -i 's/^HOST=.*/HOST=0.0.0.0/' .env
  new_env=1
fi
mkdir -p data
chown -R "$APP_USER:$APP_USER" "$APP_DIR"
chmod 600 .env

echo "==> 5/5 Servicio systemd"
install -m 644 deploy/turonet-lab.service /etc/systemd/system/turonet-lab.service
systemctl daemon-reload
systemctl enable turonet-lab >/dev/null

ip=$(hostname -I | awk '{print $1}')
port=$(grep -E '^API_PORT=' .env | cut -d= -f2); port=${port:-3001}
echo
if [ "$new_env" -eq 1 ]; then
  echo "Falta un paso: rellena el archivo de configuración y arranca el servicio:"
  echo "    nano $APP_DIR/.env       (PROXMOX_URL, PROXMOX_TOKEN_SECRET y PANEL_PASSWORD)"
  echo "    systemctl start turonet-lab"
else
  systemctl restart turonet-lab
  sleep 2
  systemctl --no-pager --lines=5 status turonet-lab || true
fi
echo
echo "Abre http://$ip:$port desde cualquier equipo de tu red."
