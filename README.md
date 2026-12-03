# Turonet Lab

Panel personal para estudiar 1º de ASIR y controlar tu homelab de Proxmox desde el mismo sitio.

- **Máquinas**: tus VMs y contenedores LXC en tiempo real (CPU, RAM, IP, tiempo encendidas), botones para encender, apagar y reiniciar, y gráficas históricas (CPU, RAM, red y disco de la última hora, 24 h, 7 días, 30 días o 1 año) de cada máquina y del servidor.
- **Asignaturas**: módulos y temas, con tu progreso.
- **Horario y notas**: tu horario semanal (qué clase toca ahora y la siguiente, también en el Dashboard) y tus notas por evaluación con sus porcentajes: media, nota final y lo que te falta para aprobar.
- **Tareas y exámenes**: tablero con arrastrar y soltar. Cada práctica se puede vincular a la VM donde la haces.
- **Apuntes**: procedimientos con comandos y bloques de código copiables.
- **Estudio**: temporizador pomodoro y estadísticas de horas.
- **Herramientas**: calculadora de subredes, conversor, diagnóstico de red (ping, puertos, DNS, traceroute desde el servidor), monitor de servicios, inventario de red, chuletas de comandos (Linux, PowerShell, Cisco IOS y las tuyas) y Wake-on-LAN.
- **Buscador global (Ctrl K)**: encuentra páginas, tareas, apuntes, asignaturas, tus próximas clases, máquinas, equipos de la red (por nombre o IP), servicios vigilados y comandos de las chuletas (Enter los copia). También entiende órdenes: `encender pfsense`, `apagar debian`, `reiniciar 101`, `ping 192.168.19.1`, `puertos pihole`, `dns google.com`, `traceroute 8.8.8.8`, y acciones rápidas como nueva tarea, escanear la red o cambiar de tema. Apagar y reiniciar siempre piden confirmación. En el móvil se abre con la lupa de arriba.
- **App móvil**: se instala en el móvil como una app (PWA), con barra de navegación inferior.

```
Navegador  ──►  Turonet Lab (Node + Express)  ──►  API de Proxmox (puerto 8006, con token)
                        │
                        └──►  SQLite (data/turonet-lab.db): asignaturas, tareas, apuntes, sesiones
```

El token de Proxmox solo lo conoce el servidor. El navegador nunca lo ve.

---

## 1. Arrancarlo en tu PC

Necesitas **Node.js 22.13 o superior** (`node --version`).

```bash
npm install
npm run dev
```

Abre **http://localhost:5174**. Sin configurar nada arranca en **modo demo**, con máquinas de ejemplo.

---

## 2. Conectar tu Proxmox

### Crear el token

Entra en tu Proxmox → nodo → **Shell** y ejecuta:

```bash
# Rol con lo justo: ver máquinas y nodo, y encender/apagar
pveum role add TuronetLab -privs "VM.Audit VM.PowerMgmt Sys.Audit Datastore.Audit VM.Snapshot VM.Snapshot.Rollback"

# Usuario propio para el panel (no uses root)
pveum user add turonetlab@pve --comment "Panel Turonet Lab"
pveum acl modify / -user turonetlab@pve -role TuronetLab

# Token con permisos separados y su propio permiso
pveum user token add turonetlab@pve panel --privsep 1
pveum acl modify / -token 'turonetlab@pve!panel' -role TuronetLab
```

El comando `token add` muestra un **value** (el secreto). **Solo se ve una vez**: cópialo.

> Si solo quieres **ver** las máquinas, sin poder apagarlas, quita `VM.PowerMgmt` del rol. Sin `VM.Snapshot` y `VM.Snapshot.Rollback` no podrás crear ni restaurar snapshots desde el panel.

**¿Ya tenías el rol creado de antes?** Para los snapshots, añádele los dos permisos nuevos (Proxmox VE 8):

```bash
pveum role modify TuronetLab -privs "VM.Audit VM.PowerMgmt VM.Monitor Sys.Audit Datastore.Audit VM.Snapshot VM.Snapshot.Rollback"
```

(En Proxmox VE 9 cambia `VM.Monitor` por `VM.GuestAgent.Audit`.)

### Ver la IP de las VMs (opcional)

Las IPs de los **contenedores LXC** salen solas. Para las **VMs** hace falta el agente de QEMU:

1. Dentro de la VM: `sudo apt install qemu-guest-agent && sudo systemctl enable --now qemu-guest-agent`
2. En Proxmox: VM → **Options** → **QEMU Guest Agent** → activar, y apagar y encender la VM.
3. Dale al rol el permiso para leer el agente:
   - Proxmox VE 8: `pveum role modify TuronetLab -privs "VM.Audit VM.PowerMgmt Sys.Audit Datastore.Audit VM.Monitor"`
   - Proxmox VE 9: `pveum role modify TuronetLab -privs "VM.Audit VM.PowerMgmt Sys.Audit Datastore.Audit VM.GuestAgent.Audit"`

### Configurar el panel

Copia `.env.example` como `.env` y rellena:

```ini
PROXMOX_URL=https://192.168.1.10:8006
PROXMOX_TOKEN_ID=turonetlab@pve!panel
PROXMOX_TOKEN_SECRET=el-value-que-copiaste
PROXMOX_INSECURE=true
```

Reinicia (`Ctrl+C` y `npm run dev`). En **Ajustes** pulsa **Probar**: debe salir "Conectado".

| Mensaje | Qué revisar |
|---|---|
| 401 | `PROXMOX_TOKEN_ID` o `PROXMOX_TOKEN_SECRET` mal copiados |
| 403 | Al token le falta algún permiso (comandos `acl modify` de arriba) |
| Tiempo agotado / ECONNREFUSED | IP o puerto de `PROXMOX_URL`, o un firewall en medio |

---

## 3. Desplegarlo en un contenedor LXC de tu Proxmox

Así está siempre encendido y accesible desde cualquier equipo de tu red, o desde fuera a través de tu VPN.

### 3.1 Crear el contenedor

1. Plantilla: nodo → **local** → **Plantillas CT** → **Plantillas** → `debian-12-standard` → Descargar.
2. Botón **Crear CT**:
   - **General**: un ID libre (por ejemplo `103`), hostname `turonet-lab`, contraseña de root, **Contenedor sin privilegios** marcado.
   - **Plantilla**: `debian-12-standard`.
   - **Discos**: 4 GB · **CPU**: 1 núcleo · **Memoria**: 512 MB (swap 512).
   - **Red**: `vmbr0`, IPv4 **estática**, por ejemplo `192.168.1.70/24`, con tu puerta de enlace (la del nodo: Sistema → Red).
   - Confirma y arráncalo.
3. En el contenedor → **Opciones** → **Iniciar al arrancar** = Sí, para que vuelva solo tras reiniciar el Proxmox.

Antes de usar una IP, comprueba que nadie la tiene (desde tu PC: `ping 192.168.1.70` no debe responder).

### 3.2 Llevar el proyecto al contenedor

**Opción A: con Git (recomendada).** Dentro del contenedor:

```bash
apt update && apt install -y git
git clone https://github.com/TuronetSL/turonet-lab.git /opt/turonet-lab
```

**Opción B: sin Git.** En tu PC (PowerShell, dentro de la carpeta que contiene `turonet-lab`), empaqueta sin `node_modules`, sin datos y sin tu `.env`:

```powershell
tar -czf turonet-lab.tar.gz --exclude=node_modules --exclude=data --exclude=.env --exclude=dist --exclude=.claude turonet-lab
scp turonet-lab.tar.gz root@IP-DE-TU-PROXMOX:/root/
```

**En la Shell del nodo Proxmox**, mételo en el contenedor con `pct push` y descomprímelo:

```bash
pct push 103 /root/turonet-lab.tar.gz /opt/turonet-lab.tar.gz
pct exec 103 -- tar -xzf /opt/turonet-lab.tar.gz -C /opt
```

### 3.3 Instalar

**Dentro del contenedor** (su **Consola**, o `pct enter 103` desde el nodo):

```bash
bash /opt/turonet-lab/deploy/install.sh
```

El script instala Node.js 22, crea un usuario de sistema `turonet` (el servicio no corre como root), instala dependencias, compila la web y registra el servicio systemd `turonet-lab`.

La primera vez te pedirá rellenar la configuración:

```bash
nano /opt/turonet-lab/.env
```

- `PROXMOX_URL`, `PROXMOX_TOKEN_ID` y `PROXMOX_TOKEN_SECRET`: los mismos que en tu PC.
- `HOST=0.0.0.0`: ya viene puesto, para que se pueda entrar desde la red.
- `PANEL_PASSWORD`: **obligatoria aquí**, porque el panel puede apagar máquinas.

```bash
systemctl start turonet-lab
systemctl status turonet-lab
```

Abre **http://192.168.1.70:3001** (la IP de tu contenedor).

### 3.4 Pasar tus datos del PC al contenedor

En el panel de tu PC: **Ajustes → Exportar copia de seguridad**. En el panel del contenedor: **Ajustes → Importar copia**.

### 3.5 Comandos útiles

```bash
systemctl status turonet-lab          # ¿está funcionando?
journalctl -u turonet-lab -f          # ver los logs en directo
systemctl restart turonet-lab         # reiniciar (por ejemplo, tras cambiar .env)
```

### 3.6 Actualizar a una versión nueva

Si lo instalaste con Git, dentro del contenedor:

```bash
bash /opt/turonet-lab/deploy/update.sh
```

Descarga los cambios de GitHub (`git pull`), recompila y reinicia el servicio. Tu `.env` y tus datos (`data/`) se conservan.

Sin Git: repite la opción B del paso 3.2 y vuelve a ejecutar `bash /opt/turonet-lab/deploy/install.sh`.

### 3.7 Flujo de trabajo con Git

1. Haces cambios en tu PC y los pruebas con `npm run dev`.
2. `git add -A` → `git commit -m "Qué he cambiado"` → `git push`.
3. En el contenedor: `bash /opt/turonet-lab/deploy/update.sh`.

> Para practicar más: pon Nginx delante con HTTPS, crea un registro DNS `lab.turonet.local`, o limita con el cortafuegos de Proxmox el puerto 3001 a tu red local y a la de WireGuard.

---

## 4. Importar tareas desde Moodle (opcional)

El panel puede leer el calendario de tu Moodle y crear solas las tareas y exámenes.

1. En Moodle: **Calendario → Importar o exportar calendarios → Exportar calendario**.
2. Elige **Todos los eventos** e **Intervalo personalizado**, y pulsa **Obtener URL del calendario**.
3. Pon esa URL en el `.env` como `MOODLE_ICAL_URL=...` y reinicia (`systemctl restart turonet-lab`).

La URL lleva un código privado (`authtoken`): trátala como una contraseña y no la subas a GitHub.

Cómo funciona:
- Se sincroniza al arrancar y después cada hora (`MOODLE_SYNC_MINUTES`). En **Ajustes → Moodle** hay un botón para sincronizar al momento.
- Cada curso de Moodle (p. ej. `ASIR1-ISOII`) se asigna a tu asignatura por sus siglas; puedes corregirlo en Ajustes.
- Lo que tenga *examen*, *prueba* o *parcial* en el título entra como **Examen**; *práctica* como Práctica; el resto como Tarea.
- Una entrega "a las 00:00" cuenta como del día anterior (es lo que quiere decir el profesor).
- Lo que ya había vencido al importarlo entra como **Entregada**.
- **Respeta tus cambios**: estado, tipo y título no se tocan. Si el profesor cambia la fecha en Moodle, se actualiza (salvo que la hayas movido tú).
- Solo lee: nunca envía nada a Moodle. La URL se queda en el servidor y no llega al navegador.

**Detectar lo que ya has entregado (opcional).** El calendario no dice si una tarea está entregada. Con la clave de la app de Moodle, el panel lo consulta en cada sincronización y marca como **entregadas** las tareas que ya subiste y los cuestionarios que ya hiciste (nunca desmarca nada):

1. En Moodle: tu foto → **Preferencias** → **Claves de seguridad** → copia la clave de *Moodle mobile web service* (si no está, inicia sesión una vez en la app de Moodle del móvil).
2. Añádela al `.env` como `MOODLE_WS_TOKEN=...` y reinicia.

Sin la clave, marca las tareas a mano: con el círculo ✓ en la web o con el botón **✅ Hecha** del bot. Lo hecho se ve tachado y deja de contar como pendiente.

## 5. Avisos por Telegram (opcional)

1. En Telegram, abre **@BotFather**, envía `/newbot`, ponle un nombre y un usuario que acabe en `bot`.
2. Copia el **token** que te da y ponlo en el `.env` como `TELEGRAM_BOT_TOKEN=...`. Reinicia el servicio.
3. En el panel: **Ajustes → Telegram → Vincular mi Telegram** → **Abrir Telegram y vincular** → pulsa **Iniciar** en el chat del bot.

Qué hace:
- **Resumen diario** a la hora que elijas: entregas de hoy y mañana, exámenes de la semana y lo que va fuera de plazo.
- **Moodle**: te avisa cuando aparece una entrega nueva.
- **Máquinas**: alerta si una VM o contenedor se apaga sin que lo hayas hecho desde el panel, o si se pierde la conexión con Proxmox (y cuando vuelve).
- **Alertas del homelab** (se comprueban cada 2 minutos):
  - Un almacenamiento de Proxmox (`local`, `local-lvm`…) o el disco de un contenedor LXC pasa del umbral (90 % por defecto).
  - La RAM o la CPU del servidor se quedan altas un rato (90 % durante 10 min por defecto; los picos cortos no avisan).
  - Proxmox se ha reiniciado.
  - Falla una copia de seguridad (vzdump) u otra tarea de Proxmox, o termina con avisos.
  - El certificado HTTPS del panel caduca en 30, 14, 7, 3 o 1 días, o ya ha caducado.

  Cada alerta llega una vez cuando empieza y otra cuando se soluciona. Los umbrales se cambian en **Ajustes → Alertas del homelab**, donde también ves los problemas activos y los últimos avisos. Los problemas activos salen además en la campana de arriba, aunque no uses Telegram. Necesita `Sys.Audit` y `Datastore.Audit` en el rol del token (ya vienen en el de la sección 2).
- **Comandos**: `/hoy`, `/semana`, `/examenes`, `/maquinas`, `/alertas`, `/moodle`, `/ayuda`.

El bot solo responde al chat vinculado con el código de 6 cifras (válido 10 minutos), así que nadie más puede usarlo. Funciona sin abrir puertos: es el servidor el que pregunta a Telegram por los mensajes nuevos.

## 6. Snapshots

En **Máquinas → (una máquina) → Snapshots** puedes crear un punto de restauración antes de una práctica, volver a él si rompes algo, o borrarlo. En las VMs encendidas puedes guardar también la RAM. Necesita los permisos `VM.Snapshot` y `VM.Snapshot.Rollback` (ver sección 2) y un almacenamiento que admita snapshots (`local-lvm` thin, ZFS, Ceph…; el LVM normal no). El contenedor del propio panel no se puede restaurar desde el panel: hazlo desde la web de Proxmox.

## 7. Herramientas de red y Wake-on-LAN

- **Monitor de servicios**: comprueba cada minuto (o lo que elijas, desde 20 s) que tus servicios responden: webs HTTP/HTTPS (con código esperado y texto que debe aparecer), puertos TCP (SSH, bases de datos, RDP…), ping y servidores DNS (con la respuesta esperada). Guarda 30 días de historial, calcula la disponibilidad (24 h, 7 y 30 días) y apunta cada caída con su duración. Lo da por caído tras varios fallos seguidos (2 por defecto) para no dar falsas alarmas, y avisa por Telegram al caer y al recuperarse, y si un certificado HTTPS caduca en menos de 14 días. Acepta certificados autofirmados como el de Proxmox. Hay plantillas para los servicios típicos y un botón **Probar** para comprobarlo antes de guardar. El Dashboard muestra un resumen.

- **Inventario de red**: el servidor hace ping a toda tu red (cada 15 min por defecto) y lee su tabla ARP, así que también ve los equipos que bloquean el ping. Muestra IP, MAC, fabricante y nombre (DNS inverso o NetBIOS). Le puedes poner nombre, tipo y notas a cada equipo. Si aparece uno desconocido, se marca como **Nuevo** y te avisa por Telegram (Ajustes → Avisos por Telegram). El primer escaneo da todo por conocido. La lista de fabricantes (de Wireshark, unos 3 MB) se descarga en `data/manuf.txt` y se renueva cada 60 días. Los móviles suelen usar una **MAC privada** (aleatoria), que no dice el fabricante y puede cambiar.

- **Mapa de red**: un esquema de tu red que puedes editar. **Generar desde el inventario** lo monta solo: Internet, el router (la puerta de enlace del servidor), el servidor Proxmox con sus VMs y contenedores, y el resto de equipos del inventario. Después lo cambias a tu gusto: arrastra los equipos, pulsa uno para editarlo (nombre, tipo, IP, a qué está conectado, si es por cable, Wi-Fi o virtual), añade lo que el inventario no ve (switches, puntos de acceso…) o quítalo. Cada equipo vinculado al inventario o a una VM se ve encendido o apagado. **Completar desde el inventario** añade solo lo que falte; **Ordenar automáticamente** vuelve a colocarlo todo.

- **Diagnóstico de red**: el ping, el escaneo de puertos, las consultas DNS y el traceroute se lanzan **desde el servidor** (el contenedor), no desde tu navegador. `install.sh` instala `ping` y `traceroute` y permite el ping al usuario del servicio. Úsalo solo con equipos de tu red.
- **Wake-on-LAN**: guarda tus equipos (nombre, MAC, broadcast) y enciéndelos con un clic. El equipo debe tener WoL activado en la BIOS y en la tarjeta de red, y estar en la misma red que el contenedor (o indica el broadcast de su red).

## 8. App en el móvil (PWA + HTTPS)

Los móviles solo instalan una web como app si va por **HTTPS**. `install.sh` crea la primera vez tu propia autoridad de certificados (`certs/ca.crt`) y un certificado para el panel, y lo activa en el puerto **3443**. A partir de ahí, si entras por `http://…:3001` el panel te manda solo a `https://…:3443` (para quitarlo: `HTTPS_REDIRECT=false` en `.env`).

1. En cada dispositivo nuevo, descarga la CA desde `http://<ip-del-contenedor>:3001/turonet-ca.crt` (esa dirección no redirige, para poder bajarla antes de confiar en el HTTPS) e instálala: en Windows, como «Entidades de certificación raíz de confianza»; en iPhone, además, activa la confianza total. Los pasos de Android e iPhone están en **Ajustes → App móvil**. Luego abre `https://<ip>:3443`.
2. Chrome: **⋮ → Instalar aplicación** · Safari: **Compartir → Añadir a pantalla de inicio**.

Para acceder por otra IP o nombre (p. ej. la IP de WireGuard), regenera el certificado añadiéndolos (la CA no cambia, no hay que reinstalarla en el móvil):

```bash
bash /opt/turonet-lab/deploy/make-cert.sh 10.8.0.5 lab.lan
systemctl restart turonet-lab
```

La clave de la CA (`certs/ca.key`) se queda en el contenedor y no se sube a GitHub. Quien la tuviera podría crear certificados en los que confiaría tu móvil: no la copies a ningún sitio.

## Seguridad

- **No lo abras a Internet** (sin redirigir puertos en el router). Si quieres entrar desde fuera, usa una VPN como WireGuard o Tailscale.
- `HOST=127.0.0.1` (por defecto) = solo accesible desde el propio equipo. `HOST=0.0.0.0` = desde toda tu red.
- El token tiene solo los permisos del rol `TuronetLab`, nunca los de root.
- El panel **no deja apagar ni reiniciar el contenedor donde se ejecuta**, para que no te quedes sin él. Lo detecta por el hostname; si lo cambiaste, pon `SELF_VMID=<id>` en `.env`.
- `.env`, `data/` y `certs/` están en `.gitignore`: no los subas a GitHub.

## Copias de seguridad

- Desde el panel: **Ajustes → Exportar copia de seguridad** (descarga un `.json`).
- O copia el archivo `data/turonet-lab.db` (mejor con el servicio parado).

## Estructura

```
server/
  index.js     API REST (Express): rutas, contraseña, sirve la web compilada
  db.js        Esquema SQLite, consultas y datos iniciales de 1º ASIR
  proxmox.js   Cliente de la API de Proxmox + modo demo
  nettools.js  Ping, puertos, DNS, traceroute y Wake-on-LAN
  netscan.js   Inventario de red: barrido, ARP, fabricantes y avisos
  netmap.js    Mapa de red: generarlo desde el inventario y Proxmox, posiciones
  monitor.js   Monitor de servicios: comprobaciones, historial, caídas y avisos
  health.js    Alertas del homelab: discos, RAM/CPU, reinicios, tareas fallidas y certificado
src/
  data.jsx     Llamadas a la API y estado compartido
  pages/       Dashboard, Máquinas, Asignaturas, Horario y notas, Tareas, Apuntes, Estudio, Ajustes
  components/  Componentes reutilizables (tarjetas, modales, gráficos…)
```

Tablas: `subjects` → `topics` (1:N, borrado en cascada) · `tasks` (FK a subjects, topics y VMID) · `notes` · `sessions` · `vm_meta` (tus notas por VMID) · `schedule` (horario) · `grade_items` (notas por evaluación, opcionalmente vinculadas a una tarea) · `snippets` (tus comandos) · `wol_devices` · `network_devices` (inventario de red) · `map_nodes` (mapa de red) · `monitors`, `monitor_checks`, `monitor_incidents` (monitor de servicios) · `settings` (clave/valor).
Ábrelas con `sqlite3 data/turonet-lab.db` o con DB Browser for SQLite: buen material para Gestión de Bases de Datos.
