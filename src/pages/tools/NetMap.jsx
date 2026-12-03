import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Box, Globe, LayoutGrid, Maximize2, Network, Plus, Power, Radar, Server, Shield, Trash2, Waypoints, Wand2, Wifi, ZoomIn, ZoomOut } from 'lucide-react'
import { GlassCard, PageTitle } from '../../components/ui.jsx'
import { ActionsMenu, Button, EmptyState, Field, IconButton, Input, Modal, Select, Textarea, useConfirm, useToast } from '../../components/kit.jsx'
import { api, useData, useProxmox } from '../../data.jsx'
import { useNav } from '../../nav.jsx'
import { KINDS } from './NetInventory.jsx'

export const MAP_KINDS = {
  internet: { label: 'Internet', icon: Globe, color: 'from-sky-400 to-indigo-500' },
  router: KINDS.router,
  switch: { label: 'Switch', icon: Network, color: 'from-cyan-400 to-blue-500' },
  ap: { label: 'Punto de acceso Wi-Fi', icon: Wifi, color: 'from-teal-400 to-cyan-500' },
  firewall: { label: 'Firewall', icon: Shield, color: 'from-rose-400 to-red-500' },
  proxmox: { label: 'Servidor Proxmox', icon: Server, color: 'from-orange-400 to-orange-600' },
  server: KINDS.server,
  vm: { ...KINDS.vm, icon: Box },
  pc: KINDS.pc,
  phone: KINDS.phone,
  tv: KINDS.tv,
  printer: KINDS.printer,
  iot: KINDS.iot,
  raspberry: KINDS.raspberry,
  unknown: { ...KINDS.unknown, label: 'Otro' },
}
const KIND_ORDER = Object.keys(MAP_KINDS)
const LINKS = { cable: 'Cable', wifi: 'Wi-Fi', virtual: 'Virtual (dentro del servidor)' }
const DASH = { cable: undefined, wifi: '7 5', virtual: '2 4' }

const NW = 156 // node size
const NH = 56
const GX = 28 // horizontal gap
const GY = 24 // gap between rows of a grid of devices
const VGAP = 64 // gap between levels
const PAD = 32

/**
 * Tree layout: each node centred over what hangs from it. Devices with nothing below them
 * are packed in a grid (so a router with 20 devices doesn't become a 4000 px wide row).
 */
function autoLayout(nodes) {
  const ids = new Set(nodes.map((n) => n.id))
  const kids = new Map()
  const roots = []
  const order = (a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.label.localeCompare(b.label, 'es')
  for (const n of nodes) {
    if (n.parent_id && ids.has(n.parent_id)) kids.set(n.parent_id, [...(kids.get(n.parent_id) || []), n])
    else roots.push(n)
  }
  for (const list of kids.values()) list.sort(order)
  roots.sort(order)

  const memo = new Map()
  const measure = (id, seen = new Set()) => {
    if (memo.has(id)) return memo.get(id)
    seen.add(id)
    const ks = (kids.get(id) || []).filter((k) => !seen.has(k.id))
    const inner = ks.filter((k) => (kids.get(k.id) || []).length)
    const leaves = ks.filter((k) => !(kids.get(k.id) || []).length)
    let kw = 0
    let kh = 0
    for (const k of inner) {
      const m = measure(k.id, seen)
      kw += m.w + GX
      kh = Math.max(kh, m.h)
    }
    const cols = leaves.length ? Math.min(leaves.length, leaves.length > 8 ? 5 : 4) : 0
    if (cols) {
      const rows = Math.ceil(leaves.length / cols)
      kw += cols * NW + (cols - 1) * GX + GX
      kh = Math.max(kh, rows * NH + (rows - 1) * GY)
    }
    kw = Math.max(0, kw - GX)
    const m = { w: Math.max(NW, kw), h: ks.length ? NH + VGAP + kh : NH, kw, inner, leaves, cols }
    memo.set(id, m)
    return m
  }
  const out = new Map()
  const place = (id, x0, y0) => {
    const m = measure(id)
    out.set(id, { x: x0 + m.w / 2 - NW / 2, y: y0 })
    let cursor = x0 + (m.w - m.kw) / 2
    const cy = y0 + NH + VGAP
    for (const k of m.inner) {
      place(k.id, cursor, cy)
      cursor += measure(k.id).w + GX
    }
    m.leaves.forEach((k, i) => {
      const col = i % m.cols
      const row = Math.floor(i / m.cols)
      const x = cursor + col * (NW + GX)
      out.set(k.id, { x, y: cy + row * (NH + GY) })
    })
  }
  let x = PAD
  for (const r of roots) {
    place(r.id, x, PAD)
    x += measure(r.id).w + GX * 2
  }
  return out
}

/** Positions: saved ones, the automatic layout if none is saved, or a free spot near the parent for new nodes. */
function computePositions(nodes) {
  const saved = nodes.filter((n) => n.x != null && n.y != null)
  if (!saved.length) return autoLayout(nodes)
  const out = new Map(saved.map((n) => [n.id, { x: n.x, y: n.y }]))
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const pending = nodes.filter((n) => !out.has(n.id))
  // Parents first, so their children can be placed under them
  for (let guard = 0; pending.length && guard < 5000; guard++) {
    const i = pending.findIndex((n) => !n.parent_id || !byId.has(n.parent_id) || out.has(n.parent_id) || !pending.some((p) => p.id === n.parent_id))
    const n = pending.splice(i === -1 ? 0 : i, 1)[0]
    const parent = n.parent_id ? out.get(n.parent_id) : null
    const bx = parent ? parent.x : PAD
    const by = parent ? parent.y + NH + VGAP : PAD
    const taken = [...out.values()]
    let spot = null
    for (let row = 0; row < 40 && !spot; row++) {
      for (let col = 0; col < 12 && !spot; col++) {
        const c = { x: bx + col * (NW + GX), y: by + row * (NH + GY) }
        if (!taken.some((o) => Math.abs(o.x - c.x) < NW + 8 && Math.abs(o.y - c.y) < NH + 8)) spot = c
      }
    }
    out.set(n.id, spot || { x: bx, y: by })
  }
  return out
}

/** Line from a node to what hangs from it, avoiding passing behind other nodes. */
function edgePath(p, c, others) {
  const px = p.x + NW / 2
  const cx = c.x + NW / 2
  if (c.y < p.y + NH + 12) return `M ${px} ${p.y + NH / 2} L ${cx} ${c.y + NH / 2}` // beside or above: straight
  const bus = p.y + NH + Math.min(VGAP / 2, Math.max(12, (c.y - p.y - NH) / 2))
  const blocks = (x, y1, y2) => others.some((o) => o !== c && o !== p && x > o.x - 2 && x < o.x + NW + 2 && o.y < y2 && o.y + NH > y1)
  // Straight down into the top if nothing is in the way…
  if (!blocks(cx, bus, c.y)) return `M ${px} ${p.y + NH} V ${bus} H ${cx} V ${c.y}`
  // …otherwise down the gap beside it (left, or right if the left one is taken) and into its side
  const left = c.x - GX / 2
  if (!blocks(left, bus, c.y + NH / 2)) return `M ${px} ${p.y + NH} V ${bus} H ${left} V ${c.y + NH / 2} H ${c.x}`
  const right = c.x + NW + GX / 2
  return `M ${px} ${p.y + NH} V ${bus} H ${right} V ${c.y + NH / 2} H ${c.x + NW}`
}

// ——— Edit / add ———

function NodeForm({ open, onClose, node, preset, nodes, devices, vms, onAddChild }) {
  const { create, update, remove } = useData()
  const { power } = useProxmox()
  const { navigate } = useNav()
  const toast = useToast()
  const confirm = useConfirm()
  const [f, setF] = useState({})
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setError('')
    setF(
      node
        ? { label: node.label, kind: node.kind || 'unknown', ip: node.ip || '', parent_id: node.parent_id ?? '', link: node.link || 'cable', device_id: node.device_id ?? '', vmid: node.vmid ?? '', notes: node.notes || '' }
        : { label: '', kind: 'pc', ip: '', parent_id: preset?.parent_id ?? '', link: 'cable', device_id: '', vmid: '', notes: '' },
    )
  }, [open, node, preset])

  // A node can't hang from itself or from anything that hangs from it
  const blocked = useMemo(() => {
    const s = new Set()
    if (!node) return s
    const walk = (id) => {
      s.add(id)
      for (const n of nodes) if (n.parent_id === id && !s.has(n.id)) walk(n.id)
    }
    walk(node.id)
    return s
  }, [node, nodes])

  const pickDevice = (id) => {
    const d = devices.find((x) => x.id === Number(id))
    setF((v) => ({
      ...v,
      device_id: id,
      label: v.label || (d ? d.name || d.hostname || d.vendor || '' : ''),
      ip: v.ip || d?.ip || '',
      kind: d && (v.kind === 'unknown' || (!node && v.kind === 'pc')) && MAP_KINDS[d.kind] ? d.kind : v.kind,
    }))
  }
  const pickVm = (vmid) => {
    const vm = vms.find((x) => x.vmid === Number(vmid))
    setF((v) => ({ ...v, vmid, label: v.label || vm?.name || '', ...(vm ? { kind: 'vm', link: 'virtual' } : {}) }))
  }

  const save = async () => {
    const body = {
      label: f.label.trim(), kind: f.kind, ip: f.ip.trim() || null, link: f.link, notes: f.notes.trim() || null,
      parent_id: f.parent_id === '' ? null : Number(f.parent_id), device_id: f.device_id === '' ? null : Number(f.device_id), vmid: f.vmid === '' ? null : Number(f.vmid),
    }
    if (!body.label) return setError('Ponle un nombre')
    try {
      if (node) await update('map_nodes', node.id, body)
      else await create('map_nodes', body)
      toast(node ? 'Guardado' : `${body.label} añadido al mapa`)
      onClose()
    } catch (e) {
      setError(e.message)
    }
  }

  const del = async () => {
    const kids = nodes.filter((n) => n.parent_id === node.id).length
    const parent = nodes.find((n) => n.id === node.parent_id)
    const msg = kids ? `Los ${kids} equipos conectados a él pasarán a estar conectados a ${parent ? parent.label : 'nada'}.` : 'Se quita del mapa (no se borra del inventario ni de Proxmox).'
    if (!(await confirm({ title: `¿Quitar “${node.label}” del mapa?`, message: msg, confirmText: 'Quitar' }))) return
    await remove('map_nodes', node.id)
    toast('Quitado del mapa')
    onClose()
  }

  const vm = node?.vmid ? vms.find((x) => x.vmid === node.vmid) : null
  const start = async () => {
    try {
      await power(vm, 'start')
      toast(`Encendiendo ${vm.name}…`)
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={node ? node.label : 'Añadir al mapa'}
      subtitle={node ? MAP_KINDS[node.kind]?.label : 'Un equipo, un switch, un punto de acceso…'}
      footer={
        <>
          {node && <Button variant="danger" icon={Trash2} onClick={del} className="mr-auto">Quitar</Button>}
          {node && <Button icon={Plus} onClick={() => onAddChild(node.id)}>Conectar otro aquí</Button>}
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={save}>{node ? 'Guardar' : 'Añadir'}</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); save() }} className="grid grid-cols-2 gap-4">
        {node && (node.ip || (vm && vm.status !== 'running')) && (
          <div className="col-span-2 flex flex-wrap gap-2">
            {node.ip && <Button size="sm" icon={Radar} onClick={() => navigate('diagnostico', { host: node.ip })}>Ping y puertos</Button>}
            {vm && vm.status !== 'running' && <Button size="sm" icon={Power} onClick={start}>Encender {vm.type === 'lxc' ? 'contenedor' : 'VM'}</Button>}
          </div>
        )}
        <Field label="Nombre" className="col-span-2"><Input autoFocus={!node} value={f.label || ''} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Switch del salón" /></Field>
        <Field label="Tipo">
          <Select value={f.kind || 'unknown'} onChange={(e) => setF({ ...f, kind: e.target.value })}>
            {Object.entries(MAP_KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
        </Field>
        <Field label="IP"><Input value={f.ip || ''} onChange={(e) => setF({ ...f, ip: e.target.value })} placeholder="192.168.1.20" /></Field>
        <Field label="Conectado a">
          <Select value={f.parent_id ?? ''} onChange={(e) => setF({ ...f, parent_id: e.target.value })}>
            <option value="">Nada (arriba del todo)</option>
            {nodes.filter((n) => !blocked.has(n.id)).sort((a, b) => a.label.localeCompare(b.label, 'es')).map((n) => <option key={n.id} value={n.id}>{n.label}{n.ip ? ` (${n.ip})` : ''}</option>)}
          </Select>
        </Field>
        <Field label="Conexión">
          <Select value={f.link || 'cable'} onChange={(e) => setF({ ...f, link: e.target.value })}>
            {Object.entries(LINKS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Equipo del inventario" hint="Le da el estado encendido/apagado" className="col-span-2 sm:col-span-1">
          <Select value={f.device_id ?? ''} onChange={(e) => pickDevice(e.target.value)}>
            <option value="">Ninguno</option>
            {devices.map((d) => <option key={d.id} value={d.id}>{d.name || d.hostname || d.vendor || 'Equipo'} · {d.ip}</option>)}
          </Select>
        </Field>
        <Field label="Máquina de Proxmox" className="col-span-2 sm:col-span-1">
          <Select value={f.vmid ?? ''} onChange={(e) => pickVm(e.target.value)}>
            <option value="">Ninguna</option>
            {vms.map((v) => <option key={v.vmid} value={v.vmid}>{v.vmid} · {v.name}</option>)}
          </Select>
        </Field>
        <Field label="Notas" className="col-span-2"><Textarea rows={2} value={f.notes || ''} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Opcional" /></Field>
        {error && <p className="col-span-2 rounded-xl bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{error}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  )
}

// ——— Map ———

function MapNode({ node, pos, status, dragging, onPointerDown }) {
  const k = MAP_KINDS[node.kind] || MAP_KINDS.unknown
  const Icon = k.icon
  const sub = [node.ip, node.vmid ? `${node.kind === 'vm' ? 'ID' : 'VM'} ${node.vmid}` : null].filter(Boolean).join(' · ') || k.label
  return (
    <div
      onPointerDown={onPointerDown}
      title={`${node.label}${node.ip ? ` · ${node.ip}` : ''}${status === 'on' ? ' · encendido' : status === 'off' ? ' · apagado' : ''}`}
      className={`absolute flex touch-none select-none items-center gap-2.5 rounded-2xl bg-white/95 px-2.5 ring-1 transition-shadow ${dragging ? 'z-20 cursor-grabbing shadow-xl ring-indigo-300' : 'cursor-grab shadow-sm ring-slate-200 hover:ring-indigo-300'}`}
      style={{ left: pos.x, top: pos.y, width: NW, height: NH }}
    >
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white ${status === 'off' ? 'from-slate-300 to-slate-400' : k.color}`}>
        <Icon size={17} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[12px] font-semibold ${status === 'off' ? 'text-slate-500' : 'text-slate-800'}`}>{node.label}</span>
        <span className="block truncate text-[10px] text-slate-500">{sub}</span>
      </span>
      {status !== 'unknown' && <span className={`absolute right-2 top-2 h-2 w-2 rounded-full ${status === 'on' ? 'bg-emerald-500' : 'bg-slate-300'}`} />}
    </div>
  )
}

export default function NetMap() {
  const { data, reload } = useData()
  const { vms: allVms } = useProxmox()
  const toast = useToast()
  const confirm = useConfirm()
  const [devices, setDevices] = useState([])
  const [form, setForm] = useState(null) // { node } | { preset }
  const [zoom, setZoom] = useState(1)
  const [drag, setDrag] = useState(null) // { id, x, y }
  const [busy, setBusy] = useState(false)
  const dragRef = useRef(null)
  const boxRef = useRef(null)
  const fitted = useRef(false)

  const nodes = data.map_nodes || []
  const vms = useMemo(() => allVms.filter((v) => !v.template), [allVms])

  useEffect(() => {
    const load = () => api('GET', '/netscan').then((s) => setDevices(s.devices || [])).catch(() => {})
    load()
    const id = setInterval(load, 30000)
    return () => clearInterval(id)
  }, [])

  const status = useMemo(() => {
    const vmById = new Map(vms.map((v) => [v.vmid, v]))
    const devById = new Map(devices.map((d) => [d.id, d]))
    const devByIp = new Map(devices.map((d) => [d.ip, d]))
    const out = new Map()
    for (const n of nodes) {
      const vm = n.vmid ? vmById.get(n.vmid) : null
      const d = (n.device_id && devById.get(n.device_id)) || (n.ip && devByIp.get(n.ip))
      out.set(n.id, vm ? (vm.status === 'running' ? 'on' : 'off') : d ? (d.online ? 'on' : 'off') : 'unknown')
    }
    return out
  }, [nodes, vms, devices])

  const positions = useMemo(() => {
    const p = computePositions(nodes)
    if (drag) p.set(drag.id, { x: drag.x, y: drag.y })
    return p
  }, [nodes, drag])

  const all = [...positions.values()]
  const W = Math.max(600, ...all.map((p) => p.x + NW)) + PAD
  const H = Math.max(320, ...all.map((p) => p.y + NH)) + PAD

  const fit = () => {
    const w = boxRef.current?.clientWidth
    if (w) setZoom(Math.max(0.35, Math.min(1, Math.floor(((w - 8) / W) * 20) / 20)))
  }
  // Fit the whole map in the box the first time it's shown
  useLayoutEffect(() => {
    if (!fitted.current && nodes.length && boxRef.current) {
      fitted.current = true
      fit()
    }
  }) // eslint-disable-line react-hooks/exhaustive-deps

  const onPointerDown = (e, node) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = positions.get(node.id)
    dragRef.current = { id: node.id, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y, moved: false }
  }
  const onPointerMove = (e) => {
    const d = dragRef.current
    if (!d) return
    const dx = (e.clientX - d.sx) / zoom
    const dy = (e.clientY - d.sy) / zoom
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    d.moved = true
    setDrag({ id: d.id, x: Math.max(0, Math.round((d.ox + dx) / 4) * 4), y: Math.max(0, Math.round((d.oy + dy) / 4) * 4) })
  }
  const onPointerUp = async () => {
    const d = dragRef.current
    dragRef.current = null
    if (!d) return
    if (!d.moved) {
      setDrag(null)
      return setForm({ node: nodes.find((n) => n.id === d.id) })
    }
    // The first time something is moved, every position gets saved, so the rest stay where they are
    const list = nodes.map((n) => ({ id: n.id, ...positions.get(n.id) })).map(({ id, x, y }) => ({ id, x, y }))
    try {
      await api('PUT', '/netmap/positions', { positions: list })
      await reload()
    } catch (e) {
      toast(e.message, 'error')
    }
    setDrag(null)
  }

  const generate = async () => {
    setBusy(true)
    try {
      const r = await api('POST', '/netmap/generate')
      await reload()
      fitted.current = false
      toast(r.added ? `${r.added} equipos añadidos al mapa` : 'Ya está todo lo del inventario en el mapa', r.added ? 'success' : 'info')
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const relayout = async () => {
    if (!(await confirm({ title: '¿Ordenar el mapa automáticamente?', message: 'Los equipos que hayas movido a mano vuelven a su sitio automático.', confirmText: 'Ordenar', danger: false }))) return
    await api('POST', '/netmap/reset-layout')
    await reload()
    fitted.current = false
  }
  const clearAll = async () => {
    if (!(await confirm({ title: '¿Borrar todo el mapa?', message: `Se quitan los ${nodes.length} equipos del mapa. El inventario y Proxmox no se tocan.`, confirmText: 'Borrar el mapa' }))) return
    await api('POST', '/netmap/clear')
    await reload()
  }

  const on = [...status.values()].filter((s) => s === 'on').length
  const off = [...status.values()].filter((s) => s === 'off').length
  const defaultParent = nodes.find((n) => n.kind === 'router')?.id ?? ''

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle accent="de red" subtitle={nodes.length ? `${nodes.length} en el mapa · ${on} encendidos${off ? ` · ${off} apagados` : ''}. Arrastra para mover, pulsa para editar.` : 'Un esquema de tu red que puedes editar a tu gusto.'}>
          Mapa
        </PageTitle>
        {nodes.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Button icon={Wand2} onClick={generate} disabled={busy}>Completar desde el inventario</Button>
            <Button variant="primary" icon={Plus} onClick={() => setForm({ preset: { parent_id: defaultParent } })}>Añadir</Button>
            <ActionsMenu items={[{ label: 'Ordenar automáticamente', icon: LayoutGrid, onClick: relayout }, { label: 'Borrar todo el mapa', icon: Trash2, danger: true, onClick: clearAll }]} />
          </div>
        )}
      </div>

      {nodes.length === 0 ? (
        <EmptyState
          icon={Waypoints}
          title="Dibuja tu red"
          text="El panel puede montar el mapa con lo que encuentra el inventario y tus máquinas de Proxmox: Internet, el router, el servidor con sus VMs y el resto de equipos. Luego lo editas como quieras."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" icon={Wand2} onClick={generate} disabled={busy}>{busy ? 'Generando…' : 'Generar desde el inventario'}</Button>
              <Button icon={Plus} onClick={() => setForm({ preset: { parent_id: '' } })}>Empezar en blanco</Button>
            </div>
          }
        />
      ) : (
        <GlassCard hover={false} className="p-3 sm:p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Encendido</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-slate-300" /> Apagado</span>
              {Object.entries(LINKS).map(([k, v]) => (
                <span key={k} className="flex items-center gap-1.5">
                  <svg width="22" height="6" aria-hidden="true"><line x1="0" y1="3" x2="22" y2="3" stroke="currentColor" strokeWidth="1.5" strokeDasharray={DASH[k]} /></svg> {v.split(' (')[0]}
                </span>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <IconButton icon={ZoomOut} label="Alejar" onClick={() => setZoom((z) => Math.max(0.35, +(z - 0.1).toFixed(2)))} />
              <button onClick={() => setZoom(1)} className="w-11 text-center text-[11px] font-semibold tabular-nums text-slate-500">{Math.round(zoom * 100)} %</button>
              <IconButton icon={ZoomIn} label="Acercar" onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.1).toFixed(2)))} />
              <IconButton icon={Maximize2} label="Ajustar a la pantalla" onClick={fit} />
            </div>
          </div>
          <div ref={boxRef} className="overflow-auto rounded-xl bg-slate-50/70" style={{ height: 'min(70vh, 720px)' }}>
            <div style={{ width: W * zoom, height: H * zoom }}>
              <div
                className="relative origin-top-left"
                style={{ width: W, height: H, transform: `scale(${zoom})`, backgroundImage: 'radial-gradient(circle, rgba(100,116,139,.22) 1px, transparent 1px)', backgroundSize: '24px 24px' }}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
              >
                <svg className="pointer-events-none absolute inset-0 text-slate-400" width={W} height={H} aria-hidden="true">
                  {nodes.map((n) => {
                    const p = n.parent_id && positions.get(n.parent_id)
                    const c = positions.get(n.id)
                    if (!p || !c) return null
                    const dim = status.get(n.id) === 'off'
                    return <path key={n.id} d={edgePath(p, c, all)} fill="none" stroke="currentColor" strokeWidth={1.6} strokeDasharray={DASH[n.link || 'cable']} opacity={dim ? 0.35 : 0.85} strokeLinejoin="round" />
                  })}
                </svg>
                {nodes.map((n) => (
                  <MapNode key={n.id} node={n} pos={positions.get(n.id)} status={status.get(n.id)} dragging={drag?.id === n.id} onPointerDown={(e) => onPointerDown(e, n)} />
                ))}
              </div>
            </div>
          </div>
        </GlassCard>
      )}

      <NodeForm
        open={!!form}
        onClose={() => setForm(null)}
        node={form?.node}
        preset={form?.preset}
        nodes={nodes}
        devices={devices}
        vms={vms}
        onAddChild={(parent_id) => setForm({ preset: { parent_id } })}
      />
    </div>
  )
}
