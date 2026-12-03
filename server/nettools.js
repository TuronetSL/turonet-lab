// Network tools that run FROM THE SERVER (inside your LAN): ping, port check, DNS, traceroute, Wake-on-LAN.
// No shell is ever used: commands are run with execFile and every input is validated first.
import { execFile } from 'node:child_process'
import dgram from 'node:dgram'
import dns from 'node:dns/promises'
import net from 'node:net'

const isWindows = process.platform === 'win32'
const HOST_RE = /^(?=.{1,253}$)([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.?$/

export function validHost(h) {
  const s = String(h || '').trim()
  return net.isIP(s) ? s : HOST_RE.test(s) ? s.replace(/\.$/, '') : null
}
const bad = (msg) => Object.assign(new Error(msg), { status: 400 })

function run(cmd, args, timeoutMs) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: timeoutMs, windowsHide: true, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      if (err && err.code === 'ENOENT') return resolve({ missing: true, output: '' })
      resolve({ code: err?.code ?? 0, timedOut: !!err?.killed, output: `${stdout || ''}${stderr || ''}`.trim() })
    })
  })
}

// ——— Ping ———
export async function ping(hostIn, countIn = 4) {
  const host = validHost(hostIn)
  if (!host) throw bad('Escribe una IP o un nombre de equipo válido')
  const count = Math.min(10, Math.max(1, Number(countIn) || 4))
  const args = isWindows ? ['-n', String(count), '-w', '2000', host] : ['-c', String(count), '-W', '2', host]
  const r = await run('ping', args, (count * 3 + 5) * 1000)
  if (r.missing) throw Object.assign(new Error('El comando ping no está instalado en el servidor (apt install iputils-ping)'), { status: 500 })
  // Linux: "time=0.42 ms" · Windows: "time<1ms" / Spanish Windows: "tiempo<1m"
  const times = [...r.output.matchAll(/(?:time|tiempo)\s*[=<]\s*([\d.,]+)\s*ms?\b/gi)].map((m) => Number(m[1].replace(',', '.')))
  const received = times.length
  return {
    host,
    sent: count,
    received,
    loss: Math.round(((count - received) / count) * 100),
    min: received ? Math.min(...times) : null,
    avg: received ? Math.round((times.reduce((a, b) => a + b, 0) / received) * 100) / 100 : null,
    max: received ? Math.max(...times) : null,
    times,
    output: r.output,
  }
}

// ——— Ports ———
export const SERVICES = {
  20: 'FTP datos', 21: 'FTP', 22: 'SSH', 23: 'Telnet', 25: 'SMTP', 53: 'DNS', 67: 'DHCP', 69: 'TFTP', 80: 'HTTP', 88: 'Kerberos',
  110: 'POP3', 123: 'NTP', 135: 'RPC (Windows)', 137: 'NetBIOS', 139: 'NetBIOS/SMB', 143: 'IMAP', 161: 'SNMP', 389: 'LDAP',
  443: 'HTTPS', 445: 'SMB', 465: 'SMTPS', 514: 'Syslog', 587: 'SMTP envío', 631: 'IPP (impresión)', 636: 'LDAPS', 853: 'DNS over TLS',
  993: 'IMAPS', 995: 'POP3S', 1194: 'OpenVPN', 1433: 'SQL Server', 1521: 'Oracle', 1883: 'MQTT', 2049: 'NFS', 2375: 'Docker',
  3000: 'Web (dev)', 3001: 'Turonet Lab', 3128: 'Proxy Squid', 3306: 'MySQL/MariaDB', 3389: 'Escritorio remoto (RDP)', 5000: 'Web (dev)',
  5060: 'SIP', 5432: 'PostgreSQL', 5900: 'VNC', 5985: 'WinRM', 6379: 'Redis', 8006: 'Proxmox', 8080: 'HTTP alternativo',
  8443: 'HTTPS alternativo', 9000: 'Portainer', 9090: 'Cockpit/Prometheus', 9100: 'Impresora / node-exporter', 10050: 'Zabbix',
  27017: 'MongoDB', 30120: 'FiveM', 25565: 'Minecraft', 51820: 'WireGuard (UDP)',
}
export const COMMON_PORTS = [21, 22, 23, 25, 53, 80, 110, 135, 139, 143, 389, 443, 445, 587, 636, 993, 995, 1433, 3000, 3001, 3306, 3389, 5432, 5900, 5985, 6379, 8006, 8080, 8443, 9000, 9090, 25565, 30120]

export function parsePorts(spec) {
  const s = String(spec || '').trim().toLowerCase()
  if (!s || s === 'comunes') return COMMON_PORTS
  const out = new Set()
  for (const part of s.split(/[\s,]+/).filter(Boolean)) {
    const m = part.match(/^(\d{1,5})(?:-(\d{1,5}))?$/)
    if (!m) throw bad(`“${part}” no es un puerto ni un rango (p. ej. 22,80,443 o 1-1024)`)
    const a = Number(m[1])
    const b = m[2] ? Number(m[2]) : a
    if (a < 1 || b > 65535 || a > b) throw bad(`Rango no válido: ${part}`)
    for (let p = a; p <= b; p++) out.add(p)
    if (out.size > 2048) throw bad('Como mucho 2048 puertos por prueba')
  }
  return [...out].sort((x, y) => x - y)
}

function probe(host, port, timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now()
    const sock = net.connect({ host, port })
    const done = (state) => {
      sock.destroy()
      resolve({ port, state, ms: Date.now() - started })
    }
    sock.setTimeout(timeoutMs, () => done('filtrado')) // no answer: firewall dropping packets, or host down
    sock.once('connect', () => done('abierto'))
    sock.once('error', (e) => done(e.code === 'ECONNREFUSED' ? 'cerrado' : 'filtrado'))
  })
}

export async function scanPorts(hostIn, spec, timeoutIn = 1500) {
  const host = validHost(hostIn)
  if (!host) throw bad('Escribe una IP o un nombre de equipo válido')
  const ports = parsePorts(spec)
  const timeout = Math.min(5000, Math.max(300, Number(timeoutIn) || 1500))
  const started = Date.now()
  const results = []
  const queue = [...ports]
  const workers = Array.from({ length: Math.min(100, queue.length) }, async () => {
    while (queue.length) results.push(await probe(host, queue.shift(), timeout))
  })
  await Promise.all(workers)
  results.sort((a, b) => a.port - b.port)
  return {
    host,
    scanned: ports.length,
    seconds: Math.round((Date.now() - started) / 100) / 10,
    open: results.filter((r) => r.state === 'abierto').map((r) => ({ ...r, service: SERVICES[r.port] || '' })),
    closed: results.filter((r) => r.state === 'cerrado').length,
    filtered: results.filter((r) => r.state === 'filtrado').length,
    // When few ports were asked for, show every result
    all: ports.length <= 40 ? results.map((r) => ({ ...r, service: SERVICES[r.port] || '' })) : null,
  }
}

// ——— DNS ———
const DNS_TYPES = ['A', 'AAAA', 'MX', 'TXT', 'NS', 'CNAME', 'SOA', 'SRV', 'PTR']

export async function dnsLookup(nameIn, typeIn = 'A', serverIn = '') {
  const type = String(typeIn || 'A').toUpperCase()
  if (!DNS_TYPES.includes(type)) throw bad(`Tipo de registro no admitido: ${type}`)
  const name = String(nameIn || '').trim()
  if (type === 'PTR' ? !net.isIP(name) : !validHost(name)) throw bad(type === 'PTR' ? 'Para PTR escribe una IP (búsqueda inversa)' : 'Escribe un nombre de dominio válido')
  const resolver = new dns.Resolver({ timeout: 4000, tries: 2 })
  const server = String(serverIn || '').trim()
  if (server) {
    if (!net.isIP(server)) throw bad('El servidor DNS tiene que ser una IP (p. ej. 192.168.1.53)')
    resolver.setServers([server])
  }
  const started = Date.now()
  try {
    let records
    if (type === 'PTR') records = await resolver.reverse(name)
    else records = await resolver.resolve(name, type)
    const rows = (Array.isArray(records) ? records : [records]).map((r) => {
      if (typeof r === 'string') return r
      if (Array.isArray(r)) return r.join('') // TXT chunks
      if (type === 'MX') return `${r.priority} ${r.exchange}`
      if (type === 'SRV') return `${r.priority} ${r.weight} ${r.port} ${r.name}`
      if (type === 'SOA') return `${r.nsname} ${r.hostmaster} (serial ${r.serial}, refresh ${r.refresh}s, retry ${r.retry}s, expire ${r.expire}s, TTL mín. ${r.minttl}s)`
      return JSON.stringify(r)
    })
    return { name, type, server: server || resolver.getServers()[0] || 'sistema', ms: Date.now() - started, records: rows }
  } catch (e) {
    const msgs = {
      ENOTFOUND: 'No existe (NXDOMAIN): el nombre no está en el DNS',
      ENODATA: `El nombre existe pero no tiene registros ${type}`,
      ETIMEOUT: 'El servidor DNS no responde (tiempo agotado)',
      ECONNREFUSED: 'El servidor DNS rechaza la conexión: ¿está el servicio en marcha?',
      ESERVFAIL: 'El servidor DNS devolvió un error (SERVFAIL): revisa la configuración de la zona',
      EREFUSED: 'El servidor DNS rechaza la consulta (REFUSED): puede que no permita consultas recursivas',
    }
    return { name, type, server: server || 'sistema', ms: Date.now() - started, records: [], error: msgs[e.code] || e.message }
  }
}

// ——— Traceroute ———
export async function traceroute(hostIn) {
  const host = validHost(hostIn)
  if (!host) throw bad('Escribe una IP o un nombre de equipo válido')
  const [cmd, args] = isWindows ? ['tracert', ['-d', '-h', '20', '-w', '1500', host]] : ['traceroute', ['-n', '-m', '20', '-w', '2', '-q', '1', host]]
  let r = await run(cmd, args, 90000)
  if (r.missing && !isWindows) r = await run('tracepath', ['-n', '-m', '20', host], 90000)
  if (r.missing) throw Object.assign(new Error('traceroute no está instalado en el servidor (apt install traceroute)'), { status: 500 })
  const hops = []
  for (const line of r.output.split(/\r?\n/)) {
    const m = line.match(/^\s*(\d+)[:\s]+(.*)$/)
    if (!m) continue
    const ip = (m[2].match(/(\d{1,3}(?:\.\d{1,3}){3})/) || [])[1] || null
    const ms = (m[2].match(/([\d.,]+)\s*ms/) || [])[1]
    hops.push({ hop: Number(m[1]), ip, ms: ms ? Number(ms.replace(',', '.')) : null, timeout: !ip })
  }
  return { host, hops, output: r.output }
}

// ——— Wake-on-LAN ———
export function normalizeMac(macIn) {
  const hex = String(macIn || '').replace(/[^0-9a-f]/gi, '')
  if (hex.length !== 12) return null
  return hex.toUpperCase().match(/.{2}/g).join(':')
}

/** Sends the "magic packet": 6 × 0xFF followed by the MAC 16 times, as a UDP broadcast. */
export function wake(macIn, broadcastIn = '255.255.255.255', portIn = 9) {
  const mac = normalizeMac(macIn)
  if (!mac) throw bad('MAC no válida: tienen que ser 12 cifras hexadecimales, p. ej. AA:BB:CC:DD:EE:FF')
  const broadcast = String(broadcastIn || '255.255.255.255').trim()
  if (net.isIP(broadcast) !== 4) throw bad('La dirección de broadcast tiene que ser una IPv4 (p. ej. 192.168.1.255)')
  const port = [7, 9].includes(Number(portIn)) ? Number(portIn) : 9
  const macBytes = Buffer.from(mac.replace(/:/g, ''), 'hex')
  const packet = Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(macBytes)])
  return new Promise((resolve, reject) => {
    const sock = dgram.createSocket('udp4')
    sock.once('error', (e) => {
      sock.close()
      reject(Object.assign(new Error(`No se pudo enviar el paquete: ${e.message}`), { status: 500 }))
    })
    sock.bind(() => {
      sock.setBroadcast(true)
      sock.send(packet, port, broadcast, (err) => {
        sock.close()
        if (err) reject(Object.assign(new Error(`No se pudo enviar el paquete: ${err.message}`), { status: 500 }))
        else resolve({ ok: true, mac, broadcast, port, bytes: packet.length })
      })
    })
  })
}
