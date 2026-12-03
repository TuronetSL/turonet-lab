// Network inventory: finds the devices on your LAN from the server (ping sweep + ARP table),
// names their manufacturer from the MAC and remembers them, so new devices can be flagged.
import { execFile } from 'node:child_process'
import dgram from 'node:dgram'
import dns from 'node:dns/promises'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { hostname as osHostname, networkInterfaces } from 'node:os'
import { dirname, join } from 'node:path'
import { db, DB_PATH } from './db.js'

const isWindows = process.platform === 'win32'
const CONFIG_KEY = 'netscanConfig'
const STATE_KEY = 'netscanState'
const DEFAULT_CONFIG = { enabled: true, minutes: 15, cidr: '' }
const MAX_HOSTS = 1024
const bad = (msg) => Object.assign(new Error(msg), { status: 400 })
// Own settings rows (not part of the panel's editable settings)
const getKey = (k) => db.prepare('SELECT value FROM settings WHERE key = ?').get(k)?.value ?? null
const setKey = (k, v) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, v)

// ——— IPv4 helpers ———
const ipToInt = (ip) => ip.split('.').reduce((a, b) => (a << 8) + Number(b), 0) >>> 0
const intToIp = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.')
const maskBits = (mask) => ipToInt(mask).toString(2).replace(/0/g, '').length
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/

export function parseCidr(cidr) {
  const m = String(cidr || '').trim().match(/^([\d.]+)\/(\d{1,2})$/)
  if (!m || !IPV4.test(m[1])) throw bad('Escribe la red en formato CIDR, p. ej. 192.168.19.0/24')
  const bits = Number(m[2])
  if (bits < 22 || bits > 30) throw bad(`Como mucho una /22 (${MAX_HOSTS} equipos) y como poco una /30`)
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0
  const network = (ipToInt(m[1]) & mask) >>> 0
  const broadcast = (network | ~mask) >>> 0
  return { cidr: `${intToIp(network)}/${bits}`, network, broadcast, bits }
}

/** The server's own LAN interfaces (IPv4, not loopback). */
function localInterfaces() {
  const out = []
  for (const [name, addrs] of Object.entries(networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue
      if (a.internal || a.address.startsWith('169.254.')) continue
      out.push({ name, ip: a.address, mac: a.mac?.toUpperCase(), bits: maskBits(a.netmask) })
    }
  }
  // Prefer private LAN ranges over VPN/Docker-ish ones
  const score = (i) => (i.ip.startsWith('192.168.') ? 0 : i.ip.startsWith('10.') ? 1 : 2) + (/docker|veth|br-|wg|tun|tailscale|vEthernet/i.test(i.name) ? 5 : 0)
  return out.sort((a, b) => score(a) - score(b))
}

export function autoCidr() {
  const i = localInterfaces()[0]
  if (!i) return ''
  const bits = Math.max(22, i.bits) // a huge network gets limited to the /22 around us
  return parseCidr(`${i.ip}/${bits}`).cidr
}

// ——— Manufacturer from the MAC (OUI) ———
// Wireshark's "manuf" list (~50k manufacturers) is downloaded once into data/ and refreshed every 60 days.
// Until it's there (or without Internet), a short built-in list covers the usual homelab suspects.
const MANUF_URL = 'https://www.wireshark.org/download/automated/data/manuf'
const MANUF_FILE = join(dirname(DB_PATH), 'manuf.txt')
const BUILTIN_OUI = {
  BC2411: 'Proxmox (VM/LXC)', '525400': 'QEMU/KVM', '000C29': 'VMware', '005056': 'VMware', '080027': 'VirtualBox', '00155D': 'Microsoft Hyper-V',
  B827EB: 'Raspberry Pi', DCA632: 'Raspberry Pi', D83ADD: 'Raspberry Pi', E45F01: 'Raspberry Pi', '2CCF67': 'Raspberry Pi',
  '0242AC': 'Docker',
}
let oui = null
let manufLoading = null

function loadManuf() {
  if (!existsSync(MANUF_FILE)) return
  const map = new Map()
  for (const line of readFileSync(MANUF_FILE, 'utf8').split('\n')) {
    if (!line || line[0] === '#') continue
    const [prefix, short, long] = line.split('\t').map((x) => x.trim())
    if (!prefix || prefix.includes('/')) continue // only plain 24-bit prefixes
    const key = prefix.replace(/[:-]/g, '').toUpperCase()
    if (key.length === 6) map.set(key, (long || short || '').trim())
  }
  if (map.size > 1000) oui = map
}

export async function ensureManuf() {
  if (manufLoading) return manufLoading
  const fresh = existsSync(MANUF_FILE) && Date.now() - statSync(MANUF_FILE).mtimeMs < 60 * 86400000
  if (fresh) {
    if (!oui) loadManuf()
    return
  }
  manufLoading = (async () => {
    try {
      const res = await fetch(MANUF_URL, { signal: AbortSignal.timeout(30000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const text = await res.text()
      if (text.length < 100000) throw new Error('lista demasiado corta')
      writeFileSync(MANUF_FILE, text)
      loadManuf()
    } catch (e) {
      console.log(`  Inventario de red: no se pudo descargar la lista de fabricantes (${e.message}); uso la básica`)
      if (!oui) loadManuf() // an old copy is better than nothing
    } finally {
      manufLoading = null
    }
  })()
  return manufLoading
}

/** "MAC privada" = randomised by phones/laptops for privacy (locally administered bit set). */
export const isRandomMac = (mac) => (parseInt(mac.replace(/[:-]/g, '').slice(0, 2), 16) & 0x02) === 0x02

export function vendorOf(mac) {
  const key = mac.replace(/[:-]/g, '').toUpperCase().slice(0, 6)
  if (BUILTIN_OUI[key]) return BUILTIN_OUI[key]
  if (oui?.get(key)) return oui.get(key)
  if (isRandomMac(mac)) return 'MAC privada (aleatoria)'
  return null
}

// ——— Discovery ———
// Ping can fail for permission reasons (the service runs as a normal user): note why
const PING_DENIED = /not permitted|permission denied|socket: |cap_net_raw|Operation not permitted/i

function pingOnce(ip) {
  const args = isWindows ? ['-n', '1', '-w', '800', ip] : ['-c', '1', '-W', '1', '-n', ip]
  return new Promise((resolve) => {
    execFile('ping', args, { timeout: 4000, windowsHide: true }, (err, stdout, stderr) => {
      if (err?.code === 'ENOENT') return resolve('missing')
      if (PING_DENIED.test(stderr || '')) return resolve('denied')
      // Windows answers "unreachable" with exit code 0, so look at the reply itself
      resolve(/ttl[=:]/i.test(stdout || '') ? 'up' : 'down')
    })
  })
}

async function pingSweep(ips, concurrency = 64) {
  const alive = new Set()
  let i = 0
  let denied = false
  let missing = false
  const worker = async () => {
    while (i < ips.length) {
      const ip = ips[i++]
      const r = await pingOnce(ip)
      if (r === 'missing') missing = true
      else if (r === 'denied') denied = true
      else if (r === 'up') alive.add(ip)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, ips.length) }, worker))
  return { alive, pingOk: !missing && !denied, pingProblem: missing ? 'missing' : denied ? 'denied' : null }
}

/**
 * Sends one tiny UDP packet to every address. It needs no permissions, and to send it the system has
 * to ask on the LAN "who has this IP?" (ARP): every device that is on answers, even if it blocks ping.
 */
function udpProbe(ips) {
  return new Promise((resolve) => {
    const sock = dgram.createSocket('udp4')
    sock.on('error', () => {})
    const payload = Buffer.from([0])
    let pending = ips.length
    if (!pending) return resolve()
    for (const ip of ips) {
      sock.send(payload, 9, ip, () => {
        if (--pending === 0) {
          sock.close()
          resolve()
        }
      })
    }
  })
}

const normMac = (m) => m.replace(/-/g, ':').toUpperCase()

/**
 * IP → MAC from the operating system's ARP (neighbour) table.
 * Linux: `ip neigh` tells fresh entries (REACHABLE, just confirmed by our ping's ARP request, even
 * if the device blocks ping) from STALE ones (a device that left a few minutes ago): those only count
 * if the device also answered the ping (`alive`).
 */
function arpTable(alive = new Set()) {
  return new Promise((resolve) => {
    if (!isWindows) {
      execFile('ip', ['-4', 'neigh', 'show'], { timeout: 5000 }, (err, stdout) => {
        if (!err) {
          const map = new Map()
          for (const line of (stdout || '').split('\n')) {
            const m = line.match(/^(\S+) .*lladdr ([0-9a-f:]{17}) .*?(\w+)\s*$/i)
            if (!m) continue
            const [, ip, mac, st] = m
            if (['REACHABLE', 'PERMANENT', 'NOARP'].includes(st) || alive.has(ip)) map.set(ip, normMac(mac))
          }
          return resolve(map)
        }
        resolve(procArp())
      })
      return
    }
    execFile('arp', ['-a'], { timeout: 5000, windowsHide: true }, (_err, stdout) => {
      const map = new Map()
      for (const m of (stdout || '').matchAll(/(\d+\.\d+\.\d+\.\d+)\s+([0-9a-f]{2}(?:-[0-9a-f]{2}){5})/gi)) {
        const mac = normMac(m[2])
        if (mac !== 'FF:FF:FF:FF:FF:FF' && !mac.startsWith('01:00:5E')) map.set(m[1], mac)
      }
      resolve(map)
    })
  })
}

/** Fallback without iproute2. */
function procArp() {
  const map = new Map()
  try {
    for (const line of readFileSync('/proc/net/arp', 'utf8').split('\n').slice(1)) {
      const [ip, , flags, mac] = line.trim().split(/\s+/)
      if (ip && flags === '0x2' && mac && mac !== '00:00:00:00:00:00') map.set(ip, normMac(mac))
    }
  } catch {
    /* no /proc */
  }
  return map
}

async function reverseName(ip) {
  try {
    const names = await Promise.race([dns.reverse(ip), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1500))])
    return names[0]?.replace(/\.$/, '') || null
  } catch {
    return null
  }
}

/** Windows PCs (and Samba) answer a NetBIOS "node status" query with their computer name. */
function netbiosName(ip) {
  return new Promise((resolve) => {
    const sock = dgram.createSocket('udp4')
    const done = (v) => {
      clearTimeout(timer)
      try {
        sock.close()
      } catch {
        /* closed */
      }
      resolve(v)
    }
    const timer = setTimeout(() => done(null), 1000)
    // Header (id, flags 0, 1 question) + encoded name "*" + type NBSTAT (0x21) + class IN
    const name = Buffer.from('CK' + 'A'.repeat(30))
    const packet = Buffer.concat([Buffer.from([0x13, 0x37, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0x20]), name, Buffer.from([0, 0, 0x21, 0, 1])])
    sock.on('error', () => done(null))
    sock.on('message', (msg) => {
      try {
        const count = msg[56]
        for (let i = 0; i < count; i++) {
          const off = 57 + i * 18
          const suffix = msg[off + 15]
          const group = msg.readUInt16BE(off + 16) & 0x8000
          if (suffix === 0 && !group) return done(msg.toString('latin1', off, off + 15).trim())
        }
        done(null)
      } catch {
        done(null)
      }
    })
    sock.send(packet, 137, ip, (err) => err && done(null))
  })
}

async function lookupName(ip) {
  const [rev, nb] = await Promise.all([reverseName(ip), netbiosName(ip)])
  return nb || rev
}

// ——— Device kind (icon) from what we know ———
const KIND_RULES = [
  ['server', /proxmox \(servidor\)|truenas|synology|qnap|\bnas\b|proliant|supermicro/i],
  ['vm', /proxmox|qemu|vmware|virtualbox|hyper-v/i],
  ['raspberry', /raspberry/i],
  ['router', /mercusys|tp-?link|huawei|zte|sagemcom|askey|mitrastar|arcadyan|technicolor|ubiquiti|mikrotik|netgear|fritz|\bavm\b|cisco|juniper|fortinet|sercomm|router|gateway|livebox|fibra|\bont\b/i],
  ['printer', /epson|brother|canon|kyocera|lexmark|xerox|ricoh|printer|impresora|^hp[0-9a-f]{6}\b|^npi[0-9a-f]{6}\b/i],
  ['phone', /apple|samsung|xiaomi|oneplus|oppo|vivo|realme|motorola|google|honor|iphone|android|galaxy|redmi|pixel/i],
  ['tv', /lg electronics|sony|tcl|hisense|roku|chromecast|fire ?tv|\btv\b|smart-?tv|bravia|vizio|philips/i],
  ['iot', /espressif|tuya|shelly|sonoff|amazon|echo|nest|\bring\b|tapo|\bwiz\b|yeelight|broadlink/i],
  ['pc', /hewlett|intel|realtek|micro-star|\bmsi\b|gigabyte|asrock|asustek|dell|lenovo|acer|liteon|azurewave|desktop|laptop|portatil|-pc\b|\bpc-/i],
]
export function guessKind({ vendor, hostname, vmid }) {
  if (vmid) return 'vm'
  const text = `${hostname || ''} ${vendor || ''}`
  const hit = KIND_RULES.find(([, re]) => re.test(text))?.[0]
  if (hit) return hit
  return /privada/i.test(vendor || '') ? 'phone' : 'unknown' // random MACs are almost always phones
}

// ——— Inventory ———
export function createNetscan({ pve, onNewDevices }) {
  let running = null
  let timer = null

  const config = () => {
    try {
      return { ...DEFAULT_CONFIG, ...JSON.parse(getKey(CONFIG_KEY) || '{}') }
    } catch {
      return { ...DEFAULT_CONFIG }
    }
  }
  const state = () => {
    try {
      return JSON.parse(getKey(STATE_KEY) || '{}')
    } catch {
      return {}
    }
  }
  const saveState = (patch) => setKey(STATE_KEY, JSON.stringify({ ...state(), ...patch }))

  const devices = () =>
    db
      .prepare('SELECT * FROM network_devices ORDER BY online DESC, known ASC, id')
      .all()
      .map((d) => ({ ...d, known: !!d.known, online: !!d.online, kind: d.kind || guessKind(d), random: isRandomMac(d.mac) }))
      .sort((a, b) => b.online - a.online || ipToInt(a.ip || '0.0.0.0') - ipToInt(b.ip || '0.0.0.0'))

  /** MAC → { vmid, name } for your Proxmox machines, to label them in the list. */
  async function vmMacs() {
    const out = new Map()
    try {
      const res = (await pve.resources()).filter((r) => (r.type === 'qemu' || r.type === 'lxc') && !r.template)
      await Promise.all(
        res.map(async (r) => {
          try {
            for (const mac of await pve.macs(r.node, r.type, r.vmid)) out.set(mac, { vmid: r.vmid, name: r.name })
          } catch {
            /* no permission / gone */
          }
        }),
      )
    } catch {
      /* Proxmox unreachable: scan anyway */
    }
    return out
  }

  async function doScan() {
    const cfg = config()
    const cidr = cfg.cidr || autoCidr()
    if (!cidr) throw bad('No encuentro ninguna red local en el servidor: indica la red a mano')
    const net = parseCidr(cidr)
    const ips = []
    for (let n = net.network + 1; n < net.broadcast; n++) ips.push(intToIp(n))
    const started = Date.now()

    await ensureManuf()
    // UDP probe first (ARP for everyone), then ping. Entries the system already had as "stale" are
    // re-checked by the kernel after ~5 s, so wait at least 6.5 s before reading the table.
    const probed = Date.now()
    await udpProbe(ips)
    const [{ alive, pingOk, pingProblem }, vms] = await Promise.all([pingSweep(ips), vmMacs()])
    const wait = 6500 - (Date.now() - probed)
    if (!isWindows && wait > 0) await new Promise((r) => setTimeout(r, wait))
    const arp = await arpTable(alive)

    // Our own address doesn't appear in our ARP table
    const found = new Map()
    for (const i of localInterfaces()) {
      const n = ipToInt(i.ip)
      if (n > net.network && n < net.broadcast && i.mac && i.mac !== '00:00:00:00:00:00') found.set(i.mac, { ip: i.ip, self: true })
    }
    for (const [ip, mac] of arp) {
      const n = ipToInt(ip)
      if (n > net.network && n < net.broadcast && (alive.has(ip) || !found.has(mac))) found.set(mac, { ip })
    }

    const names = new Map()
    const list = [...found.entries()]
    for (let i = 0; i < list.length; i += 32) {
      await Promise.all(list.slice(i, i + 32).map(async ([mac, { ip }]) => names.set(mac, await lookupName(ip))))
    }

    let pveHost = null
    try {
      pveHost = pve.url ? new URL(pve.url).hostname : null
    } catch {
      /* no URL in demo mode */
    }
    const firstScan = !state().lastScan
    const now = new Date().toISOString()
    const existing = new Map(db.prepare('SELECT * FROM network_devices').all().map((d) => [d.mac, d]))
    const insert = db.prepare('INSERT INTO network_devices (mac, ip, hostname, vendor, vmid, known, online, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)')
    const update = db.prepare('UPDATE network_devices SET ip = ?, hostname = COALESCE(?, hostname), vendor = COALESCE(?, vendor), vmid = ?, online = 1, last_seen = ? WHERE mac = ?')
    const newOnes = []

    db.exec('BEGIN')
    try {
      db.prepare('UPDATE network_devices SET online = 0').run()
      for (const [mac, { ip, self }] of found) {
        const vm = vms.get(mac)
        const isPve = ip === pveHost
        const hostname = names.get(mac) || (self ? `${osHostname()} (este servidor)` : null) || (isPve ? 'Proxmox (servidor)' : null) || vm?.name || null
        const vendor = vendorOf(mac)
        if (existing.has(mac)) update.run(ip, hostname, vendor, vm?.vmid ?? null, now, mac)
        else {
          // Your own Proxmox machines and this server are known from the start
          const known = firstScan || !!vm || !!self || isPve ? 1 : 0
          insert.run(mac, ip, hostname, vendor, vm?.vmid ?? null, known, now, now)
          if (!known) newOnes.push({ mac, ip, hostname, vendor })
        }
      }
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }

    const result = { cidr: net.cidr, online: found.size, scanned: ips.length, newDevices: newOnes.length, ms: Date.now() - started, at: now, pingOk, pingProblem }
    saveState({ lastScan: now, lastResult: result, lastError: null })
    if (newOnes.length && onNewDevices) onNewDevices(newOnes).catch(() => {})
    return result
  }

  function scan() {
    if (!running) {
      running = doScan()
        .catch((e) => {
          saveState({ lastError: e.message, lastErrorAt: new Date().toISOString() })
          throw e
        })
        .finally(() => {
          running = null
        })
    }
    return running
  }

  function schedule() {
    clearInterval(timer)
    timer = null
    const cfg = config()
    if (!cfg.enabled) return
    timer = setInterval(() => scan().catch(() => {}), Math.max(5, cfg.minutes) * 60000)
    timer.unref?.()
  }

  return {
    start() {
      schedule()
      // First scan shortly after starting (not straight away, to keep start-up light)
      if (config().enabled) setTimeout(() => scan().catch((e) => console.log(`  Inventario de red: ${e.message}`)), 20000).unref?.()
    },
    scan,
    status() {
      const cfg = config()
      const st = state()
      return {
        config: cfg,
        cidr: cfg.cidr || autoCidr(),
        autoCidr: autoCidr(),
        running: !!running,
        lastScan: st.lastScan || null,
        lastResult: st.lastResult || null,
        lastError: st.lastError || null,
        vendorsDb: oui ? oui.size : 0,
        devices: devices(),
      }
    },
    setConfig(patch) {
      const next = { ...config() }
      if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled
      if (patch.minutes !== undefined) {
        const m = Number(patch.minutes)
        if (!Number.isFinite(m) || m < 5 || m > 1440) throw bad('Entre 5 y 1440 minutos')
        next.minutes = Math.round(m)
      }
      if (patch.cidr !== undefined) next.cidr = patch.cidr ? parseCidr(patch.cidr).cidr : ''
      setKey(CONFIG_KEY, JSON.stringify(next))
      schedule()
      return this.status()
    },
    updateDevice(id, patch) {
      const d = db.prepare('SELECT * FROM network_devices WHERE id = ?').get(id)
      if (!d) throw Object.assign(new Error('Equipo no encontrado'), { status: 404 })
      const KINDS = ['router', 'pc', 'phone', 'tv', 'printer', 'iot', 'vm', 'raspberry', 'server', 'unknown']
      const name = patch.name !== undefined ? String(patch.name || '').trim().slice(0, 80) || null : d.name
      const notes = patch.notes !== undefined ? String(patch.notes || '').trim().slice(0, 500) || null : d.notes
      const kind = patch.kind !== undefined ? (KINDS.includes(patch.kind) ? patch.kind : null) : d.kind
      const known = typeof patch.known === 'boolean' ? (patch.known ? 1 : 0) : d.known
      db.prepare('UPDATE network_devices SET name = ?, notes = ?, kind = ?, known = ? WHERE id = ?').run(name, notes, kind, known, id)
      return this.status()
    },
    markAllKnown() {
      db.prepare('UPDATE network_devices SET known = 1').run()
      return this.status()
    },
    removeDevice(id) {
      db.prepare('DELETE FROM network_devices WHERE id = ?').run(id)
      return this.status()
    },
  }
}
