import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Activity, BellOff, CircleAlert, CircleCheck, Globe, HeartPulse, History, Loader2, Lock, Network, Pause, Pencil, Play, Plus, RefreshCw, Server, Trash2 } from 'lucide-react'
import { GlassCard, PageTitle, Pill } from '../../components/ui.jsx'
import { ActionsMenu, Button, EmptyState, Field, Input, Modal, Select, Toggle, useConfirm, useToast } from '../../components/kit.jsx'
import { api } from '../../data.jsx'
import { useNav } from '../../nav.jsx'

const TYPES = {
  http: { label: 'Web (HTTP/S)', short: 'Web', icon: Globe },
  tcp: { label: 'Puerto TCP', short: 'Puerto', icon: Network },
  ping: { label: 'Ping', short: 'Ping', icon: Activity },
  dns: { label: 'DNS', short: 'DNS', icon: Server },
}

// Ready-made checks for typical homelab services; {host} is replaced by the IP you type
const TEMPLATES = [
  { id: 'proxmox', label: 'Proxmox (web)', name: 'Proxmox', type: 'http', url: 'https://{host}:8006' },
  { id: 'web', label: 'Web HTTP', name: 'Web', type: 'http', url: 'http://{host}' },
  { id: 'webs', label: 'Web HTTPS', name: 'Web HTTPS', type: 'http', url: 'https://{host}' },
  { id: 'ssh', label: 'SSH (22)', name: 'SSH', type: 'tcp', port: 22 },
  { id: 'rdp', label: 'Escritorio remoto (3389)', name: 'RDP', type: 'tcp', port: 3389 },
  { id: 'mysql', label: 'MySQL / MariaDB (3306)', name: 'MariaDB', type: 'tcp', port: 3306 },
  { id: 'pg', label: 'PostgreSQL (5432)', name: 'PostgreSQL', type: 'tcp', port: 5432 },
  { id: 'smb', label: 'Carpetas compartidas SMB (445)', name: 'SMB', type: 'tcp', port: 445 },
  { id: 'ftp', label: 'FTP (21)', name: 'FTP', type: 'tcp', port: 21 },
  { id: 'dns', label: 'Servidor DNS', name: 'DNS', type: 'dns' },
  { id: 'ping', label: 'Equipo (ping)', name: 'Equipo', type: 'ping' },
]

const EMPTY = { name: '', type: 'http', target: '', port: '', query: '', record_type: 'A', expected: '', status_codes: '200-399', ignore_tls: true, interval_sec: 60, timeout_ms: 5000, retries: 2, notify: true, enabled: true }

function hostOf(target) {
  const t = String(target || '').trim()
  if (!t) return ''
  try {
    return new URL(/^https?:\/\//i.test(t) ? t : `http://${t}`).hostname
  } catch {
    return t
  }
}

function ago(iso) {
  if (!iso) return 'nunca'
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return `hace ${Math.round(s)} s`
  if (s < 3600) return `hace ${Math.round(s / 60)} min`
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`
  return `hace ${Math.round(s / 86400)} días`
}

function duration(fromIso, toIso) {
  const s = Math.max(0, Math.round(((toIso ? new Date(toIso) : new Date()) - new Date(fromIso)) / 1000))
  if (s < 60) return `${s} s`
  if (s < 3600) return `${Math.round(s / 60)} min`
  if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`
  return `${Math.floor(s / 86400)} d ${Math.round((s % 86400) / 3600)} h`
}

const describe = (m) => (m.type === 'http' ? m.target : m.type === 'tcp' ? `${m.target}:${m.port}` : m.type === 'dns' ? `${m.query} (${m.record_type}) en ${m.target}` : m.target)

const STATUS = {
  up: { label: 'Funciona', dot: 'bg-emerald-500', ring: '', text: 'text-emerald-600' },
  down: { label: 'Caído', dot: 'bg-rose-500', ring: 'ring-2 ring-rose-400/60', text: 'text-rose-600' },
  pending: { label: 'Comprobando', dot: 'bg-amber-400', ring: '', text: 'text-amber-600' },
  paused: { label: 'En pausa', dot: 'bg-slate-300', ring: '', text: 'text-slate-500' },
}

/** 24 h in 48 bars of 30 min: green = all OK, amber = some failures, red = mostly down. */
function UptimeBars({ bars }) {
  return (
    <div className="flex h-7 items-end gap-[2px]" aria-label="Últimas 24 horas">
      {bars.map((b, i) => {
        const ratio = b ? b.up / b.n : null
        const color = ratio === null ? 'bg-slate-200/70' : ratio === 1 ? 'bg-emerald-400' : ratio >= 0.5 ? 'bg-amber-400' : 'bg-rose-500'
        const hoursAgo = (48 - i) / 2
        return (
          <span
            key={i}
            className={`h-full min-w-0 flex-1 rounded-[2px] ${color}`}
            title={b ? `Hace ${hoursAgo} h: ${b.up}/${b.n} comprobaciones bien` : `Hace ${hoursAgo} h: sin datos`}
          />
        )
      })}
    </div>
  )
}

function Sparkline({ points }) {
  const vals = points.filter((p) => p.ok && p.latency != null).map((p) => p.latency)
  if (vals.length < 2) return null
  const max = Math.max(...vals, 1)
  const w = 100
  const h = 24
  const d = vals.map((v, i) => `${(i / (vals.length - 1)) * w},${h - (v / max) * (h - 2) - 1}`).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-6 w-24 text-indigo-400">
      <polyline points={d} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  )
}

function MonitorForm({ open, initial, onClose, onSaved }) {
  const toast = useToast()
  const [f, setF] = useState(EMPTY)
  const [testing, setTesting] = useState(false)
  const [test, setTest] = useState(null)
  const [saving, setSaving] = useState(false)
  const editing = !!initial?.id

  useEffect(() => {
    if (!open) return
    setTest(null)
    setF(initial ? { ...EMPTY, ...initial, port: initial.port ?? '', expected: initial.expected ?? '', query: initial.query ?? '' } : EMPTY)
  }, [open, initial])

  const set = (patch) => {
    setF((x) => ({ ...x, ...patch }))
    setTest(null)
  }
  const applyTemplate = (id) => {
    const t = TEMPLATES.find((x) => x.id === id)
    if (!t) return
    const host = hostOf(f.target) || '192.168.19.'
    set({
      type: t.type,
      name: f.name && !TEMPLATES.some((x) => x.name === f.name) ? f.name : t.name,
      target: t.type === 'http' ? t.url.replace('{host}', host) : t.type === 'dns' ? host : host,
      port: t.port ?? '',
      query: t.type === 'dns' ? f.query : '',
    })
  }
  const body = () => ({ ...f, port: f.port === '' ? undefined : Number(f.port) })

  const runTest = async () => {
    setTesting(true)
    try {
      setTest(await api('POST', '/monitors/test', body()))
    } catch (e) {
      setTest({ ok: false, error: e.message })
    } finally {
      setTesting(false)
    }
  }
  const save = async () => {
    setSaving(true)
    try {
      const r = editing ? await api('PUT', `/monitors/${initial.id}`, body()) : await api('POST', '/monitors', body())
      onSaved(r)
      toast(editing ? 'Monitor guardado' : 'Monitor creado: se comprueba ahora mismo')
      onClose()
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Editar monitor' : 'Nuevo monitor'}
      subtitle="Qué comprobar y cada cuánto"
      width="max-w-xl"
      footer={
        <>
          <Button icon={testing ? Loader2 : Play} onClick={runTest} disabled={testing} className={`mr-auto ${testing ? '[&_svg]:animate-spin' : ''}`}>Probar</Button>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={save} disabled={saving}>Guardar</Button>
        </>
      }
    >
      <div className="space-y-4">
        {!editing && (
          <Field label="Plantilla" hint="Rellena el tipo y el puerto; luego cambia la IP">
            <Select value="" onChange={(e) => applyTemplate(e.target.value)}>
              <option value="">Elige un servicio típico…</option>
              {TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </Select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100/80 p-1 sm:grid-cols-4">
          {Object.entries(TYPES).map(([id, t]) => (
            <button key={id} type="button" onClick={() => set({ type: id })} className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-[12px] font-semibold transition ${f.type === id ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>
              <t.icon size={13} /> {t.short}
            </button>
          ))}
        </div>
        <Field label="Nombre *">
          <Input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ej. Web de la práctica de Apache" />
        </Field>

        {f.type === 'http' && (
          <>
            <Field label="URL *" hint="Con http:// o https:// y el puerto si no es el normal">
              <Input value={f.target} onChange={(e) => set({ target: e.target.value })} placeholder="https://192.168.19.110:8006" className="font-mono" />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Códigos que cuentan como bien" hint="200-399 = la página carga o redirige">
                <Input value={f.status_codes} onChange={(e) => set({ status_codes: e.target.value })} className="font-mono" />
              </Field>
              <Field label="Texto que debe aparecer" hint="Opcional: comprueba que la página es la correcta">
                <Input value={f.expected} onChange={(e) => set({ expected: e.target.value })} placeholder="Ej. Bienvenido" />
              </Field>
            </div>
            <Toggle size="sm" checked={f.ignore_tls} onChange={(v) => set({ ignore_tls: v })} label="Aceptar certificados autofirmados (Proxmox, servicios de tu red…)" />
          </>
        )}
        {(f.type === 'tcp' || f.type === 'ping') && (
          <div className="grid grid-cols-3 gap-3">
            <Field label="Equipo (IP o nombre) *" className={f.type === 'tcp' ? 'col-span-2' : 'col-span-3'}>
              <Input value={f.target} onChange={(e) => set({ target: e.target.value })} placeholder="192.168.19.110" className="font-mono" />
            </Field>
            {f.type === 'tcp' && (
              <Field label="Puerto *">
                <Input type="number" min={1} max={65535} value={f.port} onChange={(e) => set({ port: e.target.value })} placeholder="22" className="font-mono" />
              </Field>
            )}
          </div>
        )}
        {f.type === 'dns' && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Servidor DNS (IP) *">
                <Input value={f.target} onChange={(e) => set({ target: e.target.value })} placeholder="192.168.19.53" className="font-mono" />
              </Field>
              <Field label="Nombre a consultar *">
                <Input value={f.query} onChange={(e) => set({ query: e.target.value })} placeholder="www.miempresa.local" className="font-mono" />
              </Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Registro">
                <Select value={f.record_type} onChange={(e) => set({ record_type: e.target.value })}>
                  {['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'PTR'].map((t) => <option key={t}>{t}</option>)}
                </Select>
              </Field>
              <Field label="Respuesta esperada" hint="Opcional, p. ej. la IP" className="col-span-2">
                <Input value={f.expected} onChange={(e) => set({ expected: e.target.value })} placeholder="192.168.19.80" className="font-mono" />
              </Field>
            </div>
          </>
        )}

        <div className="grid grid-cols-3 gap-3">
          <Field label="Cada" hint="segundos">
            <Input type="number" min={20} max={3600} value={f.interval_sec} onChange={(e) => set({ interval_sec: e.target.value })} className="font-mono" />
          </Field>
          <Field label="Esperar" hint="milisegundos">
            <Input type="number" min={500} max={30000} step={500} value={f.timeout_ms} onChange={(e) => set({ timeout_ms: e.target.value })} className="font-mono" />
          </Field>
          <Field label="Caído tras" hint="fallos seguidos">
            <Input type="number" min={1} max={10} value={f.retries} onChange={(e) => set({ retries: e.target.value })} className="font-mono" />
          </Field>
        </div>
        <Toggle size="sm" checked={f.notify} onChange={(v) => set({ notify: v })} label="Avisarme por Telegram cuando se caiga o se recupere" />

        {test && (
          <div className={`flex items-start gap-2 rounded-xl px-3 py-2.5 text-[12px] ${test.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
            {test.ok ? <CircleCheck size={15} className="mt-0.5 shrink-0" /> : <CircleAlert size={15} className="mt-0.5 shrink-0" />}
            <span>
              {test.ok ? <>Funciona{test.latency != null && <> · responde en <b>{test.latency} ms</b></>}</> : test.error}
              {test.certExpires && <span className="block text-[11px] opacity-80">Certificado HTTPS válido hasta el {new Date(test.certExpires).toLocaleDateString('es-ES')}</span>}
            </span>
          </div>
        )}
      </div>
    </Modal>
  )
}

function MonitorCard({ m, index, onChange, onEdit }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [checking, setChecking] = useState(false)
  const st = STATUS[m.status] || STATUS.pending
  const T = TYPES[m.type]
  const certDays = m.cert_expires ? Math.floor((new Date(m.cert_expires) - Date.now()) / 86400000) : null

  const checkNow = async () => {
    setChecking(true)
    try {
      const r = await api('POST', `/monitors/${m.id}/check`)
      onChange(r)
      if (r.result) toast(r.result.ok ? `${m.name}: funciona (${r.result.latency} ms)` : `${m.name}: ${r.result.error}`, r.result.ok ? 'success' : 'error')
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setChecking(false)
    }
  }
  const toggle = async () => onChange(await api('PUT', `/monitors/${m.id}`, { enabled: !m.enabled }))
  const del = async () => {
    if (await confirm({ title: `¿Eliminar ${m.name}?`, message: 'Se borra también su historial de comprobaciones y caídas.' })) {
      onChange(await api('DELETE', `/monitors/${m.id}`))
      toast('Monitor eliminado')
    }
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 12) * 0.03 }} className={`glass flex flex-col gap-3 p-4 ${st.ring} ${m.enabled ? '' : 'opacity-60'}`}>
      <div className="flex items-start gap-3">
        <span className="relative mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500">
          <T.icon size={18} />
          <span className={`absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full ring-2 ring-white ${st.dot} ${m.status === 'down' ? 'animate-pulse' : ''}`} />
        </span>
        <button className="min-w-0 flex-1 text-left" onClick={() => onEdit(m)}>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-[14px] font-semibold text-slate-900">{m.name}</span>
            <span className={`text-[11px] font-semibold ${st.text}`}>{st.label}</span>
            {!m.notify && <BellOff size={12} className="text-slate-400" aria-label="Sin avisos" />}
          </span>
          <span className="block truncate font-mono text-[11px] text-slate-500">{describe(m)}</span>
        </button>
        <div className="flex shrink-0 items-center">
          <button onClick={checkNow} disabled={checking} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-indigo-50 hover:text-indigo-600" aria-label="Comprobar ahora" title="Comprobar ahora">
            <RefreshCw size={14} className={checking || m.checking ? 'animate-spin' : ''} />
          </button>
          <ActionsMenu
            items={[
              { label: 'Editar', icon: Pencil, onClick: () => onEdit(m) },
              { label: m.enabled ? 'Pausar' : 'Reanudar', icon: m.enabled ? Pause : Play, onClick: toggle },
              { label: 'Eliminar', icon: Trash2, danger: true, onClick: del },
            ]}
          />
        </div>
      </div>

      {m.status === 'down' && m.last_error && (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
          {m.last_error}
          {m.last_change && <span className="opacity-75"> · caído desde hace {duration(m.last_change)}</span>}
        </p>
      )}

      <UptimeBars bars={m.bars} />

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[11px] text-slate-500">
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <span title="Disponibilidad en las últimas 24 horas"><b className="text-slate-800">{m.uptime.d1 ?? '—'}{m.uptime.d1 != null && '%'}</b> 24 h</span>
          <span><b className="text-slate-800">{m.uptime.d7 ?? '—'}{m.uptime.d7 != null && '%'}</b> 7 días</span>
          <span><b className="text-slate-800">{m.uptime.d30 ?? '—'}{m.uptime.d30 != null && '%'}</b> 30 días</span>
          {m.avgLatency != null && <span title="Tiempo de respuesta medio (24 h)"><b className="text-slate-800">{m.avgLatency} ms</b> de media</span>}
        </div>
        <Sparkline points={m.recent} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
        <span>Comprobado {ago(m.last_check)} · cada {m.interval_sec < 60 ? `${m.interval_sec} s` : `${Math.round(m.interval_sec / 60)} min`}</span>
        {certDays !== null && (
          <Pill tone={certDays < 14 ? 'amber' : 'slate'}>
            <Lock size={10} /> {certDays < 0 ? 'Certificado caducado' : `Certificado: ${certDays} días`}
          </Pill>
        )}
      </div>
    </motion.div>
  )
}

export default function Monitor() {
  const toast = useToast()
  const { params } = useNav()
  const [st, setSt] = useState(null)
  const [form, setForm] = useState(null) // null | {} (new) | monitor

  const load = () => api('GET', '/monitors').then(setSt).catch((e) => toast(e.message, 'error'))
  useEffect(() => {
    load()
    const id = setInterval(load, 15000)
    return () => clearInterval(id)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // Opened from another page (e.g. Inventario de red) with a host to watch
  useEffect(() => {
    if (params?.host) setForm({ ...EMPTY, type: 'ping', name: params.name || '', target: params.host })
  }, [params])

  const monitors = useMemo(() => {
    const order = { down: 0, pending: 1, up: 2, paused: 3 }
    return [...(st?.monitors || [])].sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name))
  }, [st])

  if (!st) return <div className="flex items-center gap-2 p-6 text-[13px] text-slate-500"><Loader2 size={16} className="animate-spin" /> Cargando…</div>

  const up = monitors.filter((m) => m.enabled && m.status === 'up').length
  const down = monitors.filter((m) => m.enabled && m.status === 'down').length
  const active = monitors.filter((m) => m.enabled && m.uptime.d1 != null)
  const global = active.length ? Math.round((active.reduce((a, m) => a + m.uptime.d1, 0) / active.length) * 100) / 100 : null

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle accent="de servicios" subtitle="Comprueba cada poco que tus servicios responden y te avisa por Telegram si alguno se cae.">Monitor</PageTitle>
        <Button variant="primary" icon={Plus} onClick={() => setForm({})}>Añadir servicio</Button>
      </div>

      {monitors.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Funcionan', up, 'text-emerald-600'],
            ['Caídos', down, down ? 'text-rose-600' : 'text-slate-900'],
            ['Monitores', monitors.length, 'text-slate-900'],
            ['Disponibilidad 24 h', global == null ? '—' : `${global}%`, 'text-slate-900'],
          ].map(([label, value, cls]) => (
            <GlassCard key={label} hover={false} className="p-4">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">{label}</p>
              <p className={`mt-1 text-[22px] font-semibold ${cls}`}>{value}</p>
            </GlassCard>
          ))}
        </div>
      )}

      {monitors.length === 0 ? (
        <EmptyState
          icon={HeartPulse}
          title="Aún no vigilas ningún servicio"
          text="Añade la web de Proxmox, el SSH de tus VMs, tu DNS o la web de una práctica. El panel los comprobará cada minuto."
          action={<Button variant="primary" icon={Plus} onClick={() => setForm({})}>Añadir servicio</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_340px]">
          <div className="grid min-w-0 grid-cols-1 content-start gap-3 lg:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
            {monitors.map((m, i) => <MonitorCard key={m.id} m={m} index={i} onChange={setSt} onEdit={setForm} />)}
          </div>
          <GlassCard hover={false} className="h-fit p-5">
            <h3 className="mb-3 flex items-center gap-2 text-[14px] font-semibold text-slate-900"><History size={15} className="text-indigo-500" /> Caídas recientes</h3>
            {st.incidents.length === 0 ? (
              <p className="text-[12px] text-slate-500">Ninguna caída registrada. 🎉</p>
            ) : (
              <ul className="space-y-2.5">
                {st.incidents.slice(0, 15).map((i) => (
                  <li key={i.id} className="flex gap-2.5 text-[12px]">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i.ended_at ? 'bg-slate-300' : 'animate-pulse bg-rose-500'}`} />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-800">
                        {i.name} <span className="font-normal text-slate-500">· {i.ended_at ? `${duration(i.started_at, i.ended_at)} caído` : `caído desde hace ${duration(i.started_at)}`}</span>
                      </p>
                      <p className="text-[11px] text-slate-400">{new Date(i.started_at).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
                      {i.error && <p className="truncate text-[11px] text-slate-500" title={i.error}>{i.error}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </GlassCard>
        </div>
      )}

      <MonitorForm open={!!form} initial={form?.id ? form : form && Object.keys(form).length ? form : null} onClose={() => setForm(null)} onSaved={setSt} />
    </div>
  )
}
