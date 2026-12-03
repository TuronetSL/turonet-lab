// Network map: an editable diagram of your network (Herramientas → Mapa de red).
// Each node can be linked to a device of the inventory and/or a Proxmox VM, which gives it its on/off status.
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { db, MAP_KINDS } from './db.js'

/** IPv4 of the default gateway (your router), or null. */
export async function defaultGateway() {
  try {
    // Linux: /proc/net/route has the gateway in little-endian hex
    for (const line of readFileSync('/proc/net/route', 'utf8').split('\n').slice(1)) {
      const f = line.trim().split(/\s+/)
      if (f[1] === '00000000' && f[2] && f[2] !== '00000000') return [6, 4, 2, 0].map((i) => parseInt(f[2].slice(i, i + 2), 16)).join('.')
    }
  } catch {
    /* not Linux */
  }
  if (process.platform === 'win32') {
    const out = await new Promise((resolve) => execFile('route', ['print', '-4', '0.0.0.0'], { timeout: 4000, windowsHide: true }, (e, so) => resolve(e ? '' : so)))
    const m = out.match(/^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+\.\d+\.\d+\.\d+)/m)
    if (m) return m[1]
  }
  return null
}

export const listNodes = () => db.prepare('SELECT * FROM map_nodes ORDER BY id').all()

const insertNode = (n) =>
  Number(
    db
      .prepare('INSERT INTO map_nodes (label, kind, ip, parent_id, device_id, vmid, link) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(n.label, n.kind || 'unknown', n.ip ?? null, n.parent_id ?? null, n.device_id ?? null, n.vmid ?? null, n.link || 'cable').lastInsertRowid,
  )

const deviceLabel = (d) => d.name || d.hostname || d.vendor || d.ip || 'Equipo'

/**
 * Adds to the map whatever it's missing from the inventory and Proxmox:
 * Internet → router → Proxmox server → its VMs, and the rest of the devices hanging from the router.
 * Nodes you already have (linked to a device or a VM) are left alone, so it can be run again safely.
 */
export function generateMap({ devices, vms, pveHost, gateway }) {
  const nodes = listNodes()
  const byDevice = new Set(nodes.map((n) => n.device_id).filter(Boolean))
  const byVm = new Set(nodes.map((n) => n.vmid).filter(Boolean))
  const byIp = new Map(nodes.filter((n) => n.ip).map((n) => [n.ip, n]))
  let added = 0
  const add = (n) => {
    added++
    const id = insertNode(n)
    if (n.device_id) byDevice.add(n.device_id)
    if (n.vmid) byVm.add(n.vmid)
    if (n.ip) byIp.set(n.ip, { ...n, id })
    return id
  }

  db.exec('BEGIN')
  try {
    // Internet
    let internet = nodes.find((n) => n.kind === 'internet')?.id
    if (!internet) internet = add({ label: 'Internet', kind: 'internet' })

    // Router (default gateway, or the device the inventory thinks is a router)
    const gwDevice = devices.find((d) => gateway && d.ip === gateway) || devices.find((d) => d.kind === 'router')
    const gwIp = gateway || gwDevice?.ip || null
    let router = (gwIp && byIp.get(gwIp)?.id) || (gwDevice && nodes.find((n) => n.device_id === gwDevice.id)?.id) || nodes.find((n) => n.kind === 'router')?.id
    if (!router) router = add({ label: gwDevice?.name || 'Router', kind: 'router', ip: gwIp, device_id: gwDevice?.id, parent_id: internet })

    // Proxmox server and its machines
    const pveDevice = pveHost ? devices.find((d) => d.ip === pveHost) : null
    let proxmox = (pveHost && byIp.get(pveHost)?.id) || nodes.find((n) => n.kind === 'proxmox')?.id
    if (!proxmox && (pveHost || vms.length)) proxmox = add({ label: 'Proxmox', kind: 'proxmox', ip: pveHost, device_id: pveDevice?.id, parent_id: router })
    for (const vm of vms) {
      if (byVm.has(vm.vmid)) continue
      const dev = devices.find((d) => d.vmid === vm.vmid)
      if (dev && byDevice.has(dev.id)) continue
      add({ label: vm.name || `VM ${vm.vmid}`, kind: 'vm', vmid: vm.vmid, device_id: dev?.id, ip: dev?.ip, parent_id: proxmox, link: 'virtual' })
    }

    // Everything else the inventory found
    for (const d of devices) {
      if (byDevice.has(d.id) || d.vmid || (d.ip && byIp.has(d.ip)) || d.ip === gwIp || d.ip === pveHost) continue
      // A Proxmox MAC (BC:24:11…) that isn't matched to a VM is still a VM/container of the server
      const onPve = proxmox && /proxmox \(vm/i.test(d.vendor || '')
      add({
        label: deviceLabel(d), kind: onPve ? 'vm' : MAP_KINDS.includes(d.kind) ? d.kind : 'unknown', ip: d.ip, device_id: d.id,
        parent_id: onPve ? proxmox : router, link: onPve ? 'virtual' : d.kind === 'phone' ? 'wifi' : 'cable',
      })
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return added
}

/** Saves the position of several nodes at once (null = let the map place it). */
export function savePositions(list) {
  const stmt = db.prepare('UPDATE map_nodes SET x = ?, y = ? WHERE id = ?')
  db.exec('BEGIN')
  try {
    for (const p of Array.isArray(list) ? list : []) {
      const x = p.x == null ? null : Math.round(Number(p.x))
      const y = p.y == null ? null : Math.round(Number(p.y))
      if (!Number.isInteger(Number(p.id)) || Number.isNaN(x) || Number.isNaN(y)) continue
      stmt.run(x, y, Number(p.id))
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  return listNodes()
}

export function resetLayout() {
  db.prepare('UPDATE map_nodes SET x = NULL, y = NULL').run()
  return listNodes()
}

export function clearMap() {
  db.prepare('UPDATE map_nodes SET parent_id = NULL').run()
  db.prepare('DELETE FROM map_nodes').run()
  return []
}
