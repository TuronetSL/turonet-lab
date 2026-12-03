#!/usr/bin/env bash
# Crea un certificado HTTPS para el panel firmado por tu propia autoridad (CA privada).
# Hace falta HTTPS para instalar el panel como app en el móvil (PWA).
#
# Uso (como root dentro del contenedor):
#   bash /opt/turonet-lab/deploy/make-cert.sh                 # IPs del contenedor
#   bash /opt/turonet-lab/deploy/make-cert.sh 10.8.0.5 lab.lan  # + IPs/nombres extra (p. ej. WireGuard)
#
# La CA (certs/ca.crt) se conserva entre ejecuciones, así que el móvil solo la instala una vez.
# El certificado del servidor se rehace cada vez (dura 825 días, el máximo que acepta iOS).
set -euo pipefail

APP_DIR=/opt/turonet-lab
CERT_DIR="$APP_DIR/certs"
[ "$(id -u)" -eq 0 ] || { echo "Ejecútalo como root"; exit 1; }
command -v openssl >/dev/null 2>&1 || { apt-get update -qq && apt-get install -y openssl; }

mkdir -p "$CERT_DIR"
cd "$CERT_DIR"

# ——— 1. Autoridad de certificados (solo la primera vez) ———
if [ ! -f ca.key ] || [ ! -f ca.crt ]; then
  echo "==> Creando la autoridad de certificados 'Turonet Lab CA' (10 años)"
  openssl genrsa -out ca.key 4096 2>/dev/null
  openssl req -x509 -new -key ca.key -sha256 -days 3650 -out ca.crt \
    -subj "/CN=Turonet Lab CA/O=Turonet Lab" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign" \
    -addext "subjectKeyIdentifier=hash"
else
  echo "==> Usando la autoridad de certificados existente"
fi

# ——— 2. Nombres e IPs que cubrirá el certificado ———
san="DNS:localhost,IP:127.0.0.1,DNS:$(hostname)"
for ip in $(hostname -I); do
  case "$ip" in *:*) continue ;; esac   # IPv6 de enlace local: fuera
  san="$san,IP:$ip"
done
for extra in "$@"; do
  if [[ "$extra" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then san="$san,IP:$extra"; else san="$san,DNS:$extra"; fi
done

# ——— 3. Certificado del servidor ———
echo "==> Creando el certificado del panel para: ${san//,/ }"
openssl genrsa -out server.key 2048 2>/dev/null
openssl req -new -key server.key -out server.csr -subj "/CN=Turonet Lab/O=Turonet Lab"
cat > server.ext <<EOF
basicConstraints=CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=$san
authorityKeyIdentifier=keyid,issuer
EOF
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -out server.crt -days 825 -sha256 -extfile server.ext 2>/dev/null
rm -f server.csr server.ext

# Private keys readable only by the service user
id turonet >/dev/null 2>&1 && chown -R turonet:turonet "$CERT_DIR"
chmod 600 ca.key server.key
chmod 644 ca.crt server.crt

# ——— 4. Activarlo en el .env ———
env="$APP_DIR/.env"
if [ -f "$env" ]; then
  set_var() { grep -q "^$1=" "$env" && sed -i "s|^$1=.*|$1=$2|" "$env" || echo "$1=$2" >> "$env"; }
  set_var TLS_CERT_FILE certs/server.crt
  set_var TLS_KEY_FILE certs/server.key
  grep -q '^HTTPS_PORT=' "$env" || echo "HTTPS_PORT=3443" >> "$env"
fi

echo
echo "Listo. Huella SHA-256 de tu CA (para comprobar en el móvil):"
openssl x509 -in ca.crt -noout -fingerprint -sha256 | cut -d= -f2
