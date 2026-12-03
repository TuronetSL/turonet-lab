import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Boxes, Cpu, ExternalLink, HardDrive, ListTodo, Loader2, MemoryStick, Monitor, NotebookPen, Pencil, Play, Power, PowerOff,
  RotateCw, Server, Star, Clock, Zap, Copy, ShieldCheck, Camera, History, RotateCcw, LineChart, ChevronDown,
} from 'lucide-react'
import HistoryCharts from '../components/History.jsx'
import { GlassCard, PageTitle, Pill, StatusDot, ease } from '../components/ui.jsx'
import { ActionsMenu, Button, Drawer, EmptyState, Field, Input, SearchInput, Textarea, Toggle, useConfirm, useToast } from '../components/kit.jsx'
import { Ring } from '../components/charts.jsx'
import { Bar, SubjectBadge, SubjectSelect, TaskStatusPill } from '../components/common.jsx'
import { dueLabel, formatBytes, formatUptime, useData, useLookups, useProxmox } from '../data.jsx'
import { useNav } from '../nav.jsx'

const ACTION_TEXT = {
  start: { label: 'Encender', doing: 'Encendiendo…', done: 'encendida' },
  shutdown: { label: 'Apagar', doing: 'Apagando…', done: 'apagándose' },
  reboot: { label: 'Reiniciar', doing: 'Reiniciando…', done: 'reiniciándose' },
  stop: { label: 'Forzar apagado', doing: 'Deteniendo…', done: 'detenida' },
}

export function usePowerAction() {
  const { power } = useProxmox()
  const { vmMeta } = useLookups()
  const confirm = useConfirm()
  const toast = useToast()
  return async (vm, action) => {
    const name = vmMeta.get(vm.vmid)?.alias || vm.name
    if (vm.self) return toast('Aquí funciona este panel: apágalo o reinícialo desde la web de Proxmox', 'error')
    if (action !== 'start') {
      const msgs = {
        shutdown: `Se enviará una orden de apagado ordenado a ${name} (${vm.vmid}). El sistema cerrará sus servicios antes de apagarse.`,
        reboot: `${name} (${vm.vmid}) se reiniciará. Se cortarán las conexiones que tenga abiertas.`,
        stop: `Se cortará la corriente de ${name} (${vm.vmid}) de golpe, como desenchufarla. Úsalo solo si no responde al apagado normal: puedes perder datos no guardados.`,
      }
      const ok = await confirm({ title: `¿${ACTION_TEXT[action].label} ${name}?`, message: msgs[action], confirmText: ACTION_TEXT[action].label, danger: action !== 'reboot' ? true : false })
      if (!ok) return
    }
    try {
      toast(`${name}: ${ACTION_TEXT[action].doing}`, 'info')
      await power(vm, action)
      toast(`${name} ${ACTION_TEXT[action].done}`)
    } catch (e) {
      toast(e.message, 'error')
    }
  }
}

export function SelfPill() {
  return <Pill tone="green"><ShieldCheck size={11} /> Este panel</Pill>
}

export function VmStatusPill({ vm }) {
  const { busy } = useProxmox()
  const b = busy[vm.vmid]
  if (b) return <Pill tone="blue"><Loader2 size={11} className="animate-spin" /> {ACTION_TEXT[b].doing}</Pill>
  if (vm.template) return <Pill>Plantilla</Pill>
  return vm.status === 'running' ? <Pill tone="green"><StatusDot tone="green" /> Encendida</Pill> : <Pill><StatusDot tone="slate" /> Apagada</Pill>
}

export function VmTypeIcon({ vm, size = 40 }) {
  const lxc = vm.type === 'lxc'
  const on = vm.status === 'running'
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-2xl text-white shadow-md transition ${on ? (lxc ? 'bg-gradient-to-br from-emerald-400 to-teal-500' : 'bg-gradient-to-br from-indigo-400 to-violet-500') : 'bg-gradient-to-br from-slate-300 to-slate-400'}`} style={{ width: size, height: size }}>
      {lxc ? <Boxes size={size * 0.45} /> : <Monitor size={size * 0.45} />}
    </span>
  )
}

function VmIps({ vm, compact }) {
  const { getIps } = useProxmox()
  const [state, setState] = useState({ loading: false, ips: [], error: '' })
  const toast = useToast()
  useEffect(() => {
    if (vm.status !== 'running') return setState({ loading: false, ips: [], error: '' })
    let alive = true
    setState((s) => ({ ...s, loading: true }))
    getIps(vm)
      .then((r) => alive && setState({ loading: false, ips: r.ips || [], error: r.error || '' }))
      .catch((e) => alive && setState({ loading: false, ips: [], error: e.message }))
    return () => { alive = false }
  }, [vm.vmid, vm.status, getIps]) // eslint-disable-line react-hooks/exhaustive-deps
  if (vm.status !== 'running') return <span className="text-slate-400">—</span>
  if (state.loading) return <span className="text-slate-400">buscando…</span>
  if (!state.ips.length) {
    const hint = vm.type === 'qemu' ? 'Instala qemu-guest-agent en la VM y activa "QEMU Guest Agent" en sus opciones para ver la IP' : state.error
    return <span className="text-slate-400" title={hint}>{compact ? 'sin IP' : vm.type === 'qemu' ? 'Sin guest agent' : 'Sin IP'}</span>
  }
  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        navigator.clipboard?.writeText(state.ips[0]).then(() => toast(`${state.ips[0]} copiada`, 'info'), () => {})
      }}
      className="inline-flex items-center gap-1 font-mono text-slate-700 hover:text-indigo-600"
      title="Copiar IP"
    >
      {state.ips.join(', ')} {!compact && <Copy size={11} className="text-slate-300" />}
    </button>
  )
}

function proxmoxLink(url, vm) {
  return url ? `${url}/#v1:0:=${vm.type}%2F${vm.vmid}` : null
}

function VmCard({ vm, index, onOpen }) {
  const { busy, status } = useProxmox()
  const { vmMeta } = useLookups()
  const { data, saveVmMeta } = useData()
  const doPower = usePowerAction()
  const meta = vmMeta.get(vm.vmid) || {}
  const on = vm.status === 'running'
  const isBusy = !!busy[vm.vmid]
  const tasks = data.tasks.filter((t) => t.vmid === vm.vmid && t.status !== 'calificada').length
  const link = proxmoxLink(status?.url, vm)

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.35, delay: Math.min(index, 10) * 0.03, ease }}
      className={`glass flex flex-col p-4 ${on ? '' : 'opacity-[0.88]'}`}
    >
      <div className="mb-3 flex items-start gap-3">
        <button onClick={() => onOpen(vm.vmid)}><VmTypeIcon vm={vm} /></button>
        <button onClick={() => onOpen(vm.vmid)} className="min-w-0 flex-1 text-left">
          <h4 className="truncate text-[14px] font-semibold text-slate-900">{meta.alias || vm.name}</h4>
          <p className="truncate font-mono text-[11px] text-slate-500">{vm.vmid} · {meta.alias ? `${vm.name} · ` : ''}{vm.type === 'lxc' ? 'LXC' : 'VM'} · {vm.node}</p>
        </button>
        <button onClick={() => saveVmMeta(vm.vmid, { favorite: meta.favorite ? 0 : 1 })} aria-label="Favorita" className="pt-0.5">
          <Star size={15} className={meta.favorite ? 'fill-amber-400 text-amber-400' : 'text-slate-300 hover:text-amber-400'} />
        </button>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <VmStatusPill vm={vm} />
        {vm.self && <SelfPill />}
        {meta.subject_id && <SubjectBadge subjectId={meta.subject_id} short />}
        {tasks > 0 && <Pill tone="violet"><ListTodo size={10} /> {tasks}</Pill>}
      </div>
      {meta.purpose && <p className="mb-3 line-clamp-2 text-[12px] text-slate-600">{meta.purpose}</p>}

      <div className="space-y-2 text-[11px]">
        <div>
          <div className="mb-1 flex justify-between text-slate-500"><span className="flex items-center gap-1"><Cpu size={11} /> CPU · {vm.maxcpu} núcleos</span><b className="text-slate-700">{on ? `${Math.round(vm.cpu * 100)}%` : '—'}</b></div>
          <Bar value={on ? vm.cpu : 0} color={vm.cpu > 0.8 ? '#f43f5e' : '#6366f1'} />
        </div>
        <div>
          <div className="mb-1 flex justify-between text-slate-500"><span className="flex items-center gap-1"><MemoryStick size={11} /> RAM</span><b className="text-slate-700">{on ? `${formatBytes(vm.mem)} / ${formatBytes(vm.maxmem)}` : formatBytes(vm.maxmem)}</b></div>
          <Bar value={on && vm.maxmem ? vm.mem / vm.maxmem : 0} color="#8b5cf6" />
        </div>
        <div className="flex justify-between pt-1 text-slate-500">
          <span className="flex items-center gap-1"><Clock size={11} /> {on ? formatUptime(vm.uptime) : 'Apagada'}</span>
          <VmIps vm={vm} compact />
        </div>
      </div>

      <div className="mt-4 flex items-center gap-1.5 border-t border-slate-100 pt-3">
        {vm.self ? (
          <span className="flex items-center gap-1.5 text-[11px] text-slate-500" title="Para apagarlo o reiniciarlo, usa la web de Proxmox">
            <ShieldCheck size={13} className="text-emerald-500" /> Protegido: aquí funciona este panel
          </span>
        ) : vm.template ? (
          <span className="text-[11px] text-slate-400">Las plantillas no se pueden encender</span>
        ) : on ? (
          <>
            <Button size="sm" icon={PowerOff} onClick={() => doPower(vm, 'shutdown')} disabled={isBusy}>Apagar</Button>
            <Button size="sm" variant="ghost" icon={RotateCw} onClick={() => doPower(vm, 'reboot')} disabled={isBusy}>Reiniciar</Button>
          </>
        ) : (
          <Button size="sm" variant="primary" icon={Play} onClick={() => doPower(vm, 'start')} disabled={isBusy}>Encender</Button>
        )}
        <div className="ml-auto">
          <ActionsMenu
            items={[
              { label: 'Detalles y notas', icon: Pencil, onClick: () => onOpen(vm.vmid) },
              !vm.template && { label: 'Snapshots', icon: Camera, onClick: () => onOpen(vm.vmid) },
              on && !vm.template && !vm.self && { label: 'Forzar apagado', icon: Zap, danger: true, onClick: () => doPower(vm, 'stop') },
              link && { label: 'Abrir en Proxmox', icon: ExternalLink, onClick: () => window.open(link, '_blank', 'noopener') },
            ]}
          />
        </div>
      </div>
    </motion.div>
  )
}

function NodeCard({ node, delay }) {
  const [showHistory, setShowHistory] = useState(false)
  const memPct = node.maxmem ? node.mem / node.maxmem : 0
  const diskPct = node.maxdisk ? node.disk / node.maxdisk : 0
  return (
    <GlassCard delay={delay} hover={false} className="p-5">
    <div className="flex flex-wrap items-center gap-5">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#24307a] to-[#141b4a] text-white shadow-md"><Server size={20} /></span>
        <div>
          <p className="text-[15px] font-semibold text-slate-900">{node.node}</p>
          <p className="text-[11px] text-slate-500">{node.status === 'online' ? `En línea · ${formatUptime(node.uptime)}` : 'Desconectado'}</p>
        </div>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-6">
        {[
          ['CPU', node.cpu, `${node.maxcpu} núcleos`, '#6366f1'],
          ['RAM', memPct, `${formatBytes(node.mem)} / ${formatBytes(node.maxmem)}`, '#8b5cf6'],
          ['Disco', diskPct, `${formatBytes(node.disk)} / ${formatBytes(node.maxdisk)}`, '#0ea5e9'],
        ].map(([label, v, sub, color]) => (
          <div key={label} className="flex items-center gap-3">
            <Ring value={v} color={color} size={54} stroke={6}><span className="text-[11px] font-semibold text-slate-800">{Math.round(v * 100)}%</span></Ring>
            <div className="leading-tight">
              <p className="text-[12px] font-semibold text-slate-800">{label}</p>
              <p className="text-[10px] text-slate-500">{sub}</p>
            </div>
          </div>
        ))}
        <Button size="sm" icon={LineChart} onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory}>
          Historial <ChevronDown size={12} className={`transition ${showHistory ? 'rotate-180' : ''}`} />
        </Button>
      </div>
    </div>
      <AnimatePresence initial={false}>
        {showHistory && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25, ease }} className="overflow-hidden">
            <div className="mt-5 border-t border-slate-100 pt-4">
              <HistoryCharts node={node.node} wide />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </GlassCard>
  )
}

const pad2 = (n) => String(n).padStart(2, '0')
const suggestName = () => {
  const d = new Date()
  return `antes_${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}`
}

function SnapshotsPanel({ vm }) {
  const { snapshots, status } = useProxmox()
  const toast = useToast()
  const confirm = useConfirm()
  const [list, setList] = useState(null)
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const [working, setWorking] = useState(null) // snapshot name being restored/deleted, or 'new'
  const [f, setF] = useState({ name: suggestName(), description: '', vmstate: false })
  const on = vm.status === 'running'

  const load = async () => {
    try {
      setList(await snapshots.list(vm))
      setError('')
    } catch (e) {
      setError(e.message)
      setList([])
    }
  }
  useEffect(() => {
    load()
  }, [vm.vmid]) // eslint-disable-line react-hooks/exhaustive-deps

  const create = async (e) => {
    e?.preventDefault()
    if (!/^[A-Za-z][A-Za-z0-9_-]{1,39}$/.test(f.name)) return toast('Nombre: empieza por letra; solo letras, números, - y _', 'error')
    setWorking('new')
    try {
      const r = await snapshots.create(vm, f)
      toast(r?.pending ? `Snapshot “${f.name}” en curso: Proxmox lo terminará en segundo plano` : `Snapshot “${f.name}” creado`)
      setCreating(false)
      setF({ name: suggestName(), description: '', vmstate: false })
      await load()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setWorking(null)
    }
  }

  const rollback = async (s) => {
    const ok = await confirm({
      title: `¿Volver a “${s.name}”?`,
      message: `${vm.name} volverá exactamente al estado del ${new Date(s.snaptime * 1000).toLocaleString('es-ES')}. Se perderá todo lo que hayas cambiado desde entonces (archivos, configuración, programas instalados).${on && !s.vmstate ? ' La máquina se apagará durante la restauración y quedará apagada.' : ''} Si quieres conservar el estado actual, haz antes otro snapshot.`,
      confirmText: 'Restaurar snapshot',
    })
    if (!ok) return
    setWorking(s.name)
    try {
      await snapshots.rollback(vm, s.name)
      toast(`${vm.name} restaurada a “${s.name}”`)
      await load()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setWorking(null)
    }
  }

  const remove = async (s) => {
    const ok = await confirm({ title: `¿Eliminar el snapshot “${s.name}”?`, message: 'La máquina no cambia: solo se borra este punto de restauración y se libera su espacio. No se puede deshacer.' })
    if (!ok) return
    setWorking(s.name)
    try {
      await snapshots.remove(vm, s.name)
      toast(`Snapshot “${s.name}” eliminado`)
      await load()
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setWorking(null)
    }
  }

  return (
    <div className="mb-6">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="text-[12px] font-semibold uppercase tracking-wide text-slate-400">Snapshots {list && `(${list.length})`}</h4>
        {!vm.template && !creating && <Button size="sm" variant="soft" icon={Camera} onClick={() => setCreating(true)}>Nuevo snapshot</Button>}
      </div>
      <p className="mb-3 text-[11px] text-slate-500">Un punto de restauración: hazlo antes de una práctica arriesgada y, si rompes algo, vuelve atrás en segundos.</p>

      <AnimatePresence>
        {creating && (
          <motion.form
            onSubmit={create}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="mb-3 space-y-2 overflow-hidden rounded-2xl bg-indigo-50/60 p-3"
          >
            <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value.replace(/\s/g, '_') })} placeholder="nombre_del_snapshot" className="font-mono !text-[12px]" autoFocus />
            <Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Descripción (p. ej. Antes de configurar las VLANs)" />
            {vm.type === 'qemu' && on && (
              <Toggle size="sm" checked={f.vmstate} onChange={(v) => setF({ ...f, vmstate: v })} label="Guardar también la RAM (vuelve con los programas abiertos; tarda más y ocupa más)" />
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button size="sm" onClick={() => setCreating(false)} disabled={working === 'new'}>Cancelar</Button>
              <Button size="sm" variant="primary" type="submit" icon={working === 'new' ? Loader2 : Camera} disabled={working === 'new'}>{working === 'new' ? 'Creando…' : 'Crear snapshot'}</Button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {list === null ? (
        <p className="text-[12px] text-slate-400">Cargando…</p>
      ) : error ? (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{error}</p>
      ) : list.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-3 py-3 text-[12px] text-slate-500">Esta máquina no tiene snapshots.</p>
      ) : (
        <ul className="space-y-1.5">
          {list.map((s) => (
            <li key={s.name} className="flex items-start gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-indigo-500 shadow-sm"><History size={14} /></span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 font-mono text-[12px] font-semibold text-slate-800">
                  {s.name}
                  {s.vmstate && <Pill tone="violet">con RAM</Pill>}
                </p>
                <p className="text-[11px] text-slate-500">{s.snaptime ? new Date(s.snaptime * 1000).toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}</p>
                {s.description && <p className="mt-0.5 text-[11px] text-slate-600">{s.description}</p>}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                {working === s.name ? (
                  <span className="flex items-center gap-1 text-[11px] text-indigo-500"><Loader2 size={12} className="animate-spin" /> Trabajando…</span>
                ) : (
                  <>
                    {vm.self ? (
                      <span className="text-[10px] text-slate-400" title="Restaurar el contenedor del panel lo reiniciaría a mitad">Restaurar desde Proxmox</span>
                    ) : (
                      <Button size="sm" icon={RotateCcw} onClick={() => rollback(s)} disabled={!!working}>Restaurar</Button>
                    )}
                    <button onClick={() => remove(s)} disabled={!!working} className="text-[11px] text-slate-400 hover:text-rose-600 disabled:opacity-40">Eliminar</button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {status?.mode === 'demo' && <p className="mt-2 text-[11px] text-slate-400">Modo demo: los snapshots son simulados.</p>}
    </div>
  )
}

function VmDrawer({ vmid, onClose }) {
  const { vms, busy, status } = useProxmox()
  const { data, saveVmMeta } = useData()
  const { vmMeta } = useLookups()
  const { navigate } = useNav()
  const toast = useToast()
  const doPower = usePowerAction()
  const vm = vms.find((v) => v.vmid === vmid)
  const meta = vmMeta.get(vmid) || {}
  const [f, setF] = useState({})
  useEffect(() => {
    if (vmid != null) setF({ alias: meta.alias || '', purpose: meta.purpose || '', subject_id: meta.subject_id || null, notes: meta.notes || '', favorite: !!meta.favorite })
  }, [vmid]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!vm) return <Drawer open={false} onClose={onClose} />
  const on = vm.status === 'running'
  const tasks = data.tasks.filter((t) => t.vmid === vm.vmid)
  const notes = data.notes.filter((n) => n.vmid === vm.vmid)
  const link = proxmoxLink(status?.url, vm)
  const save = async () => {
    try {
      await saveVmMeta(vm.vmid, { ...f, favorite: f.favorite ? 1 : 0 })
      toast('Notas de la máquina guardadas')
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  return (
    <Drawer
      open
      onClose={onClose}
      title={meta.alias || vm.name}
      subtitle={`${vm.vmid} · ${vm.type === 'lxc' ? 'Contenedor LXC' : 'Máquina virtual'} · nodo ${vm.node}`}
      footer={
        <>
          {link && <Button variant="ghost" icon={ExternalLink} className="mr-auto" onClick={() => window.open(link, '_blank', 'noopener')}>Proxmox</Button>}
          {vm.self && <span className="flex items-center gap-1.5 self-center text-[12px] text-slate-500"><ShieldCheck size={14} className="text-emerald-500" /> Protegido: apágalo desde Proxmox</span>}
          {!vm.template && !vm.self && (on ? (
            <>
              <Button icon={RotateCw} onClick={() => doPower(vm, 'reboot')} disabled={!!busy[vm.vmid]}>Reiniciar</Button>
              <Button variant="danger" icon={PowerOff} onClick={() => doPower(vm, 'shutdown')} disabled={!!busy[vm.vmid]}>Apagar</Button>
            </>
          ) : (
            <Button variant="primary" icon={Power} onClick={() => doPower(vm, 'start')} disabled={!!busy[vm.vmid]}>Encender</Button>
          ))}
        </>
      }
    >
      <div className="mb-5 flex items-center gap-3">
        <VmTypeIcon vm={vm} size={48} />
        <VmStatusPill vm={vm} />
        {vm.self && <SelfPill />}
      </div>
      {vm.self && (
        <p className="mb-5 rounded-xl bg-emerald-50 px-3 py-2 text-[12px] text-emerald-700">
          En este contenedor funciona Turonet Lab. Para que no te quedes sin panel, aquí no se puede apagar ni reiniciar: hazlo desde la web de Proxmox.
        </p>
      )}
      <div className="mb-6 grid grid-cols-2 gap-2 text-[12px]">
        {[
          [Cpu, 'CPU', on ? `${Math.round(vm.cpu * 100)}% de ${vm.maxcpu} núcleos` : `${vm.maxcpu} núcleos`],
          [MemoryStick, 'RAM', on ? `${formatBytes(vm.mem)} / ${formatBytes(vm.maxmem)}` : formatBytes(vm.maxmem)],
          [HardDrive, 'Disco', formatBytes(vm.maxdisk)],
          [Clock, 'Encendida', on ? formatUptime(vm.uptime) : '—'],
        ].map(([Icon, k, v]) => (
          <div key={k} className="rounded-xl bg-slate-50 px-3 py-2">
            <p className="flex items-center gap-1 text-[10px] text-slate-400"><Icon size={10} /> {k}</p>
            <p className="font-semibold text-slate-800">{v}</p>
          </div>
        ))}
        <div className="col-span-2 rounded-xl bg-slate-50 px-3 py-2">
          <p className="text-[10px] text-slate-400">Dirección IP</p>
          <div className="text-[12px] font-semibold"><VmIps vm={vm} /></div>
        </div>
      </div>

      {!vm.template && (
        <>
          <h4 className="mb-3 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-slate-400"><LineChart size={13} /> Historial</h4>
          <div className="mb-6">
            <HistoryCharts node={vm.node} type={vm.type} vmid={vm.vmid} />
          </div>
        </>
      )}

      <SnapshotsPanel vm={vm} />

      <h4 className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-slate-400">Tus notas sobre esta máquina</h4>
      <div className="mb-6 space-y-3">
        <Field label="Nombre para mostrar" hint={`En Proxmox se llama “${vm.name}”`}>
          <Input value={f.alias || ''} onChange={(e) => setF({ ...f, alias: e.target.value })} placeholder={vm.name} />
        </Field>
        <Field label="¿Para qué la usas?">
          <Input value={f.purpose || ''} onChange={(e) => setF({ ...f, purpose: e.target.value })} placeholder="Ej. Servidor DNS para la práctica de PAR" />
        </Field>
        <Field label="Asignatura">
          <SubjectSelect value={f.subject_id} onChange={(v) => setF({ ...f, subject_id: v })} emptyLabel="Ninguna" />
        </Field>
        <Field label="Notas" hint="Usuarios, puertos, servicios instalados…">
          <Textarea value={f.notes || ''} onChange={(e) => setF({ ...f, notes: e.target.value })} className="font-mono !text-[12px]" placeholder={'usuario: admin\nservicios: bind9, ssh'} />
        </Field>
        <div className="flex items-center justify-between">
          <Toggle checked={!!f.favorite} onChange={(v) => setF({ ...f, favorite: v })} label="Favorita (aparece en el Dashboard)" />
          <Button variant="primary" size="sm" onClick={save}>Guardar</Button>
        </div>
      </div>

      <h4 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-slate-400">Tareas vinculadas ({tasks.length})</h4>
      {tasks.length === 0 && <p className="mb-4 text-[12px] text-slate-500">Puedes vincular una práctica a esta máquina desde Tareas.</p>}
      <ul className="mb-5 space-y-1">
        {tasks.map((t) => (
          <li key={t.id}>
            <button onClick={() => navigate('tareas', { openId: t.id })} className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left hover:bg-indigo-50">
              <span className="min-w-0 flex-1"><span className="block truncate text-[12px] font-medium text-slate-800">{t.title}</span><span className="text-[11px] text-slate-400">{dueLabel(t.due_date)}</span></span>
              <TaskStatusPill status={t.status} />
            </button>
          </li>
        ))}
      </ul>
      <h4 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-slate-400">Apuntes vinculados ({notes.length})</h4>
      <ul className="space-y-1">
        {notes.map((n) => (
          <li key={n.id}>
            <button onClick={() => navigate('apuntes', { openId: n.id })} className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-[12px] font-medium text-slate-800 hover:bg-indigo-50">
              <NotebookPen size={13} className="text-slate-400" /> {n.title}
            </button>
          </li>
        ))}
      </ul>
    </Drawer>
  )
}

export default function Machines({ params = {} }) {
  const { vms, nodes, error, loaded, status } = useProxmox()
  const { vmMeta } = useLookups()
  const [filter, setFilter] = useState('all')
  const [subject, setSubject] = useState(null)
  const [query, setQuery] = useState('')
  const [templates, setTemplates] = useState(false)
  const [openId, setOpenId] = useState(params.openId ?? null)

  const counts = {
    all: vms.filter((v) => !v.template).length,
    running: vms.filter((v) => v.status === 'running').length,
    stopped: vms.filter((v) => v.status !== 'running' && !v.template).length,
    qemu: vms.filter((v) => v.type === 'qemu' && !v.template).length,
    lxc: vms.filter((v) => v.type === 'lxc' && !v.template).length,
  }

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return vms
      .filter((v) => {
        const m = vmMeta.get(v.vmid)
        if (v.template && !templates) return false
        if (filter === 'running' && v.status !== 'running') return false
        if (filter === 'stopped' && v.status === 'running') return false
        if ((filter === 'qemu' || filter === 'lxc') && v.type !== filter) return false
        if (subject && m?.subject_id !== subject) return false
        if (q && !`${v.vmid} ${v.name} ${m?.alias || ''} ${m?.purpose || ''}`.toLowerCase().includes(q)) return false
        return true
      })
      .sort((a, b) => (vmMeta.get(b.vmid)?.favorite || 0) - (vmMeta.get(a.vmid)?.favorite || 0) || a.vmid - b.vmid)
  }, [vms, vmMeta, filter, subject, query, templates])

  const chips = [
    ['all', 'Todas'], ['running', 'Encendidas'], ['stopped', 'Apagadas'], ['qemu', 'VMs'], ['lxc', 'Contenedores'],
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle accent="homelab" subtitle={status?.mode === 'demo' ? 'Modo demo: estas máquinas son de ejemplo. Conecta tu Proxmox en Ajustes.' : `${counts.running} encendidas de ${counts.all} · se actualiza cada 5 segundos`}>Tu</PageTitle>
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput value={query} onChange={setQuery} placeholder="Nombre, VMID o uso" className="w-56" />
          <SubjectSelect value={subject} onChange={setSubject} emptyLabel="Todas las asignaturas" className="w-52" />
        </div>
      </div>

      {error && <div className="rounded-2xl bg-rose-50 px-4 py-3 text-[12px] text-rose-700 ring-1 ring-rose-100">No se pudo leer Proxmox: {error}</div>}

      {nodes.map((n, i) => <NodeCard key={n.node} node={n} delay={i * 0.05} />)}

      <div className="flex flex-wrap items-center gap-2">
        {chips.map(([id, label]) => {
          const active = filter === id
          return (
            <button key={id} onClick={() => setFilter(id)} className={`relative shrink-0 rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors ${active ? 'text-white' : 'bg-white/70 text-slate-600 ring-1 ring-white hover:text-slate-900'}`}>
              {active && <motion.span layoutId="vm-chip" className="absolute inset-0 rounded-full bg-slate-900" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
              <span className="relative">{label} <span className="text-slate-400">{counts[id]}</span></span>
            </button>
          )
        })}
        <div className="ml-auto"><Toggle size="sm" checked={templates} onChange={setTemplates} label="Mostrar plantillas" /></div>
      </div>

      {!loaded ? (
        <div className="glass p-10 text-center text-[13px] text-slate-500">Conectando con Proxmox…</div>
      ) : list.length === 0 ? (
        <EmptyState icon={Server} title="No hay máquinas que mostrar" text={vms.length ? 'Prueba con otro filtro.' : 'Proxmox no ha devuelto ninguna VM ni contenedor.'} />
      ) : (
        <motion.div layout className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          <AnimatePresence mode="popLayout">
            {list.map((vm, i) => <VmCard key={vm.vmid} vm={vm} index={i} onOpen={setOpenId} />)}
          </AnimatePresence>
        </motion.div>
      )}

      <VmDrawer vmid={openId} onClose={() => setOpenId(null)} />
    </div>
  )
}
