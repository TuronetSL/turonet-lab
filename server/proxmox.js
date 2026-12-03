// Talks to the Proxmox VE API (https://pve.proxmox.com/pve-docs/api-viewer/) using an API token.
// Without a token configured it falls back to a demo with simulated machines.
import https from 'node:https'

export const POWER_ACTIONS = ['start', 'shutdown', 'reboot', 'stop']

export function createProxmox(env = process.env) {
  const url = (env.PROXMOX_URL || '').trim().replace(/\/+$/, '')
  const tokenId = (env.PROXMOX_TOKEN_ID || '').trim()
  const secret = (env.PROXMOX_TOKEN_SECRET || '').trim()
  if (!url || !tokenId || !secret) return createDemo()
  return createReal({ url, tokenId, secret, insecure: env.PROXMOX_INSECURE !== 'false' })
}

function createReal({ url, tokenId, secret, insecure }) {
  const agent = new https.Agent({ rejectUnauthorized: !insecure, keepAlive: true })

  function call(method, path, form) {
    return new Promise((resolve, reject) => {
      const body = form ? new URLSearchParams(form).toString() : ''
      const req = https.request(
        new URL(`/api2/json${path}`, url),
        {
          method,
          agent,
          timeout: 8000,
          headers: {
            Authorization: `PVEAPIToken=${tokenId}=${secret}`,
            ...(method !== 'GET' ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } : {}),
          },
        },
        (res) => {
          let raw = ''
          res.on('data', (c) => (raw += c))
          res.on('end', () => {
            if (res.statusCode === 401) return reject(httpError(401, 'Proxmox rechaza el token (401). Revisa PROXMOX_TOKEN_ID y PROXMOX_TOKEN_SECRET.'))
            if (res.statusCode === 403) return reject(httpError(403, 'El token no tiene permiso para esta acción (403). Revisa el rol asignado.'))
            if (res.statusCode >= 400) return reject(httpError(res.statusCode, `Proxmox respondió ${res.statusCode}: ${res.statusMessage}`))
            try {
              resolve(JSON.parse(raw).data)
            } catch {
              reject(httpError(502, 'Respuesta no válida de Proxmox'))
            }
          })
        },
      )
      req.on('timeout', () => req.destroy(httpError(504, 'Proxmox no responde (tiempo agotado). ¿La IP y el puerto son correctos?')))
      req.on('error', (e) => reject(e.status ? e : httpError(502, `No se puede conectar con Proxmox: ${e.code || e.message}`)))
      if (body) req.write(body)
      req.end()
    })
  }

  return {
    mode: 'proxmox',
    url,
    async version() {
      return call('GET', '/version')
    },
    async nodes() {
      const list = await call('GET', '/nodes')
      return list.map((n) => ({
        node: n.node, status: n.status, cpu: n.cpu ?? 0, maxcpu: n.maxcpu ?? 0, mem: n.mem ?? 0, maxmem: n.maxmem ?? 0,
        disk: n.disk ?? 0, maxdisk: n.maxdisk ?? 0, uptime: n.uptime ?? 0,
      }))
    },
    async resources() {
      const list = await call('GET', '/cluster/resources?type=vm')
      return list.map((r) => ({
        vmid: r.vmid, name: r.name, node: r.node, type: r.type, status: r.status, template: !!r.template,
        cpu: r.cpu ?? 0, maxcpu: r.maxcpu ?? 0, mem: r.mem ?? 0, maxmem: r.maxmem ?? 0, disk: r.disk ?? 0, maxdisk: r.maxdisk ?? 0,
        uptime: r.uptime ?? 0, tags: r.tags || '',
      }))
    },
    async rrd(node, timeframe = 'hour') {
      const list = await call('GET', `/nodes/${node}/rrddata?timeframe=${timeframe}&cf=AVERAGE`)
      return list
        .filter((p) => p.cpu !== undefined)
        .map((p) => ({ time: p.time, cpu: p.cpu, mem: p.memtotal ? p.memused / p.memtotal : 0 }))
    },
    /**
     * History of a machine (type + vmid) or of the node itself (no type), as Proxmox stores it (RRD):
     * about 70 points per timeframe. A machine that was off has no values (null) for those points.
     */
    async history(node, type, vmid, timeframe = 'day') {
      const path = type ? `/nodes/${node}/${type}/${vmid}/rrddata` : `/nodes/${node}/rrddata`
      const list = await call('GET', `${path}?timeframe=${timeframe}&cf=AVERAGE`)
      return (list || []).map((p) => normalizePoint(p, !type))
    },
    async ips(node, type, vmid) {
      if (type === 'lxc') {
        const ifaces = await call('GET', `/nodes/${node}/lxc/${vmid}/interfaces`)
        return (ifaces || []).filter((i) => i.name !== 'lo' && i.inet).map((i) => i.inet.split('/')[0])
      }
      const res = await call('GET', `/nodes/${node}/qemu/${vmid}/agent/network-get-interfaces`)
      return (res?.result || [])
        .flatMap((i) => i['ip-addresses'] || [])
        .filter((a) => a['ip-address-type'] === 'ipv4' && !a['ip-address'].startsWith('127.'))
        .map((a) => a['ip-address'])
    },
    /** MAC addresses of a machine's network cards (from its config: net0, net1…). */
    async macs(node, type, vmid) {
      const cfg = await call('GET', `/nodes/${node}/${type}/${vmid}/config`)
      return Object.entries(cfg || {})
        .filter(([k]) => /^net\d+$/.test(k))
        .map(([, v]) => String(v).match(/([0-9a-f]{2}(?::[0-9a-f]{2}){5})/i)?.[1]?.toUpperCase())
        .filter(Boolean)
    },
    async power(node, type, vmid, action) {
      return call('POST', `/nodes/${node}/${type}/${vmid}/status/${action}`, {})
    },
    /** Storages of a node that are on and have a size (local, local-lvm, NFS…). */
    async storages(node) {
      const list = await call('GET', `/nodes/${node}/storage`)
      return (list || [])
        .filter((s) => s.active && s.enabled !== 0 && s.total > 0)
        .map((s) => ({ storage: s.storage, type: s.type, used: s.used ?? 0, total: s.total, shared: !!s.shared }))
    },
    /** Finished tasks that failed (or ended with warnings) since a UNIX time: backups, starts, migrations… */
    async failedTasks(node, since) {
      const list = await call('GET', `/nodes/${node}/tasks?errors=1&limit=100&since=${Math.floor(since)}`)
      return (list || [])
        .filter((t) => t.status && t.status !== 'OK' && t.endtime)
        .map((t) => ({ upid: t.upid, type: t.type, id: t.id || '', user: t.user || '', status: t.status, starttime: t.starttime, endtime: t.endtime, node }))
    },

    // ——— Snapshots ———
    async snapshots(node, type, vmid) {
      const list = await call('GET', `/nodes/${node}/${type}/${vmid}/snapshot`)
      return (list || [])
        .filter((s) => s.name !== 'current')
        .map((s) => ({ name: s.name, description: s.description || '', snaptime: s.snaptime || 0, parent: s.parent || null, vmstate: !!s.vmstate }))
        .sort((a, b) => b.snaptime - a.snaptime)
    },
    async createSnapshot(node, type, vmid, { name, description, vmstate }) {
      const form = { snapname: name }
      if (description) form.description = description
      if (type === 'qemu' && vmstate) form.vmstate = '1'
      return waitTask(node, await call('POST', `/nodes/${node}/${type}/${vmid}/snapshot`, form))
    },
    async rollbackSnapshot(node, type, vmid, name) {
      return waitTask(node, await call('POST', `/nodes/${node}/${type}/${vmid}/snapshot/${encodeURIComponent(name)}/rollback`, {}))
    },
    async deleteSnapshot(node, type, vmid, name) {
      return waitTask(node, await call('DELETE', `/nodes/${node}/${type}/${vmid}/snapshot/${encodeURIComponent(name)}`))
    },
  }

  /** Proxmox runs snapshot jobs as background tasks: wait until it finishes (or give up after 3 min). */
  async function waitTask(node, upid, timeoutMs = 180000) {
    if (typeof upid !== 'string' || !upid.startsWith('UPID:')) return { ok: true }
    const until = Date.now() + timeoutMs
    while (Date.now() < until) {
      const st = await call('GET', `/nodes/${node}/tasks/${encodeURIComponent(upid)}/status`)
      if (st?.status === 'stopped') {
        if (st.exitstatus && st.exitstatus !== 'OK') throw httpError(500, `Proxmox: ${st.exitstatus}`)
        return { ok: true }
      }
      await new Promise((r) => setTimeout(r, 1000))
    }
    return { ok: true, pending: true } // still running: it will finish on its own
  }
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status })
}

/** Same shape for node and machines: CPU 0–1, memory and disk in bytes, network/disk I/O in bytes per second. */
function normalizePoint(p, isNode) {
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
  return {
    time: p.time,
    cpu: num(p.cpu),
    mem: num(isNode ? p.memused : p.mem),
    maxmem: num(isNode ? p.memtotal : p.maxmem),
    disk: num(isNode ? p.rootused : p.disk),
    maxdisk: num(isNode ? p.roottotal : p.maxdisk),
    netin: num(p.netin),
    netout: num(p.netout),
    diskread: num(p.diskread),
    diskwrite: num(p.diskwrite),
    iowait: isNode ? num(p.iowait) : null,
  }
}

export const HISTORY_STEPS = { hour: 60, day: 1800, week: 10800, month: 43200, year: 604800 }

// ——— Demo mode: a fake node "pve" with typical ASIR lab machines ———
function createDemo() {
  const GB = 1024 ** 3
  const now = () => Math.floor(Date.now() / 1000)
  const machines = [
    { vmid: 100, name: 'debian-dns', type: 'qemu', maxcpu: 2, maxmem: 2 * GB, maxdisk: 20 * GB, on: true, ip: '192.168.1.100' },
    { vmid: 101, name: 'win-server-2022', type: 'qemu', maxcpu: 4, maxmem: 8 * GB, maxdisk: 60 * GB, on: false, ip: '192.168.1.101' },
    { vmid: 102, name: 'ubuntu-web', type: 'qemu', maxcpu: 2, maxmem: 4 * GB, maxdisk: 32 * GB, on: true, ip: '192.168.1.102' },
    { vmid: 103, name: 'pfsense', type: 'qemu', maxcpu: 1, maxmem: 1 * GB, maxdisk: 16 * GB, on: true, ip: '192.168.1.1' },
    { vmid: 104, name: 'win11-cliente', type: 'qemu', maxcpu: 2, maxmem: 4 * GB, maxdisk: 64 * GB, on: false, ip: '192.168.1.120' },
    { vmid: 200, name: 'pihole', type: 'lxc', maxcpu: 1, maxmem: 512 * 1024 ** 2, maxdisk: 8 * GB, on: true, ip: '192.168.1.53' },
    { vmid: 201, name: 'mariadb', type: 'lxc', maxcpu: 2, maxmem: 2 * GB, maxdisk: 16 * GB, on: true, ip: '192.168.1.60' },
    { vmid: 202, name: 'turonet-lab', type: 'lxc', maxcpu: 1, maxmem: 1 * GB, maxdisk: 8 * GB, on: true, ip: '192.168.1.70' },
    { vmid: 9000, name: 'debian-12-plantilla', type: 'qemu', maxcpu: 2, maxmem: 2 * GB, maxdisk: 20 * GB, on: false, template: true, ip: '' },
  ].map((m, i) => ({ ...m, started: m.on ? now() - (3 + i * 7) * 3600 - i * 1234 : 0, cpu: 0.05 + (i % 3) * 0.04, memFrac: 0.35 + (i % 4) * 0.1, pending: null }))

  const nodeStarted = now() - 12 * 86400 - 5 * 3600
  const snaps = new Map([
    [100, [{ name: 'instalacion_limpia', description: 'Debian recién instalado', snaptime: now() - 20 * 86400, parent: null, vmstate: false },
           { name: 'antes_bind9', description: 'Antes de configurar las zonas DNS', snaptime: now() - 3 * 86400, parent: 'instalacion_limpia', vmstate: false }]],
    [102, [{ name: 'apache_ok', description: 'Apache funcionando con el virtualhost', snaptime: now() - 6 * 86400, parent: null, vmstate: false }]],
  ])
  const history = Array.from({ length: 70 }, (_, i) => ({ t: now() - (70 - i) * 60, cpu: 0.12 + Math.sin(i / 6) * 0.05 + Math.random() * 0.04 }))

  const wiggle = (v, amt, min, max) => Math.min(max, Math.max(min, v + (Math.random() - 0.5) * amt))
  function tick() {
    for (const m of machines) {
      if (m.status() === 'running') {
        m.cpu = wiggle(m.cpu, 0.06, 0.01, m.name.startsWith('win') ? 0.6 : 0.35)
        m.memFrac = wiggle(m.memFrac, 0.02, 0.2, 0.85)
      }
    }
    const last = history[history.length - 1]
    if (now() - last.t >= 60) {
      history.push({ t: now(), cpu: totalCpu() })
      history.shift()
    }
  }
  for (const m of machines) m.status = () => (m.on ? 'running' : 'stopped')
  const running = () => machines.filter((m) => m.on)
  const totalCpu = () => Math.min(1, 0.04 + running().reduce((a, m) => a + (m.cpu * m.maxcpu) / 16, 0))

  return {
    mode: 'demo',
    url: '',
    async version() {
      return { version: '9.0-demo', release: 'demo' }
    },
    async nodes() {
      tick()
      const usedMem = running().reduce((a, m) => a + m.maxmem * m.memFrac, 0) + 3.2 * GB
      return [{ node: 'pve', status: 'online', cpu: totalCpu(), maxcpu: 16, mem: usedMem, maxmem: 64 * GB, disk: 148 * GB, maxdisk: 480 * GB, uptime: now() - nodeStarted }]
    },
    async resources() {
      tick()
      return machines.map((m) => ({
        vmid: m.vmid, name: m.name, node: 'pve', type: m.type, status: m.status(), template: !!m.template,
        cpu: m.on ? m.cpu : 0, maxcpu: m.maxcpu, mem: m.on ? m.maxmem * m.memFrac : 0, maxmem: m.maxmem,
        disk: m.maxdisk * 0.4, maxdisk: m.maxdisk, uptime: m.on ? now() - m.started : 0, tags: '',
      }))
    },
    async rrd() {
      tick()
      const memUsed = running().reduce((a, m) => a + m.maxmem * m.memFrac, 0) + 3.2 * GB
      return history.map((h) => ({ time: h.t, cpu: h.cpu, mem: memUsed / (64 * GB) }))
    },
    async history(_node, type, vmid, timeframe = 'day') {
      // Plausible made-up history: a daily rhythm (busier in the afternoon) plus noise
      const step = HISTORY_STEPS[timeframe] || 1800
      const m = type ? machines.find((x) => x.vmid === Number(vmid)) : null
      const seed = m ? m.vmid : 7
      const end = Math.floor(now() / step) * step
      const rnd = (i) => {
        const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453
        return x - Math.floor(x)
      }
      return Array.from({ length: 70 }, (_, k) => {
        const time = end - (69 - k) * step
        const hour = new Date(time * 1000).getHours() + new Date(time * 1000).getMinutes() / 60
        const daily = 0.5 + 0.5 * Math.sin(((hour - 9) / 24) * Math.PI * 2)
        const r = rnd(time / step)
        // A machine that's off now was also off for the last stretch of the chart
        const off = m && (!m.on ? k > 50 : m.template)
        if (off) return { time, cpu: null, mem: null, maxmem: m.maxmem, disk: null, maxdisk: m.maxdisk, netin: null, netout: null, diskread: null, diskwrite: null, iowait: null }
        const base = m ? (m.name.startsWith('win') ? 0.18 : 0.05) : 0.12
        const maxmem = m ? m.maxmem : 64 * GB
        const maxdisk = m ? m.maxdisk : 480 * GB
        const memFrac = m ? m.memFrac : 0.32
        return {
          time,
          cpu: Math.min(1, base + daily * base * 1.6 + r * base),
          mem: maxmem * Math.min(0.95, memFrac * (0.85 + daily * 0.2 + r * 0.05)),
          maxmem,
          disk: maxdisk * (0.4 + k * 0.0006),
          maxdisk,
          netin: (m ? 40000 : 400000) * (0.3 + daily + r * 2),
          netout: (m ? 15000 : 160000) * (0.3 + daily + r * 1.5),
          diskread: m ? 120000 * (0.2 + r * r * 3) : null,
          diskwrite: m ? 260000 * (0.3 + daily * 0.5 + r) : null,
          iowait: m ? null : 0.004 + r * 0.01,
        }
      })
    },
    async ips(_node, _type, vmid) {
      const m = machines.find((x) => x.vmid === Number(vmid))
      if (!m || !m.on) return []
      if (m.type === 'qemu' && m.name.startsWith('win11')) throw httpError(500, 'QEMU guest agent is not running')
      return m.ip ? [m.ip] : []
    },
    async macs() {
      return []
    },
    async storages() {
      return [
        { storage: 'local', type: 'dir', used: 38 * GB, total: 94 * GB, shared: false },
        { storage: 'local-lvm', type: 'lvmthin', used: 221 * GB, total: 348 * GB, shared: false },
      ]
    },
    async failedTasks() {
      return []
    },
    async power(_node, _type, vmid, action) {
      const m = machines.find((x) => x.vmid === Number(vmid))
      if (!m) throw httpError(404, 'Máquina no encontrada')
      if (m.template) throw httpError(400, 'Una plantilla no se puede encender')
      // Simulate the few seconds Proxmox takes to change state
      setTimeout(() => {
        if (action === 'start') { m.on = true; m.started = now() }
        if (action === 'shutdown' || action === 'stop') m.on = false
        if (action === 'reboot' && m.on) m.started = now()
      }, action === 'stop' ? 600 : 2500)
      return `UPID:pve:demo:${action}:${vmid}`
    },

    async snapshots(_node, _type, vmid) {
      return [...(snaps.get(Number(vmid)) || [])].sort((a, b) => b.snaptime - a.snaptime)
    },
    async createSnapshot(_node, type, vmid, { name, description, vmstate }) {
      const list = snaps.get(Number(vmid)) || []
      if (list.some((s) => s.name === name)) throw httpError(400, `Proxmox: ya existe un snapshot llamado '${name}'`)
      await new Promise((r) => setTimeout(r, 1200))
      list.push({ name, description: description || '', snaptime: now(), parent: list.at(-1)?.name || null, vmstate: type === 'qemu' && !!vmstate })
      snaps.set(Number(vmid), list)
      return { ok: true }
    },
    async rollbackSnapshot(_node, _type, vmid, name) {
      if (!(snaps.get(Number(vmid)) || []).some((s) => s.name === name)) throw httpError(404, 'Snapshot no encontrado')
      await new Promise((r) => setTimeout(r, 1500))
      return { ok: true }
    },
    async deleteSnapshot(_node, _type, vmid, name) {
      snaps.set(Number(vmid), (snaps.get(Number(vmid)) || []).filter((s) => s.name !== name))
      await new Promise((r) => setTimeout(r, 800))
      return { ok: true }
    },
  }
}
