import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, CircleCheck, FlaskConical, FolderKanban, GraduationCap, ListTodo, Plus, Timer } from 'lucide-react'
import { GlassCard, PageTitle, ease } from '../components/ui.jsx'
import { Button, Drawer, Toggle, useToast } from '../components/kit.jsx'
import { MoodleBadge, SubjectBadge, SubjectSelect, TaskStatusPill } from '../components/common.jsx'
import { formatMinutes, typeOf, useData, useLookups } from '../data.jsx'
import { getColor } from '../icons.js'
import { useNav } from '../nav.jsx'
import { TaskForm } from './Tasks.jsx'

const DAY_NAMES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
const TYPE_ICON = { practica: FlaskConical, tarea: ListTodo, proyecto: FolderKanban, examen: GraduationCap }
const MAX_IN_CELL = 3

const pad = (n) => String(n).padStart(2, '0')
/** Local YYYY-MM-DD (never toISOString: that would shift the day by the time zone). */
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7))
const isDone = (t) => t.status === 'entregada' || t.status === 'calificada'

function CalendarItem({ task, compact = false, onOpen, onDragStart }) {
  const { subjectById } = useLookups()
  const s = subjectById.get(task.subject_id)
  const color = getColor(s?.color).color
  const exam = task.type === 'examen'
  const done = isDone(task)
  const Icon = done ? CircleCheck : TYPE_ICON[task.type] || ListTodo
  const overdue = !done && task.due_date < keyOf(new Date())

  return (
    <motion.button
      layout
      layoutId={`cal-${task.id}`}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.2 }}
      draggable
      onDragStart={(e) => onDragStart(e, task)}
      onClick={(e) => {
        e.stopPropagation()
        onOpen(task)
      }}
      title={`${typeOf(task.type).label}: ${task.title}${s ? ` · ${s.name}` : ''}`}
      className={`group flex w-full cursor-grab ${compact ? 'items-center' : 'items-start'} gap-1.5 rounded-lg text-left font-medium transition active:cursor-grabbing ${
        compact ? 'px-1.5 py-1 text-[11px]' : 'px-2.5 py-2 text-[12px]'
      } ${
        exam
          ? `bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-sm shadow-rose-300/40 hover:brightness-110 ${done ? 'opacity-50' : ''}`
          : `border-l-[3px] bg-white/80 text-slate-700 ring-1 ring-slate-100 hover:bg-white ${done ? 'opacity-50' : ''}`
      }`}
      style={exam ? undefined : { borderLeftColor: color }}
    >
      <Icon size={compact ? 11 : 13} className={`shrink-0 ${exam ? 'text-white' : 'text-slate-400'}`} />
      <span className={`min-w-0 flex-1 ${compact ? 'truncate' : 'line-clamp-3 leading-snug'} ${done ? 'line-through' : ''}`}>
        {!compact && s?.code && <b className={exam ? 'mr-1' : 'mr-1 text-slate-500'}>{s.code}</b>}
        {task.title}
      </span>
      {overdue && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500 ring-2 ring-white" title="Fuera de plazo" />}
    </motion.button>
  )
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
      <span className="flex items-center gap-1.5"><span className="flex h-4 w-6 items-center justify-center rounded bg-gradient-to-r from-rose-500 to-pink-500"><GraduationCap size={10} className="text-white" /></span> Examen</span>
      <span className="flex items-center gap-1.5"><span className="h-4 w-6 rounded border-l-[3px] border-indigo-500 bg-white/80 ring-1 ring-slate-100" /> Tarea / práctica (color de la asignatura)</span>
      <span className="flex items-center gap-1.5"><span className="h-4 w-6 rounded bg-slate-200 opacity-50" /> Entregada o calificada</span>
      <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-rose-500" /> Fuera de plazo</span>
      <span className="flex items-center gap-1.5"><Timer size={11} /> Tiempo estudiado</span>
    </div>
  )
}

export default function Calendar() {
  const { data, update } = useData()
  const { subjectById } = useLookups()
  const { navigate } = useNav()
  const toast = useToast()
  const [view, setView] = useState(() => {
    try {
      return localStorage.getItem('turonet-lab-calendar-view') || 'month'
    } catch {
      return 'month'
    }
  })
  const [ref, setRef] = useState(() => new Date())
  const [subject, setSubject] = useState(null)
  const [showExams, setShowExams] = useState(true)
  const [showTasks, setShowTasks] = useState(true)
  const [showDone, setShowDone] = useState(true)
  const [openDay, setOpenDay] = useState(null) // 'YYYY-MM-DD'
  const [editing, setEditing] = useState(null) // task | 'new'
  const [newDefaults, setNewDefaults] = useState({})
  const [dragOver, setDragOver] = useState(null)

  useEffect(() => {
    try {
      localStorage.setItem('turonet-lab-calendar-view', view)
    } catch {
      /* ignore */
    }
  }, [view])

  const today = keyOf(new Date())

  // Tasks grouped by day (exams first, then by priority)
  const byDay = useMemo(() => {
    const map = new Map()
    const prio = { alta: 0, media: 1, baja: 2 }
    for (const t of data.tasks) {
      if (!t.due_date) continue
      if (subject && t.subject_id !== subject) continue
      const exam = t.type === 'examen'
      if (exam && !showExams) continue
      if (!exam && !showTasks) continue
      if (isDone(t) && !showDone) continue
      if (!map.has(t.due_date)) map.set(t.due_date, [])
      map.get(t.due_date).push(t)
    }
    for (const list of map.values()) {
      list.sort((a, b) => (b.type === 'examen') - (a.type === 'examen') || isDone(a) - isDone(b) || (prio[a.priority] ?? 1) - (prio[b.priority] ?? 1))
    }
    return map
  }, [data.tasks, subject, showExams, showTasks, showDone])

  const studyByDay = useMemo(() => {
    const map = new Map()
    for (const s of data.sessions) {
      if (subject && s.subject_id !== subject) continue
      const k = keyOf(new Date(s.started_at))
      map.set(k, (map.get(k) || 0) + s.minutes)
    }
    return map
  }, [data.sessions, subject])

  // Days shown
  const days = useMemo(() => {
    if (view === 'week') {
      const start = mondayOf(ref)
      return Array.from({ length: 7 }, (_, i) => addDays(start, i))
    }
    const first = new Date(ref.getFullYear(), ref.getMonth(), 1)
    const start = mondayOf(first)
    const last = new Date(ref.getFullYear(), ref.getMonth() + 1, 0)
    const weeks = Math.ceil(((first.getDay() + 6) % 7 + last.getDate()) / 7)
    return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i))
  }, [view, ref])

  const title = useMemo(() => {
    if (view === 'month') {
      const t = ref.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })
      return t.charAt(0).toUpperCase() + t.slice(1)
    }
    const a = days[0]
    const b = days[6]
    const fmt = (d, o) => d.toLocaleDateString('es-ES', o)
    return a.getMonth() === b.getMonth()
      ? `${a.getDate()} – ${fmt(b, { day: 'numeric', month: 'long', year: 'numeric' })}`
      : `${fmt(a, { day: 'numeric', month: 'short' })} – ${fmt(b, { day: 'numeric', month: 'short', year: 'numeric' })}`
  }, [view, ref, days])

  const move = (dir) => setRef((r) => (view === 'month' ? new Date(r.getFullYear(), r.getMonth() + dir, 1) : addDays(r, 7 * dir)))

  // ← → to move, T for today (unless typing in a field or a dialog is open)
  useEffect(() => {
    const h = (e) => {
      if (e.target.closest('input, textarea, select, [role=dialog]') || editing || openDay) return
      if (e.key === 'ArrowLeft') move(-1)
      if (e.key === 'ArrowRight') move(1)
      if (e.key.toLowerCase() === 't') setRef(new Date())
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const onDragStart = (e, task) => {
    e.dataTransfer.setData('text/plain', String(task.id))
    e.dataTransfer.effectAllowed = 'move'
  }
  const onDrop = async (e, key) => {
    e.preventDefault()
    setDragOver(null)
    const id = Number(e.dataTransfer.getData('text/plain'))
    const task = data.tasks.find((t) => t.id === id)
    if (!task || task.due_date === key) return
    try {
      await update('tasks', id, { due_date: key })
      const d = new Date(`${key}T12:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })
      toast(`“${task.title}” movido al ${d}`, 'info')
    } catch (err) {
      toast(err.message, 'error')
    }
  }
  const dropProps = (key) => ({
    onDragOver: (e) => {
      e.preventDefault()
      setDragOver(key)
    },
    onDragLeave: () => setDragOver((d) => (d === key ? null : d)),
    onDrop: (e) => onDrop(e, key),
  })

  const create = (type, date) => {
    setNewDefaults({ type, due_date: date, subject_id: subject, priority: type === 'examen' ? 'alta' : 'media' })
    setEditing('new')
  }

  // Summary of what's visible
  const visibleKeys = new Set(days.map(keyOf))
  const visible = data.tasks.filter((t) => t.due_date && visibleKeys.has(t.due_date))
  const examsInView = visible.filter((t) => t.type === 'examen' && !isDone(t)).length
  const tasksInView = visible.filter((t) => t.type !== 'examen' && !isDone(t)).length
  const undated = data.tasks.filter((t) => !t.due_date && !isDone(t)).length

  const dayItems = openDay ? byDay.get(openDay) || [] : []
  const openDate = openDay ? new Date(`${openDay}T12:00`) : null

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle accent="calendario" subtitle={`${examsInView} examen${examsInView === 1 ? '' : 'es'} y ${tasksInView} tarea${tasksInView === 1 ? '' : 's'} pendientes en ${view === 'month' ? 'este mes' : 'esta semana'} · arrastra para cambiar de día`}>Tu</PageTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Button icon={GraduationCap} onClick={() => create('examen', today)}>Nuevo examen</Button>
          <Button variant="primary" icon={Plus} onClick={() => create('practica', today)}>Nueva tarea</Button>
        </div>
      </div>

      <GlassCard hover={false} className="p-4">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <button onClick={() => move(-1)} aria-label="Anterior" className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"><ChevronLeft size={18} /></button>
            <button onClick={() => move(1)} aria-label="Siguiente" className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"><ChevronRight size={18} /></button>
          </div>
          <AnimatePresence mode="wait">
            <motion.h2 key={title} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="min-w-[180px] text-[20px] font-semibold tracking-tight text-slate-900">
              {title}
            </motion.h2>
          </AnimatePresence>
          <Button size="sm" onClick={() => setRef(new Date())}>Hoy</Button>

          <div className="ml-auto flex flex-wrap items-center gap-3">
            <SubjectSelect value={subject} onChange={setSubject} emptyLabel="Todas las asignaturas" className="w-52" />
            <div className="flex rounded-full bg-slate-100 p-0.5 text-[12px] font-medium">
              {[['month', 'Mes'], ['week', 'Semana']].map(([id, label]) => (
                <button key={id} onClick={() => setView(id)} className="relative rounded-full px-3.5 py-1.5">
                  {view === id && <motion.span layoutId="cal-view" className="absolute inset-0 rounded-full bg-white shadow-sm" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
                  <span className={`relative ${view === id ? 'text-slate-900' : 'text-slate-500'}`}>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-5">
          <Toggle size="sm" checked={showExams} onChange={setShowExams} label="Exámenes" />
          <Toggle size="sm" checked={showTasks} onChange={setShowTasks} label="Tareas y prácticas" />
          <Toggle size="sm" checked={showDone} onChange={setShowDone} label="Completadas" />
          {undated > 0 && (
            <button onClick={() => navigate('tareas')} className="ml-auto text-[11px] font-medium text-slate-500 hover:text-indigo-600">
              {undated} sin fecha (no salen en el calendario) →
            </button>
          )}
        </div>

        <div className={`grid gap-1 sm:gap-1.5 ${view === 'week' ? 'grid-cols-1 sm:grid-cols-7' : 'grid-cols-7'}`}>
          {DAY_NAMES.map((d, i) => (
            <div key={d} className={`px-1 pb-1 text-center text-[10px] font-semibold uppercase tracking-wide sm:px-2 sm:text-left sm:text-[11px] ${view === 'week' ? 'hidden sm:block' : ''} ${i >= 5 ? 'text-slate-400' : 'text-slate-500'}`}>
              <span className="sm:hidden">{d.slice(0, 1)}</span>
              <span className="hidden sm:inline">{d}</span>
            </div>
          ))}

          {days.map((d) => {
            const key = keyOf(d)
            const items = byDay.get(key) || []
            const inMonth = view === 'week' || d.getMonth() === ref.getMonth()
            const isToday = key === today
            const weekend = d.getDay() === 0 || d.getDay() === 6
            const studied = studyByDay.get(key) || 0
            const shown = view === 'month' ? items.slice(0, MAX_IN_CELL) : items
            const hidden = items.length - shown.length
            const hasExam = items.some((t) => t.type === 'examen' && !isDone(t))

            return (
              <div
                key={key}
                {...dropProps(key)}
                onClick={() => setOpenDay(key)}
                className={`group relative flex cursor-pointer flex-col rounded-2xl p-1.5 transition ${view === 'week' ? 'min-h-[64px] sm:min-h-[380px]' : 'min-h-[58px] sm:min-h-[118px]'} ${
                  dragOver === key ? 'bg-indigo-50 ring-2 ring-indigo-400' : weekend ? 'bg-slate-50/70 hover:bg-slate-100/80' : 'bg-white/55 hover:bg-white/70'
                } ${inMonth ? '' : 'opacity-40'} ${hasExam ? 'ring-1 ring-rose-400/40' : ''}`}
              >
                <div className="mb-1 flex items-center justify-between px-1">
                  <span className={`flex h-7 min-w-7 items-center justify-center rounded-full text-[12px] font-semibold ${isToday ? 'bg-indigo-600 px-2 text-white shadow-md shadow-indigo-300/50' : 'text-slate-600'}`}>
                    {view === 'week' ? (
                      <>
                        <span className="mr-1 capitalize sm:hidden">{d.toLocaleDateString('es-ES', { weekday: 'long' })}</span>
                        {d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '')}
                      </>
                    ) : (
                      d.getDate()
                    )}
                  </span>
                  <span className="flex items-center gap-1">
                    {studied > 0 && <span className="flex items-center gap-0.5 text-[10px] font-medium text-indigo-500" title={`${formatMinutes(studied)} estudiados`}><Timer size={10} />{view === 'week' ? formatMinutes(studied) : Math.round(studied / 6) / 10 + 'h'}</span>}
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        create('practica', key)
                      }}
                      className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 opacity-0 transition hover:bg-indigo-50 hover:text-indigo-600 group-hover:opacity-100"
                      aria-label="Añadir tarea este día"
                    >
                      <Plus size={13} />
                    </button>
                  </span>
                </div>
                {view === 'month' && items.length > 0 && (
                  // Phones: a cell is too narrow for chips, so show coloured dots (tap the day to see them)
                  <div className="flex flex-wrap justify-center gap-0.5 px-0.5 sm:hidden">
                    {items.slice(0, 6).map((t) => (
                      <span key={t.id} className={`h-1.5 w-1.5 rounded-full ${isDone(t) ? 'bg-emerald-400' : t.type === 'examen' ? 'bg-rose-500' : 'bg-indigo-500'}`} />
                    ))}
                  </div>
                )}
                <div className={`flex-col gap-1 ${view === 'month' ? 'hidden sm:flex' : 'flex'}`}>
                  <AnimatePresence>
                    {shown.map((t) => <CalendarItem key={t.id} task={t} compact={view === 'month'} onOpen={setEditing} onDragStart={onDragStart} />)}
                  </AnimatePresence>
                  {hidden > 0 && <span className="px-1.5 text-[11px] font-medium text-indigo-600">+{hidden} más</span>}
                  {view === 'week' && items.length === 0 && <span className="text-center text-[11px] text-slate-300 sm:mt-6">Libre</span>}
                </div>
              </div>
            )
          })}
        </div>

        <div className="mt-4 border-t border-slate-100 pt-3"><Legend /></div>
      </GlassCard>

      <Drawer
        open={!!openDay}
        onClose={() => setOpenDay(null)}
        title={openDate ? openDate.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toUpperCase()) : ''}
        subtitle={openDay ? `${dayItems.length ? `${dayItems.length} ${dayItems.length === 1 ? 'entrega' : 'entregas'}` : 'Sin entregas'}${studyByDay.get(openDay) ? ` · ${formatMinutes(studyByDay.get(openDay))} estudiados` : ''}` : ''}
        footer={
          openDay && (
            <>
              <Button icon={GraduationCap} onClick={() => create('examen', openDay)}>Examen este día</Button>
              <Button variant="primary" icon={Plus} onClick={() => create('practica', openDay)}>Tarea este día</Button>
            </>
          )
        }
      >
        {dayItems.length === 0 ? (
          <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-[13px] text-slate-500">Nada para este día. Usa los botones de abajo para añadir algo.</p>
        ) : (
          <ul className="space-y-2">
            {dayItems.map((t) => {
              const exam = t.type === 'examen'
              const s = subjectById.get(t.subject_id)
              const Icon = TYPE_ICON[t.type] || ListTodo
              return (
                <li key={t.id}>
                  <button
                    onClick={() => setEditing(t)}
                    className={`flex w-full items-start gap-3 rounded-2xl p-3 text-left transition ${exam ? 'bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-md shadow-rose-300/40 hover:brightness-110' : 'border-l-4 bg-slate-50 hover:bg-indigo-50'}`}
                    style={exam ? undefined : { borderLeftColor: getColor(s?.color).color }}
                  >
                    <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${exam ? 'bg-white/20' : 'bg-white text-slate-500 shadow-sm'}`}><Icon size={15} /></span>
                    <span className="min-w-0 flex-1">
                      <span className={`flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide ${exam ? 'text-white/80' : 'text-slate-400'}`}>{typeOf(t.type).label} <MoodleBadge task={t} onDark={exam} /></span>
                      <span className={`block text-[14px] font-semibold ${isDone(t) ? 'line-through opacity-70' : ''}`}>{t.title}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {exam ? <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-medium">{s?.name || 'Sin asignatura'}</span> : <SubjectBadge subjectId={t.subject_id} />}
                        {exam ? <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-medium">{t.grade != null ? `Nota: ${t.grade}` : t.status === 'calificada' ? 'Calificado' : 'Pendiente'}</span> : <TaskStatusPill status={t.status} />}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Drawer>

      <TaskForm open={!!editing} task={editing !== 'new' ? editing : null} defaults={newDefaults} onClose={() => setEditing(null)} />
    </div>
  )
}
