import express from 'express'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { createServer as createHttpsServer } from 'node:https'
import { resolve as resolvePath } from 'node:path'
import { hostname } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as store from './db.js'
import { createProxmox, POWER_ACTIONS } from './proxmox.js'
import { createMoodle } from './moodle.js'
import { createTelegram } from './telegram.js'
import * as net from './nettools.js'
import { createNetscan } from './netscan.js'
import { createMonitor } from './monitor.js'
import { createHealth } from './health.js'
import * as netmap from './netmap.js'

const app = express()
const pve = createProxmox()
const moodle = createMoodle()
// Machines powered on/off from the panel recently (so Telegram doesn't alert about them)
const recentActions = new Map()
const telegram = createTelegram({ pve, isSelf: (r) => isSelf(r), recentActions, syncMoodle: moodle.configured ? (o) => syncMoodle(o) : null, healthStatus: () => health.status() })

/** Moodle sync + Telegram notice about new tasks. */
async function syncMoodle({ notify = true } = {}) {
  const r = await moodle.sync()
  if (notify) telegram.onMoodleSync(r).catch(() => {})
  return r
}
const monitor = createMonitor({ onChange: (m, info) => telegram.onMonitorChange(m, info), onCertWarning: (m, days) => telegram.onCertWarning(m, days) })
const netscan = createNetscan({ pve, onNewDevices: (list) => telegram.onNewDevices(list) })
const PASSWORD = process.env.PANEL_PASSWORD || ''
const sessions = new Set()

// ——— The container this panel runs in can't be powered off from the panel ———
// Detected by hostname (LXC hostname = its name in Proxmox) or set SELF_VMID in .env.
const SELF_VMID = /^\d+$/.test(process.env.SELF_VMID || '') ? Number(process.env.SELF_VMID) : null
const SELF_NAME = (process.env.SELF_NAME || hostname()).trim().toLowerCase()
function isSelf(r) {
  if (SELF_VMID !== null) return r.vmid === SELF_VMID
  if (pve.mode === 'demo') return r.name === 'turonet-lab'
  return r.type === 'lxc' && String(r.name || '').toLowerCase() === SELF_NAME
}

app.disable('x-powered-by')
app.use(express.json({ limit: '10mb' }))

// ——— Optional password (PANEL_PASSWORD in .env) ———
const hash = (s) => createHash('sha256').update(s).digest()
function getCookie(req, name) {
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`))
  return m ? decodeURIComponent(m[1]) : null
}
const isLogged = (req) => !PASSWORD || sessions.has(getCookie(req, 'tl_session'))
// Over HTTPS the session cookie is marked Secure (never sent over plain HTTP)
const cookieFlags = (req) => `HttpOnly; SameSite=Strict; Path=/${req.secure ? '; Secure' : ''}`

// ——— HTTPS (needed to install the panel as an app on the phone) ———
// deploy/make-cert.sh creates a private CA + certificate and sets TLS_CERT_FILE / TLS_KEY_FILE.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const fromRoot = (f) => (f ? resolvePath(ROOT, f) : '')
const TLS_CERT = fromRoot(process.env.TLS_CERT_FILE)
const TLS_KEY = fromRoot(process.env.TLS_KEY_FILE)
const TLS_CA = fromRoot(process.env.TLS_CA_FILE || 'certs/ca.crt')
const HTTPS_PORT = Number(process.env.HTTPS_PORT) || 3443
const tlsReady = !!(TLS_CERT && TLS_KEY && existsSync(TLS_CERT) && existsSync(TLS_KEY))
const health = createHealth({
  pve, prefs: () => telegram.getPrefs(), notify: (html) => telegram.notify(html), certFile: tlsReady ? TLS_CERT : null,
  timeZone: (process.env.PANEL_TZ || process.env.MOODLE_TZ || 'Europe/Madrid').trim(),
})

// With HTTPS ready, plain HTTP sends you to the HTTPS address (HTTPS_REDIRECT=false turns it off).
// Not for the CA certificate (a new device downloads it before trusting HTTPS) nor for requests from the server itself.
const HTTPS_REDIRECT = tlsReady && process.env.HTTPS_REDIRECT !== 'false'
const isLoopback = (ip = '') => ip === '::1' || ip.startsWith('127.') || ip.startsWith('::ffff:127.')
if (HTTPS_REDIRECT) {
  app.use((req, res, next) => {
    if (req.secure || req.path === '/turonet-ca.crt' || isLoopback(req.socket.remoteAddress)) return next()
    const h = req.hostname || ''
    const host = h.includes(':') && !h.startsWith('[') ? `[${h}]` : h
    if (!host) return next()
    // Temporary redirect (302/307): a permanent one would stay cached in the browser if HTTPS is ever turned off
    res.redirect(req.method === 'GET' || req.method === 'HEAD' ? 302 : 307, `https://${host}:${HTTPS_PORT}${req.originalUrl}`)
  })
}

app.get('/api/auth', (req, res) =>
  res.json({ required: !!PASSWORD, logged: isLogged(req), https: tlsReady ? { port: HTTPS_PORT, ca: existsSync(TLS_CA) } : null }),
)

// The CA certificate is public (it has no private key): the phone downloads it once to trust the panel
app.get('/turonet-ca.crt', (req, res) => {
  if (!existsSync(TLS_CA)) return res.status(404).send('No hay certificado: ejecuta deploy/make-cert.sh')
  res.setHeader('Content-Type', 'application/x-x509-ca-cert')
  res.setHeader('Content-Disposition', 'attachment; filename="turonet-lab-ca.crt"')
  res.send(readFileSync(TLS_CA))
})

app.post('/api/login', async (req, res) => {
  const ok = PASSWORD && timingSafeEqual(hash(String(req.body?.password || '')), hash(PASSWORD))
  if (!ok) {
    await new Promise((r) => setTimeout(r, 600)) // slow down guessing
    return res.status(401).json({ error: 'Contraseña incorrecta' })
  }
  const token = randomBytes(24).toString('hex')
  sessions.add(token)
  res.setHeader('Set-Cookie', `tl_session=${token}; ${cookieFlags(req)}; Max-Age=${60 * 60 * 24 * 30}`)
  res.json({ ok: true })
})

app.post('/api/logout', (req, res) => {
  sessions.delete(getCookie(req, 'tl_session'))
  res.setHeader('Set-Cookie', `tl_session=; ${cookieFlags(req)}; Max-Age=0`)
  res.json({ ok: true })
})

app.use('/api', (req, res, next) => (isLogged(req) ? next() : res.status(401).json({ error: 'Inicia sesión' })))

const wrap = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, res))
  } catch (e) {
    res.status(e.status && e.status < 600 ? e.status : 500).json({ error: e.message || 'Error interno' })
  }
}

// ——— Proxmox ———
const validNode = (n) => /^[a-zA-Z0-9][a-zA-Z0-9.-]{0,62}$/.test(n)
function checkVmParams({ node, type, vmid }) {
  if (!validNode(node) || !['qemu', 'lxc'].includes(type) || !/^\d{1,9}$/.test(vmid)) {
    throw Object.assign(new Error('Parámetros no válidos'), { status: 400 })
  }
}

app.get('/api/status', wrap(async () => {
  try {
    const v = await pve.version()
    return { mode: pve.mode, url: pve.url, connected: true, version: v.version }
  } catch (e) {
    return { mode: pve.mode, url: pve.url, connected: false, error: e.message }
  }
}))
app.get('/api/proxmox/nodes', wrap(() => pve.nodes()))
app.get('/api/proxmox/resources', wrap(async () => (await pve.resources()).map((r) => ({ ...r, self: isSelf(r) }))))
app.get('/api/proxmox/rrd/:node', wrap((req) => {
  if (!validNode(req.params.node)) throw Object.assign(new Error('Nodo no válido'), { status: 400 })
  const tf = ['hour', 'day', 'week'].includes(req.query.timeframe) ? req.query.timeframe : 'hour'
  return pve.rrd(req.params.node, tf)
}))
// History (CPU, RAM, network, disk) of the node or of one machine: hour, day, week, month or year
const timeframeOf = (req) => (['hour', 'day', 'week', 'month', 'year'].includes(req.query.timeframe) ? req.query.timeframe : 'day')
app.get('/api/proxmox/history/:node', wrap((req) => {
  if (!validNode(req.params.node)) throw Object.assign(new Error('Nodo no válido'), { status: 400 })
  return pve.history(req.params.node, null, null, timeframeOf(req))
}))
app.get('/api/proxmox/history/:node/:type/:vmid', wrap((req) => {
  checkVmParams(req.params)
  return pve.history(req.params.node, req.params.type, req.params.vmid, timeframeOf(req))
}))
app.get('/api/proxmox/ips/:node/:type/:vmid', wrap(async (req) => {
  checkVmParams(req.params)
  try {
    return { ips: await pve.ips(req.params.node, req.params.type, req.params.vmid) }
  } catch (e) {
    // Most common cause: QEMU guest agent not installed in the VM
    return { ips: [], error: e.message }
  }
}))
app.post('/api/proxmox/power/:node/:type/:vmid/:action', wrap(async (req) => {
  checkVmParams(req.params)
  if (!POWER_ACTIONS.includes(req.params.action)) throw Object.assign(new Error('Acción no permitida'), { status: 400 })
  const target = (await pve.resources()).find((r) => r.vmid === Number(req.params.vmid))
  if (target && isSelf(target)) {
    throw Object.assign(new Error('Este es el contenedor donde funciona el panel: apágalo o reinícialo desde la web de Proxmox.'), { status: 403 })
  }
  recentActions.set(Number(req.params.vmid), Date.now())
  const task = await pve.power(req.params.node, req.params.type, req.params.vmid, req.params.action)
  return { ok: true, task }
}))

// ——— Snapshots ———
const validSnap = (s) => /^[A-Za-z][A-Za-z0-9_-]{1,39}$/.test(s)
const snapError = (e) => {
  if (e.status === 403) e.message = 'El token no tiene permiso para snapshots. Añade VM.Snapshot y VM.Snapshot.Rollback al rol TuronetLab (ver README).'
  return e
}
app.get('/api/proxmox/snapshots/:node/:type/:vmid', wrap(async (req) => {
  checkVmParams(req.params)
  try {
    return await pve.snapshots(req.params.node, req.params.type, req.params.vmid)
  } catch (e) {
    throw snapError(e)
  }
}))
app.post('/api/proxmox/snapshots/:node/:type/:vmid', wrap(async (req) => {
  checkVmParams(req.params)
  const { name, description = '', vmstate = false } = req.body || {}
  if (!validSnap(String(name || ''))) throw Object.assign(new Error('Nombre no válido: empieza por una letra y usa solo letras, números, - y _ (2 a 40 caracteres)'), { status: 400 })
  try {
    return await pve.createSnapshot(req.params.node, req.params.type, req.params.vmid, { name, description: String(description).slice(0, 500), vmstate: !!vmstate })
  } catch (e) {
    throw snapError(e)
  }
}))
app.post('/api/proxmox/snapshots/:node/:type/:vmid/:snap/rollback', wrap(async (req) => {
  checkVmParams(req.params)
  if (!validSnap(req.params.snap)) throw Object.assign(new Error('Snapshot no válido'), { status: 400 })
  const target = (await pve.resources()).find((r) => r.vmid === Number(req.params.vmid))
  if (target && isSelf(target)) throw Object.assign(new Error('Restaurar este contenedor reiniciaría el panel a mitad: hazlo desde la web de Proxmox.'), { status: 403 })
  recentActions.set(Number(req.params.vmid), Date.now())
  try {
    return await pve.rollbackSnapshot(req.params.node, req.params.type, req.params.vmid, req.params.snap)
  } catch (e) {
    throw snapError(e)
  }
}))
app.delete('/api/proxmox/snapshots/:node/:type/:vmid/:snap', wrap(async (req) => {
  checkVmParams(req.params)
  if (!validSnap(req.params.snap)) throw Object.assign(new Error('Snapshot no válido'), { status: 400 })
  try {
    return await pve.deleteSnapshot(req.params.node, req.params.type, req.params.vmid, req.params.snap)
  } catch (e) {
    throw snapError(e)
  }
}))

// ——— Study data (SQLite) ———
app.get('/api/all', wrap(() => store.snapshot()))
app.get('/api/export', (req, res) => {
  res.setHeader('Content-Disposition', `attachment; filename="turonet-lab-${new Date().toISOString().slice(0, 10)}.json"`)
  res.json({ app: 'turonet-lab', version: 1, exportedAt: new Date().toISOString(), ...store.snapshot() })
})
app.post('/api/import', wrap((req) => {
  if (req.body?.app !== 'turonet-lab' || !Array.isArray(req.body.subjects)) throw Object.assign(new Error('El archivo no es una copia de Turonet Lab'), { status: 400 })
  store.restore(req.body)
  return store.snapshot()
}))
app.post('/api/clear-examples', wrap(() => {
  store.clearExamples()
  return store.snapshot()
}))
app.put('/api/settings', wrap((req) => store.setSettings(req.body || {})))

// ——— Moodle (calendar export) ———
app.get('/api/moodle', wrap(() => moodle.status()))
app.post('/api/moodle/sync', wrap(async () => {
  const { newItems, ...result } = await syncMoodle()
  return { result, status: moodle.status(), data: store.snapshot() }
}))

// ——— Network tools (run from the server, inside your LAN) ———
let toolsRunning = 0
const limited = (fn) => async (req) => {
  if (toolsRunning >= 3) throw Object.assign(new Error('Hay otras pruebas en marcha: espera unos segundos'), { status: 429 })
  toolsRunning++
  try {
    return await fn(req.body || {})
  } finally {
    toolsRunning--
  }
}
app.post('/api/tools/ping', wrap(limited((b) => net.ping(b.host, b.count))))
app.post('/api/tools/ports', wrap(limited((b) => net.scanPorts(b.host, b.ports, b.timeout))))
app.post('/api/tools/dns', wrap(limited((b) => net.dnsLookup(b.name, b.type, b.server))))
app.post('/api/tools/traceroute', wrap(limited((b) => net.traceroute(b.host))))
app.post('/api/tools/wol', wrap(limited((b) => net.wake(b.mac, b.broadcast, b.port))))

// ——— Network inventory (devices on your LAN) ———
const idParam = (req) => {
  const n = Number(req.params.id)
  if (!Number.isInteger(n)) throw Object.assign(new Error('ID no válido'), { status: 400 })
  return n
}
app.get('/api/netscan', wrap(() => netscan.status()))
app.post('/api/netscan/scan', wrap(async () => {
  const result = await netscan.scan()
  return { result, ...netscan.status() }
}))
app.put('/api/netscan/config', wrap((req) => netscan.setConfig(req.body || {})))
app.post('/api/netscan/known-all', wrap(() => netscan.markAllKnown()))
app.put('/api/netscan/devices/:id', wrap((req) => netscan.updateDevice(idParam(req), req.body || {})))
app.delete('/api/netscan/devices/:id', wrap((req) => netscan.removeDevice(idParam(req))))

// ——— Network map (nodes are edited through /api/data/map_nodes) ———
app.post('/api/netmap/generate', wrap(async () => {
  let vms = []
  try {
    vms = (await pve.resources()).filter((r) => (r.type === 'qemu' || r.type === 'lxc') && !r.template)
  } catch {
    /* Proxmox unreachable: the map is built from the inventory alone */
  }
  let pveHost = null
  try {
    pveHost = pve.url ? new URL(pve.url).hostname : null
  } catch {
    /* demo mode */
  }
  const added = netmap.generateMap({ devices: netscan.status().devices, vms, pveHost, gateway: await netmap.defaultGateway() })
  return { added, nodes: netmap.listNodes() }
}))
app.put('/api/netmap/positions', wrap((req) => netmap.savePositions(req.body?.positions)))
app.post('/api/netmap/reset-layout', wrap(() => netmap.resetLayout()))
app.post('/api/netmap/clear', wrap(() => netmap.clearMap()))

// ——— Service monitor ———
app.get('/api/monitors', wrap(() => monitor.list()))
app.get('/api/monitors/summary', wrap(() => monitor.summary()))
app.post('/api/monitors', wrap((req) => monitor.create(req.body || {})))
app.post('/api/monitors/test', wrap(limited((b) => monitor.test(b))))
app.put('/api/monitors/:id', wrap((req) => monitor.update(idParam(req), req.body || {})))
app.delete('/api/monitors/:id', wrap((req) => monitor.remove(idParam(req))))
app.post('/api/monitors/:id/check', wrap((req) => monitor.checkNow(idParam(req))))

// ——— Homelab health alerts ———
app.get('/api/health', wrap(() => health.status()))
app.post('/api/health/check', wrap(async () => {
  await health.run()
  return health.status()
}))
app.post('/api/health/clear-log', wrap(() => health.clearLog()))

// ——— Telegram ———
app.get('/api/telegram', wrap(() => telegram.status()))
app.post('/api/telegram/pair', wrap(() => telegram.startPairing()))
app.post('/api/telegram/unlink', wrap(() => telegram.unlink()))
app.put('/api/telegram/prefs', wrap((req) => telegram.setPrefs(req.body || {})))
app.post('/api/telegram/test', wrap(async () => {
  await telegram.sendTest()
  return { ok: true }
}))
app.post('/api/telegram/digest', wrap(async () => {
  await telegram.sendDigest()
  return { ok: true }
}))
app.put('/api/moodle/course', wrap((req) => {
  const course = String(req.body?.course || '').trim()
  const subjectId = req.body?.subject_id == null ? null : Number(req.body.subject_id)
  if (!course || (subjectId !== null && !Number.isInteger(subjectId))) throw Object.assign(new Error('Datos no válidos'), { status: 400 })
  moodle.setCourseSubject(course, subjectId)
  return { status: moodle.status(), data: store.snapshot() }
}))
app.put('/api/vm_meta/:vmid', wrap((req) => {
  if (!/^\d{1,9}$/.test(req.params.vmid)) throw Object.assign(new Error('VMID no válido'), { status: 400 })
  return store.upsertVmMeta(Number(req.params.vmid), req.body || {})
}))

const table = (req) => {
  if (!store.TABLES[req.params.table]) throw Object.assign(new Error('Tabla desconocida'), { status: 404 })
  return req.params.table
}
const id = (req) => {
  const n = Number(req.params.id)
  if (!Number.isInteger(n)) throw Object.assign(new Error('ID no válido'), { status: 400 })
  return n
}
app.get('/api/data/:table', wrap((req) => store.list(table(req))))
app.post('/api/data/:table', wrap((req) => store.insert(table(req), req.body || {})))
app.put('/api/data/:table/:id', wrap((req) => {
  const row = store.update(table(req), id(req), req.body || {})
  if (!row) throw Object.assign(new Error('No encontrado'), { status: 404 })
  return row
}))
app.delete('/api/data/:table/:id', wrap((req) => {
  if (!store.remove(table(req), id(req))) throw Object.assign(new Error('No encontrado'), { status: 404 })
  return { ok: true }
}))

app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada' }))

// ——— Serve the built web (npm run build) in production ———
const dist = join(ROOT, 'dist')
if (existsSync(dist)) {
  app.use(express.static(dist))
  app.get(/^(?!\/api).*/, (req, res) => res.sendFile(join(dist, 'index.html')))
}

const HOST = process.env.HOST || '127.0.0.1'
const PORT = Number(process.env.API_PORT) || 3001
app.listen(PORT, HOST, () => {
  console.log(`Turonet Lab escuchando en http://${HOST}:${PORT}`)
  console.log(pve.mode === 'demo' ? '→ Modo DEMO (no hay token de Proxmox en .env)' : `→ Conectado a Proxmox en ${pve.url}`)
  if (!PASSWORD) console.log('→ Sin contraseña (PANEL_PASSWORD vacío)')
  if (moodle.configured) {
    const minutes = Math.max(15, Number(process.env.MOODLE_SYNC_MINUTES) || 60)
    console.log(`→ Moodle: sincronización cada ${minutes} min (${moodle.status().host})`)
    const run = () => syncMoodle().then((r) => console.log(`  Moodle: +${r.added} nuevas, ${r.updated} actualizadas`)).catch((e) => console.log(`  Moodle: ${e.message}`))
    setTimeout(run, 10000)
    setInterval(run, minutes * 60000)
  }
  if (telegram.configured) telegram.start()
  health.start()
  netscan.start()
  monitor.start()
})

if (tlsReady) {
  try {
    createHttpsServer({ cert: readFileSync(TLS_CERT), key: readFileSync(TLS_KEY) }, app)
      .on('error', (e) => console.log(`→ HTTPS no disponible: ${e.message}`))
      .listen(HTTPS_PORT, HOST, () => console.log(`→ HTTPS (app móvil) en https://${HOST}:${HTTPS_PORT}`))
  } catch (e) {
    console.log(`→ HTTPS no disponible: ${e.message}`)
  }
}
