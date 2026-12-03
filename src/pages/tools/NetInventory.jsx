import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Activity, Box, HeartPulse, CheckCheck, CircleCheck, CircleHelp, Cpu, Lightbulb, Loader2, Monitor, Pencil, Printer, Radar, Router, ScanSearch, Server, Settings2, Smartphone, Trash2, Tv, Zap } from 'lucide-react'
import { GlassCard, PageTitle, Pill, SegmentedToggle } from '../../components/ui.jsx'
import { ActionsMenu, Button, EmptyState, Field, Input, Modal, SearchInput, Select, Textarea, Toggle, useConfirm, useToast } from '../../components/kit.jsx'
import { api, useData } from '../../data.jsx'
import { useNav } from '../../nav.jsx'

export const KINDS = {
  router: { label: 'Router / red', icon: Router, color: 'from-sky-400 to-blue-500' },
  pc: { label: 'Ordenador', icon: Monitor, color: 'from-indigo-400 to-violet-500' },
  server: { label: 'Servidor', icon: Server, color: 'from-slate-500 to-slate-700' },
  vm: { label: 'Máquina virtual', icon: Box, color: 'from-orange-400 to-amber-500' },
  phone: { label: 'Móvil / tablet', icon: Smartphone, color: 'from-emerald-400 to-teal-500' },
  tv: { label: 'TV / multimedia', icon: Tv, color: 'from-fuchsia-400 to-pink-500' },
  printer: { label: 'Impresora', icon: Printer, color: 'from-cyan-400 to-sky-500' },
  iot: { label: 'Domótica / IoT', icon: Lightbulb, color: 'from-yellow-400 to-amber-500' },
  raspberry: { label: 'Raspberry Pi', icon: Cpu, color: 'from-rose-400 to-red-500' },
  unknown: { label: 'Desconocido', icon: CircleHelp, color: 'from-slate-300 to-slate-400' },
}

function timeAgo(iso) {
  if (!iso) return 'nunca'
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'hace un momento'
  if (s < 3600) return `hace ${Math.round(s / 60)} min`
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`
  return `hace ${Math.round(s / 86400)} días`
}

/** Broadcast address of a CIDR, for Wake-on-LAN. */
function broadcastOf(cidr) {
  const [ip, bits] = String(cidr || '').split('/')
  if (!ip || !bits) return '255.255.255.255'
  const n = ip.split('.').reduce((a, b) => (a << 8) + Number(b), 0) >>> 0
  const b = (n | (~(~0 << (32 - Number(bits))) >>> 0)) >>> 0
  return [24, 16, 8, 0].map((s) => (b >>> s) & 255).join('.')
}

const title = (d) => d.name || d.hostname || d.vendor || 'Equipo desconocido'

function EditDevice({ device, onClose, onSaved }) {
  const toast = useToast()
  const [f, setF] = useState({ name: '', kind: '', notes: '' })
  useEffect(() => {
    if (device) setF({ name: device.name || '', kind: device.kind || 'unknown', notes: device.notes || '' })
  }, [device])
  const save = async () => {
    try {
      onSaved(await api('PUT', `/netscan/devices/${device.id}`, { ...f, known: true }))
      toast('Equipo guardado')
      onClose()
    } catch (e) {
      toast(e.message, 'error')
    }
  }
  return (
    <Modal
      open={!!device}
      onClose={onClose}
      title="Editar equipo"
      subtitle={device ? `${device.ip} · ${device.mac}` : ''}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save}>Guardar</Button></>}
    >
      {device && (
        <div className="space-y-3">
          <Field label="Nombre" hint={device.hostname ? `Nombre en la red: ${device.hostname}` : 'Ponle un nombre para reconocerlo'}>
            <Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={device.hostname || device.vendor || 'Ej. Móvil de Arturo'} />
          </Field>
          <Field label="Tipo">
            <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              {Object.entries(KINDS).map(([id, k]) => <option key={id} value={id}>{k.label}</option>)}
            </Select>
          </Field>
          <Field label="Notas">
            <Textarea rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Dónde está, para qué es, IP reservada en el router…" />
          </Field>
          <p className="text-[11px] text-slate-400">Al guardar se marca como conocido.</p>
        </div>
      )}
    </Modal>
  )
}

function DeviceRow({ d, index, cidr, onChange, onEdit }) {
  const { create } = useData()
  const { navigate } = useNav()
  const toast = useToast()
  const confirm = useConfirm()
  const [pinging, setPinging] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const kind = KINDS[d.kind] || KINDS.unknown
  const Icon = kind.icon

  const markKnown = async () => onChange(await api('PUT', `/netscan/devices/${d.id}`, { known: true }))
  const ping = async () => {
    setPinging(true)
    try {
      const r = await api('POST', '/tools/ping', { host: d.ip, count: 2 })
      toast(r.received ? `${title(d)} responde (${r.avg} ms)` : `${title(d)} no responde al ping (puede tener el ping bloqueado)`, r.received ? 'success' : 'error')
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setPinging(false)
    }
  }
  const toWol = async () => {
    await create('wol_devices', { name: title(d), mac: d.mac, broadcast: broadcastOf(cidr), host: d.ip })
    toast('Añadido a Wake-on-LAN')
  }
  const del = async () => {
    if (await confirm({ title: `¿Quitar ${title(d)} del inventario?`, message: 'Si sigue conectado, volverá a aparecer (como nuevo) en el próximo escaneo.' })) {
      onChange(await api('DELETE', `/netscan/devices/${d.id}`))
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 20) * 0.02 }}
      className={`glass relative flex items-center gap-3 p-3 ${menuOpen ? 'z-30' : ''} ${d.online ? '' : 'opacity-60'} ${!d.known ? 'ring-2 ring-amber-400/60' : ''}`}
    >
      <span className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-md ${kind.color}`}>
        <Icon size={19} />
        <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white ${d.online ? 'bg-emerald-500' : 'bg-slate-300'}`} title={d.online ? 'En línea' : 'Desconectado'} />
      </span>
      <button className="min-w-0 flex-1 text-left" onClick={() => onEdit(d)}>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="truncate text-[13px] font-semibold text-slate-900">{title(d)}</span>
          {!d.known && <Pill tone="amber">Nuevo</Pill>}
          {d.vmid && <Pill tone="violet">VM {d.vmid}</Pill>}
        </span>
        <span className="block truncate text-[11px] text-slate-500">
          <span className="font-mono text-slate-700">{d.ip}</span>
          {d.name && d.hostname ? ` · ${d.hostname}` : ''}
          {d.vendor && d.vendor !== title(d) ? ` · ${d.vendor}` : ''}
        </span>
        <span className="block truncate font-mono text-[10px] text-slate-400">
          {d.mac} · {d.online ? 'en línea' : `visto ${timeAgo(d.last_seen)}`}
        </span>
      </button>
      <div className="flex shrink-0 items-center">
        {!d.known && (
          <Button size="sm" icon={CircleCheck} onClick={markKnown} className="mr-1">Es mío</Button>
        )}
        <ActionsMenu
          onOpenChange={setMenuOpen}
          items={[
            !d.known && { label: 'Es mío (conocido)', icon: CircleCheck, onClick: markKnown },
            { label: 'Editar', icon: Pencil, onClick: () => onEdit(d) },
            { label: pinging ? 'Haciendo ping…' : 'Hacer ping', icon: Activity, onClick: ping },
            { label: 'Escanear puertos', icon: Radar, onClick: () => navigate('diagnostico', { host: d.ip, tab: 'ports' }) },
            { label: 'Vigilar en el monitor', icon: HeartPulse, onClick: () => navigate('monitor', { host: d.ip, name: title(d) }) },
            { label: 'Añadir a Wake-on-LAN', icon: Zap, onClick: toWol },
            { label: 'Quitar de la lista', icon: Trash2, danger: true, onClick: del },
          ]}
        />
      </div>
    </motion.div>
  )
}

function ConfigCard({ st, onChange }) {
  const toast = useToast()
  const [cidr, setCidr] = useState(st.config.cidr || '')
  const [minutes, setMinutes] = useState(st.config.minutes)
  const save = async (patch) => {
    try {
      onChange(await api('PUT', '/netscan/config', patch))
      toast('Configuración guardada')
    } catch (e) {
      toast(e.message, 'error')
    }
  }
  return (
    <GlassCard hover={false} className="p-5">
      <h3 className="mb-3 flex items-center gap-2 text-[14px] font-semibold text-slate-900"><Settings2 size={15} className="text-indigo-500" /> Configuración</h3>
      <div className="space-y-4">
        <Field label="Red a escanear" hint={`Vacío = automática (${st.autoCidr || 'no detectada'}). Como mucho una /22.`}>
          <div className="flex gap-2">
            <Input value={cidr} onChange={(e) => setCidr(e.target.value)} placeholder={st.autoCidr || '192.168.1.0/24'} className="flex-1 font-mono" />
            <Button onClick={() => save({ cidr: cidr.trim() })} disabled={cidr.trim() === (st.config.cidr || '')}>Guardar</Button>
          </div>
        </Field>
        <Toggle size="sm" checked={st.config.enabled} onChange={(v) => save({ enabled: v })} label="Escanear automáticamente" />
        {st.config.enabled && (
          <div className="flex items-center gap-2 pl-11 text-[12px] text-slate-500">
            cada
            <Input type="number" min={5} max={1440} value={minutes} onChange={(e) => setMinutes(e.target.value)} onBlur={() => Number(minutes) !== st.config.minutes && save({ minutes: Number(minutes) })} className="w-20 font-mono" />
            minutos
          </div>
        )}
        <p className="text-[11px] leading-relaxed text-slate-400">
          El servidor hace ping a cada IP de la red y lee su tabla ARP, así que también ve equipos que bloquean el ping. Los equipos nuevos se avisan por Telegram (actívalo en Ajustes).
          {st.vendorsDb ? ` Base de fabricantes: ${st.vendorsDb.toLocaleString('es-ES')}.` : ' La base de fabricantes se descarga en el primer escaneo.'}
        </p>
      </div>
    </GlassCard>
  )
}

export default function NetInventory({ params = {} }) {
  const toast = useToast()
  const [st, setSt] = useState(null)
  const [scanning, setScanning] = useState(false)
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState(params.q || '')
  const [editing, setEditing] = useState(null)

  const load = () => api('GET', '/netscan').then(setSt).catch((e) => toast(e.message, 'error'))
  useEffect(() => {
    load()
    const id = setInterval(load, 30000)
    return () => clearInterval(id)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const scan = async () => {
    setScanning(true)
    try {
      const r = await api('POST', '/netscan/scan')
      setSt(r)
      const { online, newDevices, ms } = r.result
      toast(`${online} equipos en línea${newDevices ? ` · ${newDevices} nuevos` : ''} (${(ms / 1000).toFixed(1)} s)`)
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setScanning(false)
    }
  }
  const allKnown = async () => setSt(await api('POST', '/netscan/known-all'))

  const devices = useMemo(() => st?.devices || [], [st])
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase()
    return devices.filter((d) => {
      if (filter === 'online' && !d.online) return false
      if (filter === 'new' && d.known) return false
      if (!term) return true
      return [d.name, d.hostname, d.vendor, d.ip, d.mac, d.notes, KINDS[d.kind]?.label].some((v) => String(v || '').toLowerCase().includes(term))
    })
  }, [devices, filter, q])

  if (!st) {
    return (
      <div className="flex items-center gap-2 p-6 text-[13px] text-slate-500"><Loader2 size={16} className="animate-spin" /> Cargando…</div>
    )
  }
  const online = devices.filter((d) => d.online).length
  const unknown = devices.filter((d) => !d.known).length
  const busy = scanning || st.running

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle accent="de red" subtitle="Todos los equipos conectados a tu red, con su IP, MAC y fabricante. Te avisa si aparece uno nuevo.">Inventario</PageTitle>
        <Button variant="primary" icon={busy ? Loader2 : ScanSearch} onClick={scan} disabled={busy} className={busy ? '[&_svg]:animate-spin' : ''}>
          {busy ? 'Escaneando…' : 'Escanear ahora'}
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ['En línea', online, 'text-emerald-600'],
          ['Equipos vistos', devices.length, 'text-slate-900'],
          ['Sin revisar', unknown, unknown ? 'text-amber-600' : 'text-slate-900'],
          ['Último escaneo', st.lastScan ? timeAgo(st.lastScan) : 'nunca', 'text-slate-900 text-[15px]'],
        ].map(([label, value, cls]) => (
          <GlassCard key={label} hover={false} className="p-4">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
            <p className={`mt-1 text-[22px] font-semibold ${cls}`}>{value}</p>
          </GlassCard>
        ))}
      </div>

      {st.lastResult?.pingProblem && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-[12px] text-amber-800">
          {st.lastResult.pingProblem === 'missing' ? 'El comando ping no está instalado en el servidor' : 'El servidor no tiene permiso para hacer ping'}: el inventario
          funciona igual (usa ARP), pero el ping de Diagnóstico de red fallará. Se arregla actualizando el panel con <span className="font-mono">deploy/update.sh</span>.
        </p>
      )}
      {st.lastError && (
        <p className="rounded-2xl bg-rose-50 px-4 py-3 text-[12px] text-rose-700">Último escaneo con error: {st.lastError}</p>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-3">
          {unknown > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-[12px] text-amber-800">
              <span><b>{unknown === 1 ? '1 equipo sin revisar' : `${unknown} equipos sin revisar`}</b>. Si los reconoces, márcalos como tuyos; si no, revisa tu Wi-Fi.</span>
              <Button size="sm" icon={CheckCheck} onClick={allKnown}>Todos son míos</Button>
            </div>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SearchInput value={q} onChange={setQ} placeholder="Buscar por nombre, IP, MAC o fabricante" className="w-full min-w-0 sm:flex-1" />
            <div className="no-scrollbar self-start overflow-x-auto">
            <SegmentedToggle
              id="netinv"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: `Todos (${devices.length})` },
                { value: 'online', label: `En línea (${online})` },
                { value: 'new', label: `Nuevos (${unknown})` },
              ]}
            />
            </div>
          </div>

          {devices.length === 0 ? (
            <EmptyState
              icon={ScanSearch}
              title={busy ? 'Escaneando tu red…' : 'Aún no se ha escaneado la red'}
              text={`Se revisará ${st.cidr || 'tu red local'}. Tarda unos segundos.`}
              action={!busy && <Button variant="primary" icon={ScanSearch} onClick={scan}>Escanear ahora</Button>}
            />
          ) : shown.length === 0 ? (
            <p className="px-1 py-6 text-center text-[12px] text-slate-400">Ningún equipo coincide con el filtro.</p>
          ) : (
            <div className="space-y-2">
              {shown.map((d, i) => <DeviceRow key={d.id} d={d} index={i} cidr={st.cidr} onChange={setSt} onEdit={setEditing} />)}
            </div>
          )}
        </div>
        <div className="space-y-5">
          <ConfigCard key={`${st.config.cidr}-${st.config.minutes}`} st={st} onChange={setSt} />
        </div>
      </div>

      <EditDevice device={editing} onClose={() => setEditing(null)} onSaved={setSt} />
    </div>
  )
}
