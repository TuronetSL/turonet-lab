import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Activity, Info, Loader2, Monitor, Pencil, Plus, Power, Trash2, Zap } from 'lucide-react'
import { GlassCard, PageTitle, Pill } from '../../components/ui.jsx'
import { Button, EmptyState, Field, IconButton, Input, Modal, useConfirm, useToast } from '../../components/kit.jsx'
import { api, useData } from '../../data.jsx'

const MAC_RE = /^([0-9a-f]{2}[:-]?){5}[0-9a-f]{2}$/i
const formatMac = (m) => (m.replace(/[^0-9a-f]/gi, '').toUpperCase().match(/.{1,2}/g) || []).join(':')

function DeviceForm({ open, onClose, device }) {
  const { create, update } = useData()
  const toast = useToast()
  const [f, setF] = useState({ name: '', mac: '', broadcast: '', host: '' })
  const [errors, setErrors] = useState({})
  useEffect(() => {
    if (open) {
      setF(device ? { name: device.name, mac: device.mac, broadcast: device.broadcast || '', host: device.host || '' } : { name: '', mac: '', broadcast: '255.255.255.255', host: '' })
      setErrors({})
    }
  }, [open, device])
  const save = async () => {
    const e = {}
    if (!f.name.trim()) e.name = 'Ponle un nombre'
    if (!MAC_RE.test(f.mac.trim())) e.mac = 'MAC no válida (p. ej. AA:BB:CC:DD:EE:FF)'
    if (f.broadcast && !/^(\d{1,3}\.){3}\d{1,3}$/.test(f.broadcast.trim())) e.broadcast = 'Tiene que ser una IP'
    setErrors(e)
    if (Object.keys(e).length) return
    const body = { name: f.name.trim(), mac: formatMac(f.mac), broadcast: f.broadcast.trim() || '255.255.255.255', host: f.host.trim() }
    try {
      if (device) await update('wol_devices', device.id, body)
      else await create('wol_devices', body)
      toast(device ? 'Equipo actualizado' : 'Equipo guardado')
      onClose()
    } catch (err) {
      toast(err.message, 'error')
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={device ? 'Editar equipo' : 'Nuevo equipo'} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save}>Guardar</Button></>}>
      <div className="space-y-3">
        <Field label="Nombre *" error={errors.name}><Input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ej. PC de sobremesa" invalid={errors.name} /></Field>
        <Field label="Dirección MAC *" error={errors.mac} hint="En Windows: ipconfig /all · en Linux: ip link · o en la lista de equipos del router">
          <Input value={f.mac} onChange={(e) => setF({ ...f, mac: e.target.value })} placeholder="AA:BB:CC:DD:EE:FF" className="font-mono" invalid={errors.mac} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Broadcast de la red" error={errors.broadcast} hint="La de tu red: p. ej. 192.168.1.255">
            <Input value={f.broadcast} onChange={(e) => setF({ ...f, broadcast: e.target.value })} className="font-mono" invalid={errors.broadcast} />
          </Field>
          <Field label="IP del equipo" hint="Opcional: para comprobar si ya se ha encendido">
            <Input value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} placeholder="192.168.1.20" className="font-mono" />
          </Field>
        </div>
      </div>
    </Modal>
  )
}

function DeviceCard({ d, index, onEdit }) {
  const { remove } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const [state, setState] = useState(null) // 'waking' | 'checking' | 'up' | 'down'

  const wake = async () => {
    setState('waking')
    try {
      await api('POST', '/tools/wol', { mac: d.mac, broadcast: d.broadcast })
      toast(`Paquete enviado a ${d.name}`)
      if (d.host) {
        // Give it time to boot, then check a few times
        setState('checking')
        for (let i = 0; i < 6; i++) {
          await new Promise((r) => setTimeout(r, 10000))
          const r = await api('POST', '/tools/ping', { host: d.host, count: 1 }).catch(() => null)
          if (r?.received) {
            setState('up')
            toast(`✅ ${d.name} ya responde`)
            return
          }
        }
        setState('down')
      } else setState(null)
    } catch (e) {
      toast(e.message, 'error')
      setState(null)
    }
  }
  const check = async () => {
    setState('checking')
    const r = await api('POST', '/tools/ping', { host: d.host, count: 2 }).catch((e) => (toast(e.message, 'error'), null))
    setState(r?.received ? 'up' : 'down')
  }
  const del = async () => {
    if (await confirm({ title: `¿Eliminar ${d.name}?`, message: 'Solo se borra de esta lista; el equipo no se toca.' })) {
      await remove('wol_devices', d.id)
      toast('Equipo eliminado')
    }
  }

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }} className="glass flex flex-col p-4">
      <div className="mb-3 flex items-start gap-3">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white shadow-md ${state === 'up' ? 'bg-gradient-to-br from-emerald-400 to-teal-500' : 'bg-gradient-to-br from-slate-400 to-slate-500'}`}><Monitor size={20} /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-slate-900">{d.name}</p>
          <p className="font-mono text-[11px] text-slate-500">{d.mac}</p>
          <p className="font-mono text-[11px] text-slate-400">{d.host ? `${d.host} · ` : ''}bcast {d.broadcast}</p>
        </div>
        <div className="flex">
          <IconButton icon={Pencil} label="Editar" tone="primary" onClick={() => onEdit(d)} />
          <IconButton icon={Trash2} label="Eliminar" tone="danger" onClick={del} />
        </div>
      </div>
      <div className="mb-3 min-h-6">
        {state === 'waking' && <Pill tone="blue"><Loader2 size={11} className="animate-spin" /> Enviando…</Pill>}
        {state === 'checking' && <Pill tone="blue"><Loader2 size={11} className="animate-spin" /> Comprobando si arranca…</Pill>}
        {state === 'up' && <Pill tone="green">● Encendido (responde al ping)</Pill>}
        {state === 'down' && <Pill tone="amber">No responde todavía</Pill>}
      </div>
      <div className="mt-auto flex gap-2">
        <Button variant="primary" icon={Power} onClick={wake} disabled={state === 'waking' || state === 'checking'} className="flex-1">Encender</Button>
        {d.host && <Button icon={Activity} onClick={check} disabled={state === 'waking' || state === 'checking'}>Comprobar</Button>}
      </div>
    </motion.div>
  )
}

export default function WakeOnLan() {
  const { data } = useData()
  const toast = useToast()
  const [editing, setEditing] = useState(null)
  const [quick, setQuick] = useState({ mac: '', broadcast: '255.255.255.255' })
  const [sending, setSending] = useState(false)
  const devices = data.wol_devices || []

  const sendQuick = async (e) => {
    e.preventDefault()
    if (!MAC_RE.test(quick.mac.trim())) return toast('MAC no válida', 'error')
    setSending(true)
    try {
      const r = await api('POST', '/tools/wol', quick)
      toast(`Paquete mágico enviado a ${r.mac}`)
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle accent="LAN" subtitle="Enciende equipos de tu red enviándoles el “paquete mágico” desde el servidor">Wake-on-</PageTitle>
        <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Añadir equipo</Button>
      </div>

      {devices.length === 0 ? (
        <EmptyState icon={Zap} title="Aún no tienes equipos" text="Guarda tus PCs con su MAC para encenderlos con un botón, desde casa o desde el móvil con tu VPN." action={<Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Añadir equipo</Button>} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {devices.map((d, i) => <DeviceCard key={d.id} d={d} index={i} onEdit={setEditing} />)}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <GlassCard hover={false} className="p-5">
          <h3 className="mb-3 text-[14px] font-semibold text-slate-900">Envío rápido</h3>
          <form onSubmit={sendQuick} className="space-y-3">
            <Input value={quick.mac} onChange={(e) => setQuick({ ...quick, mac: e.target.value })} placeholder="MAC: AA:BB:CC:DD:EE:FF" className="font-mono" />
            <div className="flex gap-2">
              <Input value={quick.broadcast} onChange={(e) => setQuick({ ...quick, broadcast: e.target.value })} placeholder="Broadcast" className="flex-1 font-mono" />
              <Button type="submit" variant="primary" icon={sending ? Loader2 : Zap} disabled={sending}>Enviar</Button>
            </div>
          </form>
        </GlassCard>
        <GlassCard hover={false} className="p-5 text-[12px] text-slate-600">
          <h3 className="mb-2 flex items-center gap-2 text-[14px] font-semibold text-slate-900"><Info size={15} className="text-indigo-500" /> Para que funcione</h3>
          <ul className="list-disc space-y-1 pl-5">
            <li>Activa <b>Wake on LAN</b> en la BIOS/UEFI del equipo y en las opciones de su tarjeta de red.</li>
            <li>El equipo tiene que estar <b>enchufado por cable</b> (por Wi-Fi casi nunca funciona) y apagado normalmente, no desenchufado.</li>
            <li>Tiene que estar en la <b>misma red</b> que el servidor del panel: el paquete es un broadcast y los routers no lo dejan pasar a otras redes.</li>
            <li>En Windows, desactiva el <b>inicio rápido</b> si no despierta.</li>
          </ul>
        </GlassCard>
      </div>

      <DeviceForm open={!!editing} device={editing !== 'new' ? editing : null} onClose={() => setEditing(null)} />
    </div>
  )
}
