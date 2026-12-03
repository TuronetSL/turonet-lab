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

echo "==> Herramientas de red (ping, traceroute, ip) para Diagnóstico e Inventario de red"
missing=""
command -v ping >/dev/null 2>&1 || missing="$missing iputils-ping"
command -v traceroute >/dev/null 2>&1 || missing="$missing traceroute"
command -v ip >/dev/null 2>&1 || missing="$missing iproute2"
if [ -n "$missing" ]; then apt-get update -qq && apt-get install -y $missing; fi
# Let non-root users (the service runs as 'turonet') send ping without raw sockets
echo 'net.ipv4.ping_group_range = 0 2147483647' > /etc/sysctl.d/99-turonet-lab.conf
sysctl -q -p /etc/sysctl.d/99-turonet-lab.conf 2>/dev/null || echo "    (no se pudo ajustar ping_group_range; si el ping falla, revisa los permisos del contenedor)"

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
# HTTPS certificate (for the phone app): created once, kept on updates
if [ ! -f certs/server.crt ]; then bash deploy/make-cert.sh; fi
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
  sleep 3
  # Safety net: if this container doesn't allow the ping permission (CAP_NET_RAW), run without it
  if ! systemctl is-active --quiet turonet-lab && grep -q '^AmbientCapabilities' /etc/systemd/system/turonet-lab.service; then
    echo "    El servicio no arranca con permiso de ping; lo arranco sin él"
    sed -i '/^AmbientCapabilities/d' /etc/systemd/system/turonet-lab.service
    systemctl daemon-reload
    systemctl restart turonet-lab
    sleep 2
  fi
  systemctl --no-pager --lines=5 status turonet-lab || true
fi
echo
echo "Abre http://$ip:$port desde cualquier equipo de tu red."
if grep -q '^TLS_CERT_FILE=' .env; then
  hport=$(grep -E '^HTTPS_PORT=' .env | cut -d= -f2); hport=${hport:-3443}
  echo "App móvil (HTTPS): https://$ip:$hport  — en el panel: Ajustes → App móvil"
fi
