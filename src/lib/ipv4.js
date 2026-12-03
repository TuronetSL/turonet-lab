// IPv4 helpers. Addresses are unsigned 32-bit numbers (always normalised with >>> 0).

export function parseIp(s) {
  const parts = String(s).trim().split('.')
  if (parts.length !== 4) return null
  let n = 0
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p) || Number(p) > 255) return null
    n = n * 256 + Number(p)
  }
  return n >>> 0
}

export const toIp = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.')
export const maskFromPrefix = (p) => (p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0)

export function prefixFromMask(m) {
  for (let p = 0; p <= 32; p++) if (maskFromPrefix(p) === m >>> 0) return p
  return null // not a valid (contiguous) mask
}

export function defaultPrefix(ip) {
  const a = ip >>> 24
  if (a < 128) return 8
  if (a < 192) return 16
  if (a < 224) return 24
  return null
}

/**
 * Accepts "192.168.1.10/24", "192.168.1.10 24", "192.168.1.10 255.255.255.0", "192.168.1.10/255.255.255.0"
 * or just an IP (uses the classful default). Returns { ip, prefix, assumed } or { error }.
 */
export function parseInput(str) {
  const s = String(str).trim()
  if (!s) return { error: 'Escribe una IP, por ejemplo 192.168.1.0/24' }
  const [ipPart, maskPart] = s.split(/\s*[/\s]\s*/).filter(Boolean)
  const ip = parseIp(ipPart)
  if (ip === null) return { error: `“${ipPart}” no es una IP válida (cuatro números de 0 a 255 separados por puntos)` }
  if (maskPart === undefined) {
    const p = defaultPrefix(ip)
    if (p === null) return { error: 'Es una dirección de clase D/E: indica el prefijo, por ejemplo /24' }
    return { ip, prefix: p, assumed: true }
  }
  if (/^\d{1,2}$/.test(maskPart)) {
    const p = Number(maskPart)
    if (p > 32) return { error: 'El prefijo va de /0 a /32' }
    return { ip, prefix: p }
  }
  const m = parseIp(maskPart)
  if (m === null) return { error: `“${maskPart}” no es ni un prefijo (/24) ni una máscara (255.255.255.0)` }
  const p = prefixFromMask(m)
  if (p === null) return { error: `${maskPart} no es una máscara válida: los unos tienen que ir seguidos (p. ej. 255.255.255.192)` }
  return { ip, prefix: p }
}

export function ipClass(ip) {
  const a = ip >>> 24
  if (a < 128) return 'A'
  if (a < 192) return 'B'
  if (a < 224) return 'C'
  if (a < 240) return 'D (multicast)'
  return 'E (experimental)'
}

const inRange = (ip, net, p) => ((ip & maskFromPrefix(p)) >>> 0) === parseIp(net)

export function ipType(ip) {
  if (inRange(ip, '10.0.0.0', 8) || inRange(ip, '172.16.0.0', 12) || inRange(ip, '192.168.0.0', 16)) return { label: 'Privada (RFC 1918)', tone: 'green' }
  if (inRange(ip, '127.0.0.0', 8)) return { label: 'Loopback', tone: 'slate' }
  if (inRange(ip, '169.254.0.0', 16)) return { label: 'APIPA / enlace local', tone: 'amber' }
  if (inRange(ip, '100.64.0.0', 10)) return { label: 'CGNAT (RFC 6598)', tone: 'amber' }
  if (inRange(ip, '224.0.0.0', 4)) return { label: 'Multicast', tone: 'violet' }
  if (inRange(ip, '240.0.0.0', 4)) return { label: 'Reservada', tone: 'red' }
  if (ip === 0) return { label: 'Dirección “este equipo”', tone: 'slate' }
  return { label: 'Pública', tone: 'blue' }
}

/** Everything about ip/prefix. */
export function subnetInfo(ip, prefix) {
  const mask = maskFromPrefix(prefix)
  const network = (ip & mask) >>> 0
  const size = 2 ** (32 - prefix)
  const broadcast = (network + size - 1) >>> 0
  let first = network + 1
  let last = broadcast - 1
  let usable = size - 2
  if (prefix === 32) [first, last, usable] = [network, network, 1]
  if (prefix === 31) [first, last, usable] = [network, broadcast, 2] // point-to-point links (RFC 3021)
  return {
    ip, prefix, mask, wildcard: ~mask >>> 0, network, broadcast, first: first >>> 0, last: last >>> 0, usable, size,
    isNetwork: ip === network && prefix < 31, isBroadcast: ip === broadcast && prefix < 31,
    cls: ipClass(ip), type: ipType(ip),
  }
}

export const bits = (n) => (n >>> 0).toString(2).padStart(32, '0')

/** Equal-size subnets (FLSM): split into at least `count` parts. */
export function flsm(network, prefix, count) {
  const extra = Math.ceil(Math.log2(Math.max(1, count)))
  const newPrefix = prefix + extra
  if (newPrefix > 32) return { error: `No caben ${count} subredes en un /${prefix}: harían falta ${extra} bits y solo quedan ${32 - prefix}` }
  const total = 2 ** extra
  const size = 2 ** (32 - newPrefix)
  const shown = Math.min(total, 256)
  const subnets = Array.from({ length: shown }, (_, i) => subnetInfo((network + i * size) >>> 0, newPrefix))
  return { newPrefix, extra, total, size, subnets, truncated: total > shown }
}

/** Variable-size subnets (VLSM): biggest first, each one the smallest power of two that fits hosts + 2. */
export function vlsm(network, prefix, needs) {
  const end = network + 2 ** (32 - prefix) // first address after the block
  const sorted = needs
    .map((n, i) => ({ ...n, hosts: Math.max(1, Math.floor(Number(n.hosts) || 0)), order: i }))
    .sort((a, b) => b.hosts - a.hosts || a.order - b.order)
  let cursor = network
  const out = []
  for (const n of sorted) {
    const needed = n.hosts + 2 // + network and broadcast
    const hostBits = Math.max(2, Math.ceil(Math.log2(needed)))
    const p = 32 - hostBits
    const size = 2 ** hostBits
    const start = Math.ceil(cursor / size) * size // aligned to its own size
    if (start + size > end) {
      return { error: `No hay sitio para “${n.name || 'subred'}” (${n.hosts} hosts): la red /${prefix} se queda pequeña.`, subnets: out }
    }
    out.push({ ...subnetInfo(start >>> 0, p), name: n.name, hosts: n.hosts, waste: size - 2 - n.hosts, hostBits })
    cursor = start + size
  }
  const used = out.reduce((a, s) => a + s.size, 0)
  return { subnets: out, used, free: 2 ** (32 - prefix) - used, nextFree: cursor < end ? toIp(cursor >>> 0) : null }
}
