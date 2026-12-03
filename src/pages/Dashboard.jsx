import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { CalendarClock, ChevronRight, Clock, Flame, HeartPulse, ListTodo, NotebookPen, Play, Plus, Radio, Server, Timer } from 'lucide-react'
import { CountUp, GlassCard, PageTitle, Pill, StatusDot, ease, formatNumber } from '../components/ui.jsx'
import { Button, IconButton } from '../components/kit.jsx'
import { LiveLine, MiniBars, Sparkline } from '../components/charts.jsx'
import { Bar, DoneCheck, isDone, SubjectBadge, SubjectIcon } from '../components/common.jsx'
import { SelfPill, usePowerAction, VmTypeIcon } from './Machines.jsx'
import { api, daysUntil, dueLabel, formatBytes, formatDate, formatMinutes, formatUptime, isOpen, typeOf, useData, useLookups, useProxmox } from '../data.jsx'
import { useTimer } from '../timer.jsx'
import { useNav } from '../nav.jsx'
import { getColor } from '../icons.js'
import { classStatus, dayOf, span, toMin } from '../school.js'

const DAY = 86400000

/** Minutes studied per day for the last `n` days (oldest first). */
export function minutesPerDay(sessions, n) {
  const out = Array(n).fill(0)
  const today = new Date().setHours(0, 0, 0, 0)
  for (const s of sessions) {
    const day = new Date(s.started_at).setHours(0, 0, 0, 0)
    const i = n - 1 - Math.round((today - day) / DAY)
    if (i >= 0 && i < n) out[i] += s.minutes
  }
  return out
}

export function weekStart() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)) // Monday
  return d.getTime()
}

function StatCard({ icon: Icon, title, children, sub, chart, delay, onClick }) {
  return (
    <GlassCard delay={delay} className="p-5">
      <button onClick={onClick} className="w-full text-left">
        <div className="mb-4 flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-500"><Icon size={15} /></span>
          <span className="text-[13px] font-medium text-slate-600">{title}</span>
          <ChevronRight size={14} className="ml-auto text-slate-300" />
        </div>
        <div className="flex items-end justify-between gap-3">
          <div className="whitespace-nowrap text-[28px] font-semibold leading-none tracking-tight text-slate-900">{children}</div>
          <div className="w-24 min-w-0 shrink">{chart}</div>
        </div>
        <p className="mt-3 text-[11px] text-slate-500">{sub}</p>
      </button>
    </GlassCard>
  )
}

/** Service monitor summary: only shown once you have monitors. */
function ServicesCard() {
  const { navigate } = useNav()
  const [s, setS] = useState(null)
  useEffect(() => {
    const load = () => api('GET', '/monitors/summary').then(setS).catch(() => {})
    load()
    const id = setInterval(load, 30000)
    return () => clearInterval(id)
  }, [])
  if (!s?.total) return null
  const active = s.total - s.paused
  return (
    <GlassCard delay={0.25} className="self-start p-5">
      <button onClick={() => navigate('monitor')} className="w-full text-left">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-[14px] font-semibold text-slate-900"><HeartPulse size={15} className="text-indigo-500" /> Servicios</h3>
          <span className={`text-[12px] font-semibold ${s.down ? 'text-rose-600' : 'text-emerald-600'}`}>{s.up}/{active} funcionan</span>
        </div>
        {s.down === 0 ? (
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-[12px] font-medium text-emerald-700"><StatusDot tone="green" /> Todo responde correctamente</p>
        ) : (
          <ul className="space-y-1.5">
            {s.downList.slice(0, 4).map((m) => (
              <li key={m.id} className="rounded-xl bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
                <span className="flex items-center gap-2 font-semibold"><span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" /> {m.name} está caído</span>
                {m.last_error && <span className="block truncate pl-4 text-[11px] opacity-80">{m.last_error}</span>}
              </li>
            ))}
          </ul>
        )}
      </button>
    </GlassCard>
  )
}

/** Today's classes: which one is on now and which is next (only if you've filled in the timetable). */
function TodayClasses() {
  const { data } = useData()
  const { subjectById } = useLookups()
  const { navigate } = useNav()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(id)
  }, [])
  const schedule = data.schedule || []
  if (!schedule.length) return null
  const st = classStatus(schedule, now)
  const info = (c) => {
    const s = c.subject_id ? subjectById.get(c.subject_id) : null
    return { name: s ? s.name : c.label || 'Clase', color: s ? getColor(s.color).color : '#94a3b8' }
  }
  const list = st.today.length && (st.current || st.next) ? st.today : st.nextDay?.classes || []
  const title = st.today.length && (st.current || st.next) ? 'Hoy en clase' : st.nextDay ? (st.nextDay.inDays === 1 ? 'Mañana en clase' : `El ${dayOf(st.nextDay.day).label.toLowerCase()}`) : 'Clases'
  return (
    <GlassCard delay={0.2} className="self-start p-5">
      <button onClick={() => navigate('horario')} className="w-full text-left">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-[14px] font-semibold text-slate-900"><CalendarClock size={15} className="text-indigo-500" /> {title}</h3>
          {st.current ? (
            <span className="text-[11px] font-semibold text-indigo-600">quedan {span(toMin(st.current.end_time) - st.minutes)}</span>
          ) : st.next ? (
            <span className="text-[11px] text-slate-500">la siguiente en {span(toMin(st.next.start_time) - st.minutes)}</span>
          ) : null}
        </div>
        <ul className="space-y-1">
          {list.map((c) => {
            const e = info(c)
            const live = st.current?.id === c.id
            const past = list === st.today && toMin(c.end_time) <= st.minutes
            return (
              <li key={c.id} className={`flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-[12px] ${live ? 'bg-indigo-50' : ''} ${past ? 'opacity-45' : ''}`}>
                <span className="w-10 shrink-0 tabular-nums text-slate-500">{c.start_time}</span>
                <span className="h-4 w-1 shrink-0 rounded-full" style={{ backgroundColor: e.color }} />
                <span className={`min-w-0 flex-1 truncate ${live ? 'font-semibold text-indigo-700' : 'text-slate-700'}`}>{e.name}</span>
                {c.room && <span className="shrink-0 text-[11px] text-slate-400">{c.room}</span>}
              </li>
            )
          })}
        </ul>
      </button>
    </GlassCard>
  )
}

function ServerMonitor() {
  const { nodes, vms, rrd, status } = useProxmox()
  const { navigate } = useNav()
  const [points, setPoints] = useState([])
  const node = nodes[0]

  useEffect(() => {
    if (!node) return
    let alive = true
    const load = () => rrd(node.node, 'hour').then((p) => alive && setPoints(p)).catch(() => {})
    load()
    const id = setInterval(load, 30000)
    return () => { alive = false; clearInterval(id) }
  }, [node?.node, rrd]) // eslint-disable-line react-hooks/exhaustive-deps

  const cpuLine = points.length > 1 ? points.slice(-40).map((p) => p.cpu * 100) : [0, 0]
  const on = vms.filter((v) => v.status === 'running').length
  const metrics = node
    ? [
        { label: 'CPU', value: `${Math.round(node.cpu * 100)}%`, color: 'text-teal-300' },
        { label: 'RAM', value: `${Math.round((node.mem / node.maxmem) * 100)}%`, sub: `${formatBytes(node.mem)} / ${formatBytes(node.maxmem)}`, color: 'text-indigo-300' },
        { label: 'Disco', value: `${Math.round((node.disk / node.maxdisk) * 100)}%`, sub: `${formatBytes(node.disk)} / ${formatBytes(node.maxdisk)}`, color: 'text-amber-300' },
        { label: 'Encendido', value: formatUptime(node.uptime), color: 'text-rose-300' },
      ]
    : []

  return (
    <GlassCard dark delay={0.15} className="p-5 text-white">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300"><Radio size={11} className="animate-pulse" /> {status?.mode === 'demo' ? 'Demo' : 'En vivo'}</p>
          <h3 className="text-[15px] font-semibold">Servidor {node?.node || 'Proxmox'}</h3>
        </div>
        <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold">{on} máquinas ON</span>
      </div>
      {!node ? (
        <p className="py-8 text-center text-[12px] text-indigo-200/70">Sin datos del servidor</p>
      ) : (
        <>
          <p className="mb-1 text-[11px] text-indigo-200/70">Uso de CPU · última hora</p>
          <LiveLine data={cpuLine} height={90} min={0} max={Math.max(20, ...cpuLine) * 1.2} />
          <div className="mt-3 grid grid-cols-2 gap-2">
            {metrics.map((m) => (
              <div key={m.label} className="rounded-xl bg-white/5 px-3 py-2 ring-1 ring-white/10">
                <p className="text-[10px] text-indigo-200/70">{m.label}</p>
                <p className={`text-[18px] font-semibold ${m.color}`}>{m.value}</p>
                {m.sub && <p className="text-[10px] text-indigo-200/50">{m.sub}</p>}
              </div>
            ))}
          </div>
        </>
      )}
      <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }} onClick={() => navigate('maquinas')} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-[12px] font-semibold text-indigo-700">
        <Server size={14} /> Ver todas las máquinas
      </motion.button>
    </GlassCard>
  )
}

function Upcoming() {
  const { data } = useData()
  const { navigate } = useNav()
  // Pending ones, plus what you've already done this week (shown crossed out)
  const list = data.tasks
    .filter((t) => isOpen(t) || (isDone(t) && t.due_date && daysUntil(t.due_date) >= 0 && daysUntil(t.due_date) <= 7))
    .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'))
    .slice(0, 7)
  const pending = list.filter(isOpen).length
  return (
    <GlassCard delay={0.3} className="p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-[14px] font-semibold text-slate-900"><CalendarClock size={15} className="text-indigo-500" /> Próximas entregas</h3>
        <button onClick={() => navigate('tareas')} className="flex items-center gap-0.5 text-[11px] font-medium text-slate-500 hover:text-indigo-600">Ver todas <ChevronRight size={12} /></button>
      </div>
      {pending === 0 && <p className="mb-2 rounded-xl bg-emerald-50 px-3 py-3 text-[12px] text-emerald-700">No tienes nada pendiente. ¡Bien!</p>}
      <ul className="space-y-1">
        {list.map((t, i) => {
          const d = daysUntil(t.due_date)
          const done = isDone(t)
          return (
            <motion.li key={t.id} layout initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.35 + i * 0.06 }}>
              <div role="button" tabIndex={0} onClick={() => navigate('tareas', { openId: t.id })} onKeyDown={(e) => e.key === 'Enter' && navigate('tareas', { openId: t.id })} className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-white/70">
                <DoneCheck task={t} />
                <span className={`flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl text-[10px] font-semibold leading-none ${done ? 'bg-emerald-50 text-emerald-600' : d === null ? 'bg-slate-100 text-slate-500' : d < 0 ? 'bg-rose-50 text-rose-600' : d <= 2 ? 'bg-amber-50 text-amber-600' : 'bg-indigo-50 text-indigo-600'}`}>
                  {t.due_date ? <><span className="text-[14px]">{new Date(`${t.due_date}T12:00`).getDate()}</span>{formatDate(t.due_date, { month: 'short' }).replace('.', '')}</> : '—'}
                </span>
                <div className={`min-w-0 flex-1 leading-tight ${done ? 'opacity-60' : ''}`}>
                  <p className={`truncate text-[12px] font-semibold text-slate-800 ${done ? 'line-through decoration-emerald-500 decoration-2' : ''}`}>{t.title}</p>
                  <p className={`text-[11px] ${done ? 'text-emerald-600' : d !== null && d < 0 ? 'text-rose-500' : 'text-slate-500'}`}>{typeOf(t.type).label} · {done ? 'Hecha' : dueLabel(t.due_date)}</p>
                </div>
                <SubjectBadge subjectId={t.subject_id} short />
              </div>
            </motion.li>
          )
        })}
      </ul>
    </GlassCard>
  )
}

function FavoriteMachines() {
  const { vms, busy } = useProxmox()
  const { vmMeta } = useLookups()
  const { navigate } = useNav()
  const doPower = usePowerAction()
  const favs = vms.filter((v) => vmMeta.get(v.vmid)?.favorite && !v.template)
  const list = (favs.length ? favs : vms.filter((v) => v.status === 'running' && !v.template)).slice(0, 5)
  return (
    <GlassCard delay={0.35} hover={false} className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[14px] font-semibold text-slate-900">{favs.length ? 'Máquinas favoritas' : 'Máquinas encendidas'}</h3>
        <button onClick={() => navigate('maquinas')} className="text-[11px] font-medium text-slate-500 hover:text-indigo-600">Gestionar</button>
      </div>
      {list.length === 0 && <p className="py-3 text-[12px] text-slate-500">Marca máquinas con la estrella para tenerlas aquí.</p>}
      <ul className="space-y-1">
        {list.map((vm) => {
          const on = vm.status === 'running'
          return (
            <li key={vm.vmid} className="flex items-center gap-3 rounded-xl px-1 py-1.5">
              <VmTypeIcon vm={vm} size={34} />
              <button onClick={() => navigate('maquinas', { openId: vm.vmid })} className="min-w-0 flex-1 text-left leading-tight">
                <p className="truncate text-[12px] font-semibold text-slate-800">{vmMeta.get(vm.vmid)?.alias || vm.name}</p>
                <p className="text-[11px] text-slate-500">{on ? `CPU ${Math.round(vm.cpu * 100)}% · ${formatUptime(vm.uptime)}` : 'Apagada'}</p>
              </button>
              {vm.self ? (
                <SelfPill />
              ) : busy[vm.vmid] ? (
                <span className="text-[11px] text-indigo-500">…</span>
              ) : on ? (
                <Button size="sm" variant="ghost" onClick={() => doPower(vm, 'shutdown')}>Apagar</Button>
              ) : (
                <Button size="sm" variant="soft" icon={Play} onClick={() => doPower(vm, 'start')}>Encender</Button>
              )}
            </li>
          )
        })}
      </ul>
    </GlassCard>
  )
}

function SubjectProgress() {
  const { data } = useData()
  const { subjects } = useLookups()
  const { navigate } = useNav()
  const since = weekStart()
  return (
    <GlassCard delay={0.3} hover={false} className="p-5">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[14px] font-semibold text-slate-900">Progreso por asignatura</h3>
        <button onClick={() => navigate('asignaturas')} className="text-[11px] font-medium text-slate-500 hover:text-indigo-600">Ver</button>
      </div>
      <ul className="space-y-3">
        {subjects.map((s) => {
          const topics = data.topics.filter((t) => t.subject_id === s.id)
          const done = topics.filter((t) => t.done).length
          const mins = data.sessions.filter((x) => x.subject_id === s.id && new Date(x.started_at).getTime() >= since).reduce((a, x) => a + x.minutes, 0)
          return (
            <li key={s.id}>
              <button onClick={() => navigate('asignaturas', { openId: s.id })} className="w-full text-left">
                <div className="mb-1 flex items-center justify-between text-[12px]">
                  <span className="flex min-w-0 items-center gap-2"><SubjectIcon subject={s} size={22} /><span className="truncate font-medium text-slate-700">{s.code || s.name}</span></span>
                  <span className="shrink-0 text-[11px] text-slate-500">{done}/{topics.length} temas · {formatMinutes(mins)}</span>
                </div>
                <Bar value={topics.length ? done / topics.length : 0} color={getColor(s.color).color} />
              </button>
            </li>
          )
        })}
      </ul>
    </GlassCard>
  )
}

export default function Dashboard() {
  const { data } = useData()
  const { vms } = useProxmox()
  const { subjects } = useLookups()
  const { navigate } = useNav()
  const timer = useTimer()
  const s = data.settings

  const week = useMemo(() => {
    const since = weekStart()
    const mins = data.sessions.filter((x) => new Date(x.started_at).getTime() >= since).reduce((a, x) => a + x.minutes, 0)
    return { mins, perDay: minutesPerDay(data.sessions, 7) }
  }, [data.sessions])

  // Days in a row with at least one study session
  const streak = useMemo(() => {
    const days = new Set(data.sessions.map((x) => new Date(x.started_at).setHours(0, 0, 0, 0)))
    let n = 0
    let d = new Date().setHours(0, 0, 0, 0)
    if (!days.has(d)) d -= DAY
    while (days.has(d)) { n++; d -= DAY }
    return n
  }, [data.sessions])

  const open = data.tasks.filter(isOpen)
  const soon = open.filter((t) => t.due_date && daysUntil(t.due_date) <= 7).length
  const real = vms.filter((v) => !v.template)
  const on = real.filter((v) => v.status === 'running')
  const goal = Number(s.weeklyGoalHours) || 10
  const hour = new Date().getHours()
  const greeting = hour < 13 ? 'Buenos días' : hour < 21 ? 'Buenas tardes' : 'Buenas noches'
  const graded = data.tasks.filter((t) => t.grade !== null && t.grade !== undefined)
  const avg = graded.length ? graded.reduce((a, t) => a + t.grade, 0) / graded.length : null

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      <div className="space-y-5 xl:col-span-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mb-3 flex flex-wrap items-center gap-2 text-[11px]">
              {streak > 0 && <Pill tone="amber"><Flame size={11} /> {streak} {streak === 1 ? 'día' : 'días'} seguidos estudiando</Pill>}
              <span className="text-slate-500">{greeting}. {soon ? `Tienes ${soon} entrega${soon > 1 ? 's' : ''} esta semana.` : 'Esta semana no tienes entregas.'}</span>
            </motion.div>
            <PageTitle accent={s.userName ? s.userName.split(' ')[0] : 'de nuevo'} breakLine>Hola{s.userName ? ',' : ''}</PageTitle>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button icon={Plus} onClick={() => navigate('tareas', { create: true })}>Nueva tarea</Button>
            <Button variant="primary" icon={Timer} onClick={() => { if (timer.status !== 'running') timer.start(); navigate('estudio') }}>
              {timer.status === 'running' ? 'Ver temporizador' : 'Empezar a estudiar'}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <StatCard delay={0.05} icon={Server} title="Máquinas encendidas" sub={`${real.length - on.length} apagadas · ${formatNumber(on.reduce((a, v) => a + v.maxcpu, 0))} núcleos asignados`} onClick={() => navigate('maquinas')}
            chart={on.length > 0 ? <MiniBars key={on.length} data={on.map((v) => Math.max(v.cpu * 100, 3))} color="#10b981" highlightLast={false} /> : null}>
            <CountUp value={on.length} /><span className="text-[18px] text-slate-400">/{real.length}</span>
          </StatCard>
          <StatCard delay={0.1} icon={Clock} title="Estudio esta semana" sub={`${Math.round((week.mins / 60 / goal) * 100)}% de tu objetivo de ${goal} h`} onClick={() => navigate('estudio')}
            chart={<Sparkline data={week.perDay.map((m) => m + 1)} color="#6366f1" />}>
            {formatMinutes(week.mins)}
          </StatCard>
          <StatCard delay={0.15} icon={ListTodo} title="Tareas pendientes" sub={avg !== null ? `Nota media: ${formatNumber(avg, 1)}` : `${soon} para los próximos 7 días`} onClick={() => navigate('tareas')}
            chart={<MiniBars data={[0, 1, 2, 3, 4, 5, 6].map((i) => open.filter((t) => daysUntil(t.due_date) === i).length + 0.2)} color="#a78bfa" highlightLast={false} />}>
            <CountUp value={open.length} />
          </StatCard>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <SubjectProgress />
          <FavoriteMachines />
        </div>

        <GlassCard delay={0.4} hover={false} className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-[14px] font-semibold text-slate-900"><NotebookPen size={15} className="text-indigo-500" /> Últimos apuntes</h3>
            <button onClick={() => navigate('apuntes', { create: true })} className="text-[11px] font-medium text-indigo-600">+ Nuevo apunte</button>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {[...data.notes].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 3).map((n) => (
              <button key={n.id} onClick={() => navigate('apuntes', { openId: n.id })} className="rounded-xl bg-white/60 p-3 text-left ring-1 ring-white transition hover:bg-white">
                <p className="truncate text-[12px] font-semibold text-slate-800">{n.title}</p>
                <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">{n.content.replace(/[#`*>-]/g, '').slice(0, 120)}</p>
                <p className="mt-2 text-[10px] text-slate-400">{formatDate(n.updated_at)}</p>
              </button>
            ))}
            {data.notes.length === 0 && <p className="text-[12px] text-slate-500">Aún no tienes apuntes.</p>}
          </div>
        </GlassCard>
      </div>

      <div className="grid grid-cols-1 content-start gap-5 lg:grid-cols-2 xl:col-span-4 xl:grid-cols-1">
        <TodayClasses />
        <ServerMonitor />
        <ServicesCard />
        <Upcoming />
      </div>
    </div>
  )
}
