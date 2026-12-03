// Health alerts for the homelab: checks Proxmox every 2 minutes and tells you (Telegram + the panel's bell) when
// a disk is almost full, the server runs out of RAM or CPU for a while, it reboots, a backup or another task fails,
// or the panel's own HTTPS certificate is about to expire.
// Each alert is sent once when it starts and once when it's solved (no repeats while it lasts).
import { X509Certificate } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { db } from './db.js'

const STATE_KEY = 'healthState'
const EVERY = 2 * 60000
const CERT_STEPS = [30, 14, 7, 3, 1, 0, -1] // days before expiry to warn about the panel's certificate (-1 = already expired)
const MAX_LOG = 40

const TASKS = {
  vzdump: 'Copia de seguridad', qmstart: 'Encender VM', qmstop: 'Forzar apagado de VM', qmshutdown: 'Apagar VM', qmreboot: 'Reiniciar VM',
  vzstart: 'Encender contenedor', vzstop: 'Forzar apagado de contenedor', vzshutdown: 'Apagar contenedor', vzreboot: 'Reiniciar contenedor',
  qmsnapshot: 'Snapshot', vzsnapshot: 'Snapshot', qmrollback: 'Volver a un snapshot', vzrollback: 'Volver a un snapshot',
  qmdelsnapshot: 'Borrar snapshot', vzdelsnapshot: 'Borrar snapshot', qmclone: 'Clonar VM', vzclone: 'Clonar contenedor',
  qmcreate: 'Crear VM', vzcreate: 'Crear contenedor', qmdestroy: 'Borrar VM', vzdestroy: 'Borrar contenedor', qmigrate: 'Migrar VM',
  vzmigrate: 'Migrar contenedor', qmrestore: 'Restaurar copia', vzrestore: 'Restaurar copia', aptupdate: 'Buscar actualizaciones',
  startall: 'Arranque de máquinas', stopall: 'Apagado de máquinas', imgcopy: 'Copiar disco', download: 'Descarga',
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const pct = (used, total) => (total > 0 ? Math.round((used / total) * 100) : 0)
const gb = (b) => (b >= 1024 ** 4 ? `${(b / 1024 ** 4).toFixed(1)} TB` : `${Math.round(b / 1024 ** 3)} GB`)
const ago = (s) => (s < 3600 ? `${Math.max(1, Math.round(s / 60))} min` : s < 86400 ? `${(s / 3600).toFixed(1)} h` : `${Math.round(s / 86400)} días`)

function loadState() {
  try {
    const raw = db.prepare('SELECT value FROM settings WHERE key = ?').get(STATE_KEY)?.value
    return { active: {}, seenTasks: [], uptime: {}, certStep: null, log: [], ...JSON.parse(raw || '{}') }
  } catch {
    return { active: {}, seenTasks: [], uptime: {}, certStep: null, log: [] }
  }
}
const saveState = (s) =>
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(STATE_KEY, JSON.stringify(s))

/** Days until the certificate in that file expires (negative = already expired), or null. */
export function certDaysLeft(file) {
  try {
    if (!file || !existsSync(file)) return null
    const cert = new X509Certificate(readFileSync(file))
    return Math.floor((new Date(cert.validTo) - Date.now()) / 86400000)
  } catch {
    return null
  }
}

/**
 * pve: Proxmox client · prefs(): Telegram preferences (thresholds included) · notify(html): sends to Telegram if linked
 * certFile: the panel's HTTPS certificate (optional)
 */
export function createHealth({ pve, prefs, notify, certFile, timeZone = 'Europe/Madrid' }) {
  let state = loadState()
  const hot = new Map() // node → consecutive checks over the RAM / CPU threshold
  let lastRun = null
  let lastError = null
  let running = null

  const time = () => new Intl.DateTimeFormat('es-ES', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date())
  function log(level, text) {
    state.log = [{ at: new Date().toISOString(), level, text }, ...state.log].slice(0, MAX_LOG)
  }
  async function send(kind, level, html, plain) {
    log(level, plain)
    const p = prefs()
    if ((kind === 'tasks' && p.tasks === false) || (kind !== 'tasks' && p.health === false)) return
    await notify(html)
  }

  /** A condition that can be on or off: alerts when it turns on, and again when it's solved. */
  async function condition(key, isOn, isOff, { kind = 'health', title, html, solved }) {
    const was = state.active[key]
    if (!was && isOn) {
      state.active[key] = { since: new Date().toISOString(), title }
      await send(kind, 'warn', html, title)
    } else if (was && isOff) {
      delete state.active[key]
      await send(kind, 'ok', solved, solved.replace(/<[^>]+>/g, '').replace(/^\p{Extended_Pictographic}️?\s*/u, ''))
    } else if (was && isOn) {
      state.active[key].title = title // keep the latest figure for the panel
    }
  }

  async function check() {
    const p = prefs()
    const diskPct = p.diskPct ?? 90
    const memPct = p.memPct ?? 90
    const cpuPct = p.cpuPct ?? 90
    const needed = Math.max(1, Math.ceil(((p.hotMinutes ?? 10) * 60000) / EVERY))
    const seen = new Set() // keys still present this round (to clear the ones that disappeared, e.g. a deleted storage)

    const nodes = await pve.nodes()
    for (const n of nodes) {
      if (n.status && n.status !== 'online') continue
      // Reboot: uptime went backwards
      const prevUp = state.uptime[n.node]
      if (prevUp != null && n.uptime > 0 && n.uptime + 120 < prevUp) {
        await send('health', 'warn', `🔄 <b>Proxmox (${esc(n.node)}) se ha reiniciado</b>\nLleva encendido ${ago(n.uptime)}. Revisa que tus máquinas hayan arrancado.`, `Proxmox (${n.node}) se ha reiniciado`)
      }
      if (n.uptime > 0) state.uptime[n.node] = n.uptime

      // RAM and CPU: only when they stay high for a while (a spike isn't a problem)
      for (const [what, value, limit, label] of [
        ['mem', pct(n.mem, n.maxmem), memPct, 'RAM'],
        ['cpu', Math.round(n.cpu * 100), cpuPct, 'CPU'],
      ]) {
        const key = `${what}:${n.node}`
        seen.add(key)
        const count = value >= limit ? (hot.get(key) || 0) + 1 : 0
        hot.set(key, count)
        const extra = what === 'mem' ? ` (${gb(n.mem)} de ${gb(n.maxmem)})` : ` (${n.maxcpu} núcleos)`
        await condition(key, count >= needed, value < limit - 5, {
          title: `${label} de Proxmox al ${value}%`,
          html: `🔥 <b>${label} de Proxmox al ${value}%</b>${extra}\nLleva más de ${p.hotMinutes ?? 10} min por encima del ${limit}%. Mira qué máquina lo está usando en el panel.`,
          solved: `✅ La ${label} de Proxmox ha bajado al ${value}%.`,
        })
      }

      // Storages
      let storages = []
      try {
        storages = await pve.storages(n.node)
      } catch {
        /* the token may not see storages: skip */
      }
      for (const s of storages) {
        const key = `disk:${s.shared ? '' : `${n.node}:`}${s.storage}`
        if (seen.has(key)) continue // shared storage listed by several nodes
        seen.add(key)
        const v = pct(s.used, s.total)
        await condition(key, v >= diskPct, v < diskPct - 3, {
          title: `Almacenamiento ${s.storage} al ${v}%`,
          html: `💾 <b>El almacenamiento ${esc(s.storage)} está al ${v}%</b>\nQuedan ${gb(s.total - s.used)} libres de ${gb(s.total)}. Borra snapshots, copias o ISOs que no uses.`,
          solved: `✅ El almacenamiento <b>${esc(s.storage)}</b> ya está al ${v}%.`,
        })
      }
    }

    // Disks of the containers (Proxmox only knows how full an LXC is; for VMs it needs the guest agent)
    let resources = []
    try {
      resources = await pve.resources()
    } catch {
      /* already reported by the machine watcher */
    }
    for (const r of resources) {
      if (r.type !== 'lxc' || r.template || r.status !== 'running' || !r.maxdisk) continue
      const key = `lxc:${r.vmid}`
      seen.add(key)
      const v = pct(r.disk, r.maxdisk)
      await condition(key, v >= diskPct, v < diskPct - 3, {
        title: `Disco de ${r.name} al ${v}%`,
        html: `💾 <b>El disco de ${esc(r.name)}</b> (<code>${r.vmid}</code>) está al ${v}%\nQuedan ${gb(r.maxdisk - r.disk)} de ${gb(r.maxdisk)}. Haz limpieza dentro del contenedor o amplía el disco en Proxmox.`,
        solved: `✅ El disco de <b>${esc(r.name)}</b> ya está al ${v}%.`,
      })
    }
    // A stopped container keeps its alert as is; only clear alerts of things that no longer exist
    for (const key of Object.keys(state.active)) {
      if (key.startsWith('lxc:') && !resources.some((r) => `lxc:${r.vmid}` === key)) delete state.active[key]
      if ((key.startsWith('disk:') || key.startsWith('mem:') || key.startsWith('cpu:')) && !seen.has(key) && nodes.length) delete state.active[key]
    }

    // Failed tasks (backups and the like) of the last day that haven't been told yet
    const names = new Map(resources.map((r) => [String(r.vmid), r.name]))
    const since = Date.now() / 1000 - 86400
    const firstRun = !state.tasksReady
    const known = new Set(state.seenTasks)
    for (const n of nodes) {
      let failed = []
      try {
        failed = await pve.failedTasks(n.node, since)
      } catch {
        continue // the token can't read tasks (needs Sys.Audit)
      }
      for (const t of failed.sort((a, b) => a.endtime - b.endtime)) {
        if (known.has(t.upid)) continue
        known.add(t.upid)
        state.seenTasks.push(t.upid)
        if (firstRun) continue // don't flood with old failures the first time
        const what = TASKS[t.type] || t.type
        const target = t.id ? ` · ${names.get(t.id) ? `${esc(names.get(t.id))} (<code>${esc(t.id)}</code>)` : `<code>${esc(t.id)}</code>`}` : ''
        const warn = /^WARNINGS/i.test(t.status)
        const when = new Intl.DateTimeFormat('es-ES', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(t.endtime * 1000))
        await send(
          'tasks',
          warn ? 'warn' : 'error',
          `${warn ? '⚠️' : '❌'} <b>${esc(what)} ${warn ? 'terminada con avisos' : 'ha fallado'}</b>${target}\n${when} · <code>${esc(t.status.slice(0, 200))}</code>\nMira el registro en Proxmox → ${esc(n.node)} → Tareas.`,
          `${what} ${warn ? 'con avisos' : 'ha fallado'}${t.id ? ` (${names.get(t.id) || t.id})` : ''}: ${t.status.slice(0, 120)}`,
        )
      }
    }
    state.tasksReady = true
    state.seenTasks = state.seenTasks.slice(-300)

    // The panel's own HTTPS certificate
    const days = certDaysLeft(certFile)
    if (days != null) {
      const step = CERT_STEPS.find((d) => days <= d && days > (CERT_STEPS[CERT_STEPS.indexOf(d) + 1] ?? -Infinity)) ?? null
      if (days > CERT_STEPS[0]) state.certStep = null
      else if (step != null && step !== state.certStep) {
        state.certStep = step
        await send(
          'health',
          'warn',
          days < 0
            ? '🔒 <b>El certificado HTTPS del panel ha caducado</b>\nRenuévalo en el contenedor: <code>bash deploy/make-cert.sh</code> y reinicia el servicio.'
            : `🔒 <b>El certificado HTTPS del panel caduca en ${days} día${days === 1 ? '' : 's'}</b>\nRenuévalo en el contenedor: <code>bash deploy/make-cert.sh</code> y reinicia el servicio.`,
          days < 0 ? 'El certificado HTTPS del panel ha caducado' : `El certificado HTTPS del panel caduca en ${days} días`,
        )
      }
    }
    saveState(state)
  }

  async function run() {
    if (running) return running
    running = check()
      .then(() => {
        lastError = null
      })
      .catch((e) => {
        lastError = e.message // Proxmox down: the machine watcher already tells about it
      })
      .finally(() => {
        lastRun = new Date().toISOString()
        running = null
        saveState(state)
      })
    return running
  }

  return {
    start() {
      setTimeout(run, 30000)
      setInterval(run, EVERY)
    },
    run,
    /** Current problems + recent alerts, for the panel. */
    status() {
      const days = certDaysLeft(certFile)
      const active = Object.entries(state.active).map(([key, a]) => ({ key, ...a }))
      if (days != null && days <= CERT_STEPS[0]) active.push({ key: 'cert', title: days < 0 ? 'El certificado HTTPS del panel ha caducado' : `El certificado HTTPS del panel caduca en ${days} días`, since: null })
      return { active, log: state.log, lastRun, error: lastError, certDays: days, time: time() }
    },
    clearLog() {
      state.log = []
      saveState(state)
      return this.status()
    },
  }
}
