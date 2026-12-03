import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CalendarClock, Columns3, GraduationCap, List, ListTodo, Plus, Server, Timer, Trash2, Trophy } from 'lucide-react'
import { GlassCard, PageTitle, Pill, formatNumber } from '../components/ui.jsx'
import { Button, EmptyState, Field, IconButton, Input, Modal, SearchInput, Select, Textarea, td, th, useConfirm, useToast } from '../components/kit.jsx'
import { DoneCheck, isDone, MoodleBadge, PriorityPill, SubjectBadge, SubjectSelect, TaskStatusPill } from '../components/common.jsx'
import { PRIORITIES, TASK_STATUSES, TASK_TYPES, daysUntil, dueLabel, formatDate, formatMinutes, statusOf, typeOf, useData, useLookups, useProxmox } from '../data.jsx'
import { useNav } from '../nav.jsx'
import { useTimer } from '../timer.jsx'
import { getColor } from '../icons.js'

const EMPTY = { title: '', subject_id: null, topic_id: null, type: 'practica', status: 'pendiente', priority: 'media', due_date: '', grade: '', vmid: '', notes: '' }

export function TaskForm({ open, onClose, task, defaults }) {
  const { data, create, update, remove } = useData()
  const { vms } = useProxmox()
  const { vmMeta } = useLookups()
  const { navigate } = useNav()
  const toast = useToast()
  const confirm = useConfirm()
  const [f, setF] = useState(EMPTY)
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (!open) return
    setF(task ? { ...EMPTY, ...task, due_date: task.due_date || '', grade: task.grade ?? '', vmid: task.vmid ?? '', notes: task.notes || '' } : { ...EMPTY, ...defaults })
    setErrors({})
  }, [open, task]) // eslint-disable-line react-hooks/exhaustive-deps

  const topics = data.topics.filter((t) => t.subject_id === f.subject_id)
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e })

  const save = async () => {
    const e = {}
    if (!f.title.trim()) e.title = 'Escribe un título'
    const grade = f.grade === '' ? null : Number(String(f.grade).replace(',', '.'))
    if (grade !== null && !(grade >= 0 && grade <= 10)) e.grade = 'Nota entre 0 y 10'
    setErrors(e)
    if (Object.keys(e).length) return
    const body = {
      title: f.title.trim(), subject_id: f.subject_id, topic_id: f.topic_id, type: f.type, status: grade !== null && f.status !== 'calificada' ? 'calificada' : f.status,
      priority: f.priority, due_date: f.due_date || null, grade, vmid: f.vmid === '' ? null : Number(f.vmid), notes: f.notes.trim(),
    }
    try {
      if (task) {
        await update('tasks', task.id, body)
        toast(`${noun} actualizad${isExam ? 'o' : 'a'}`)
      } else {
        await create('tasks', body)
        toast(`${noun} cread${isExam ? 'o' : 'a'}`)
      }
      onClose()
    } catch (err) {
      toast(err.message, 'error')
    }
  }

  const del = async () => {
    if (!(await confirm({ title: `¿Eliminar ${noun.toLowerCase()}?`, message: `Se eliminará “${task.title}”. No se puede deshacer.` }))) return
    await remove('tasks', task.id)
    toast(`${noun} eliminad${isExam ? 'o' : 'a'}`)
    onClose()
  }
  const isExam = f.type === 'examen'
  const noun = isExam ? 'Examen' : 'Tarea'

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="max-w-xl"
      title={task ? `Editar ${noun.toLowerCase()}` : isExam ? 'Nuevo examen' : 'Nueva tarea'}
      footer={
        <>
          {task && <Button variant="ghost" icon={Trash2} className="mr-auto !text-rose-600 hover:!bg-rose-50" onClick={del}>Eliminar</Button>}
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={save}>{task ? 'Guardar' : `Crear ${noun.toLowerCase()}`}</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); save() }} className="grid grid-cols-1 gap-4 sm:grid-cols-6">
        <Field label="Título *" error={errors.title} className="sm:col-span-6"><Input autoFocus value={f.title} onChange={set('title')} invalid={errors.title} placeholder={isExam ? 'Ej. Examen tema 4: subnetting' : 'Ej. Práctica de VLANs en Packet Tracer'} /></Field>
        <Field label="Asignatura" className="sm:col-span-3"><SubjectSelect value={f.subject_id} onChange={(v) => setF({ ...f, subject_id: v, topic_id: null })} /></Field>
        <Field label="Tema" className="sm:col-span-3">
          <Select value={f.topic_id ?? ''} onChange={(e) => setF({ ...f, topic_id: e.target.value ? Number(e.target.value) : null })} disabled={!topics.length}>
            <option value="">{f.subject_id ? 'Ninguno' : 'Elige asignatura'}</option>
            {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
        <Field label="Tipo" className="sm:col-span-2"><Select value={f.type} onChange={set('type')}>{TASK_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select></Field>
        <Field label="Prioridad" className="sm:col-span-2"><Select value={f.priority} onChange={set('priority')}>{PRIORITIES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select></Field>
        <Field label="Fecha de entrega" className="sm:col-span-2"><Input type="date" value={f.due_date} onChange={set('due_date')} /></Field>
        <Field label="Estado" className="sm:col-span-3"><Select value={f.status} onChange={set('status')}>{TASK_STATUSES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</Select></Field>
        <Field label="Nota (0-10)" error={errors.grade} hint="Al poner nota pasa a Calificada" className="sm:col-span-3"><Input inputMode="decimal" value={f.grade} onChange={set('grade')} invalid={errors.grade} placeholder="—" /></Field>
        <Field label="Máquina vinculada" hint="La VM o contenedor donde haces la práctica" className="sm:col-span-6">
          <div className="flex gap-2">
            <Select value={f.vmid} onChange={set('vmid')} className="flex-1">
              <option value="">Ninguna</option>
              {vms.filter((v) => !v.template).map((v) => <option key={v.vmid} value={v.vmid}>{v.vmid} · {vmMeta.get(v.vmid)?.alias || v.name} {v.status === 'running' ? '(encendida)' : ''}</option>)}
              {f.vmid !== '' && !vms.some((v) => v.vmid === Number(f.vmid)) && <option value={f.vmid}>{f.vmid} · (no encontrada)</option>}
            </Select>
            {f.vmid !== '' && <Button icon={Server} onClick={() => { onClose(); navigate('maquinas', { openId: Number(f.vmid) }) }}>Abrir</Button>}
          </div>
        </Field>
        <Field label="Notas" className="sm:col-span-6"><Textarea value={f.notes} onChange={set('notes')} placeholder="Enunciado, enlaces, requisitos…" /></Field>
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  )
}

function DueChip({ task }) {
  const d = daysUntil(task.due_date)
  if (d === null) return <span className="text-[11px] text-slate-400">Sin fecha</span>
  const done = task.status === 'entregada' || task.status === 'calificada'
  const cls = done ? 'text-slate-400' : d < 0 ? 'text-rose-600 font-semibold' : d <= 2 ? 'text-amber-600 font-semibold' : 'text-slate-500'
  return <span className={`flex items-center gap-1 text-[11px] ${cls}`}><CalendarClock size={11} /> {done ? formatDate(task.due_date) : dueLabel(task.due_date)}</span>
}

function TaskCard({ task, onOpen, onDragStart }) {
  const { vmMeta } = useLookups()
  const { vms } = useProxmox()
  const vm = vms.find((v) => v.vmid === task.vmid)
  const done = isDone(task)
  return (
    <motion.div
      layout
      layoutId={`task-${task.id}`}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95 }}
      draggable
      onDragStart={(e) => onDragStart(e, task)}
      onClick={() => onOpen(task)}
      className={`cursor-grab rounded-2xl bg-white/85 p-3 shadow-sm ring-1 ring-white transition hover:shadow-md active:cursor-grabbing ${done ? 'opacity-70' : ''}`}
    >
      <div className="mb-1.5 flex items-center gap-1.5">
        <DoneCheck task={task} size={18} />
        <SubjectBadge subjectId={task.subject_id} short />
        <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">{typeOf(task.type).label}</span>
        <MoodleBadge task={task} />
        {task.priority === 'alta' && <span className="ml-auto h-2 w-2 rounded-full bg-rose-500" title="Prioridad alta" />}
      </div>
      <p className={`text-[13px] font-semibold leading-snug text-slate-800 ${done ? 'line-through decoration-emerald-500 decoration-2' : ''}`}>{task.title}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <DueChip task={task} />
        {task.grade !== null && task.grade !== undefined && <Pill tone={task.grade >= 5 ? 'green' : 'red'}>{formatNumber(task.grade, 1)}</Pill>}
        {vm && (
          <span className="flex items-center gap-1 truncate text-[10px] text-slate-500" title="Máquina vinculada">
            <span className={`h-1.5 w-1.5 rounded-full ${vm.status === 'running' ? 'bg-emerald-500' : 'bg-slate-300'}`} />
            {vmMeta.get(vm.vmid)?.alias || vm.name}
          </span>
        )}
      </div>
    </motion.div>
  )
}

const DAY = 86400000

function countdown(d) {
  if (d === null) return 'Sin fecha'
  if (d < 0) return `Fue hace ${-d} día${d === -1 ? '' : 's'}`
  if (d === 0) return '¡Es hoy!'
  if (d === 1) return 'Mañana'
  return `Faltan ${d} días`
}

function ExamCard({ exam, index, onOpen }) {
  const { data } = useData()
  const { subjectById } = useLookups()
  const timer = useTimer()
  const { navigate } = useNav()
  const s = subjectById.get(exam.subject_id)
  const c = getColor(s?.color)
  const d = daysUntil(exam.due_date)
  const topic = data.topics.find((t) => t.id === exam.topic_id)
  const weekMins = exam.subject_id
    ? data.sessions.filter((x) => x.subject_id === exam.subject_id && Date.now() - new Date(x.started_at).getTime() < 7 * DAY).reduce((a, x) => a + x.minutes, 0)
    : 0
  const past = d !== null && d < 0
  const tone = d === null ? 'text-slate-500' : past ? 'text-rose-600' : d <= 3 ? 'text-amber-600' : 'text-indigo-600'

  const study = (e) => {
    e.stopPropagation()
    if (timer.status === 'idle') timer.start(exam.subject_id)
    else timer.setSubject(exam.subject_id)
    navigate('estudio')
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.35, delay: Math.min(index, 8) * 0.04 }}
      onClick={() => onOpen(exam)}
      className="glass flex cursor-pointer gap-4 p-4 transition hover:-translate-y-0.5"
    >
      <div className={`flex w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-gradient-to-br ${c.gradient} py-2 text-white shadow-md`}>
        {exam.due_date ? (
          <>
            <span className="text-[26px] font-semibold leading-none">{new Date(`${exam.due_date}T12:00`).getDate()}</span>
            <span className="mt-1 text-[11px] font-medium uppercase opacity-90">{formatDate(exam.due_date, { month: 'short' }).replace('.', '')}</span>
            <span className="text-[10px] capitalize opacity-75">{formatDate(exam.due_date, { weekday: 'short' }).replace('.', '')}</span>
          </>
        ) : (
          <span className="text-[11px]">Sin fecha</span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="mb-1 flex items-center gap-1.5">
          <SubjectBadge subjectId={exam.subject_id} short />
          <MoodleBadge task={exam} />
          {exam.priority === 'alta' && <span className="h-2 w-2 rounded-full bg-rose-500" title="Prioridad alta" />}
        </div>
        <p className="text-[14px] font-semibold leading-snug text-slate-800">{exam.title}</p>
        {topic && <p className="truncate text-[11px] text-slate-500">Tema: {topic.name}</p>}
        <p className={`mt-1 text-[13px] font-semibold ${tone}`}>{past ? `${countdown(d)} · añade la nota` : countdown(d)}</p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <span className="text-[11px] text-slate-500">{exam.subject_id ? `Estudiado esta semana: ${formatMinutes(weekMins)}` : ''}</span>
          {!past && exam.subject_id && <Button size="sm" variant="soft" icon={Timer} onClick={study}>Estudiar</Button>}
        </div>
      </div>
    </motion.div>
  )
}

function ExamsSection({ exams, onOpen, onNew }) {
  const upcoming = exams.filter((t) => t.status !== 'calificada')
  const done = exams.filter((t) => t.status === 'calificada').sort((a, b) => (b.due_date || '').localeCompare(a.due_date || ''))
  const graded = done.filter((t) => t.grade !== null && t.grade !== undefined)
  const avg = graded.length ? graded.reduce((a, t) => a + t.grade, 0) / graded.length : null
  const next = upcoming.find((t) => daysUntil(t.due_date) !== null && daysUntil(t.due_date) >= 0)

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-500"><GraduationCap size={17} /></span>
        <div>
          <h2 className="text-[17px] font-semibold text-slate-900">Exámenes</h2>
          <p className="text-[11px] text-slate-500">{upcoming.length} por hacer{next ? ` · el próximo: ${countdown(daysUntil(next.due_date)).toLowerCase()}` : ''}</p>
        </div>
        <Button icon={Plus} className="ml-auto" onClick={onNew}>Nuevo examen</Button>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8">
          {upcoming.length === 0 ? (
            <button onClick={onNew} className="flex w-full flex-col items-center justify-center gap-1 rounded-[1.25rem] border-2 border-dashed border-slate-200 py-10 text-[13px] font-medium text-slate-500 transition hover:border-indigo-300 hover:text-indigo-600">
              <Plus size={20} /> Apunta tu próximo examen
            </button>
          ) : (
            <motion.div layout className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <AnimatePresence>
                {upcoming.map((e, i) => <ExamCard key={e.id} exam={e} index={i} onOpen={onOpen} />)}
              </AnimatePresence>
            </motion.div>
          )}
        </div>

        <GlassCard hover={false} className="p-4 xl:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-slate-900"><Trophy size={14} className="text-amber-500" /> Realizados</p>
            {avg !== null && <Pill tone={avg >= 5 ? 'green' : 'red'}>Media {formatNumber(avg, 1)}</Pill>}
          </div>
          {done.length === 0 && <p className="py-4 text-center text-[12px] text-slate-500">Aquí aparecerán tus exámenes con nota.</p>}
          <ul className="max-h-56 space-y-1 overflow-y-auto">
            {done.map((e) => (
              <li key={e.id}>
                <button onClick={() => onOpen(e)} className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-white/70">
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="truncate text-[12px] font-semibold text-slate-800">{e.title}</p>
                    <p className="text-[11px] text-slate-400">{formatDate(e.due_date)}</p>
                  </div>
                  <SubjectBadge subjectId={e.subject_id} short />
                  {e.grade !== null && e.grade !== undefined ? <Pill tone={e.grade >= 5 ? 'green' : 'red'}>{formatNumber(e.grade, 1)}</Pill> : <Pill>—</Pill>}
                </button>
              </li>
            ))}
          </ul>
        </GlassCard>
      </div>
    </section>
  )
}

export default function Tasks({ params = {} }) {
  const { data, update } = useData()
  const toast = useToast()
  const [view, setView] = useState('board')
  const [subject, setSubject] = useState(params.subject ?? null)
  const [type, setType] = useState('all')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(null)
  const [newType, setNewType] = useState('practica')
  const [dragOver, setDragOver] = useState(null)

  useEffect(() => {
    if (params.openId) setEditing(data.tasks.find((t) => t.id === params.openId) || null)
    if (params.create) setEditing('new')
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const openNew = (t) => {
    setNewType(t)
    setEditing('new')
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return data.tasks
      .filter((t) => (!subject || t.subject_id === subject) && (!q || `${t.title} ${t.notes || ''}`.toLowerCase().includes(q)))
      .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'))
  }, [data.tasks, subject, query])

  const exams = filtered.filter((t) => t.type === 'examen')
  const list = filtered.filter((t) => t.type !== 'examen' && (type === 'all' || t.type === type))
  const workTypes = TASK_TYPES.filter((t) => t.id !== 'examen')

  const onDragStart = (e, task) => {
    e.dataTransfer.setData('text/plain', String(task.id))
    e.dataTransfer.effectAllowed = 'move'
  }
  const onDrop = async (e, status) => {
    e.preventDefault()
    setDragOver(null)
    const id = Number(e.dataTransfer.getData('text/plain'))
    const task = data.tasks.find((t) => t.id === id)
    if (!task || task.status === status) return
    try {
      await update('tasks', id, { status })
      toast(`“${task.title}” → ${statusOf(status).label}`, 'info')
    } catch (err) {
      toast(err.message, 'error')
    }
  }

  const openWork = data.tasks.filter((t) => t.type !== 'examen' && (t.status === 'pendiente' || t.status === 'en_curso'))
  const overdue = openWork.filter((t) => daysUntil(t.due_date) < 0).length

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle accent="exámenes" subtitle="Tus exámenes arriba y el resto de entregas en el tablero de abajo">Tareas y</PageTitle>
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput value={query} onChange={setQuery} placeholder="Buscar" className="w-48" />
          <SubjectSelect value={subject} onChange={setSubject} emptyLabel="Todas las asignaturas" className="w-56" />
        </div>
      </div>

      <ExamsSection exams={exams} onOpen={setEditing} onNew={() => openNew('examen')} />

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-500"><ListTodo size={17} /></span>
          <div>
            <h2 className="text-[17px] font-semibold text-slate-900">Tareas y prácticas</h2>
            <p className="text-[11px] text-slate-500">{openWork.length} abiertas{overdue ? ` · ${overdue} fuera de plazo` : ''} · arrastra las tarjetas para cambiar su estado</p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Select value={type} onChange={(e) => setType(e.target.value)} className="w-40">
              <option value="all">Todos los tipos</option>
              {workTypes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </Select>
            <div className="flex rounded-full bg-white/75 p-0.5 shadow-sm ring-1 ring-white">
              {[['board', Columns3, 'Tablero'], ['list', List, 'Lista']].map(([id, Icon, label]) => (
                <button key={id} onClick={() => setView(id)} title={label} aria-label={label} className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[11px] font-medium ${view === id ? 'bg-slate-900 text-white' : 'text-slate-500'}`}><Icon size={13} /> {label}</button>
              ))}
            </div>
            <Button variant="primary" icon={Plus} onClick={() => openNew('practica')}>Nueva tarea</Button>
          </div>
        </div>

        {view === 'board' ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {TASK_STATUSES.map((s) => {
              const items = list.filter((t) => t.status === s.id)
              return (
                <div
                  key={s.id}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(s.id) }}
                  onDragLeave={() => setDragOver((d) => (d === s.id ? null : d))}
                  onDrop={(e) => onDrop(e, s.id)}
                  className={`glass flex min-h-[180px] flex-col p-3 transition ${dragOver === s.id ? 'ring-2 ring-indigo-400' : ''}`}
                >
                  <div className="mb-3 flex items-center justify-between px-1">
                    <TaskStatusPill status={s.id} />
                    <span className="text-[11px] font-semibold text-slate-400">{items.length}</span>
                  </div>
                  <div className="flex flex-1 flex-col gap-2">
                    <AnimatePresence>
                      {items.map((t) => <TaskCard key={t.id} task={t} onOpen={setEditing} onDragStart={onDragStart} />)}
                    </AnimatePresence>
                    {items.length === 0 && <p className="rounded-xl border-2 border-dashed border-slate-200 py-6 text-center text-[11px] text-slate-400">Suelta aquí</p>}
                  </div>
                </div>
              )
            })}
          </div>
        ) : list.length === 0 ? (
          <EmptyState icon={ListTodo} title="No hay tareas" text="Apunta prácticas y entregas para no olvidarte de nada." action={<Button variant="primary" icon={Plus} onClick={() => openNew('practica')}>Nueva tarea</Button>} />
        ) : (
          <GlassCard hover={false} className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px]">
                <thead className="border-b border-slate-100">
                  <tr>
                    <th className={th}>Tarea</th><th className={th}>Asignatura</th><th className={th}>Entrega</th><th className={th}>Prioridad</th><th className={th}>Estado</th><th className={th}>Nota</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((t) => (
                    <tr key={t.id} onClick={() => setEditing(t)} className="cursor-pointer border-b border-slate-50 hover:bg-white/60">
                      <td className={td}>
                        <div className="flex items-center gap-2.5">
                          <DoneCheck task={t} size={18} />
                          <span className={isDone(t) ? 'opacity-60' : ''}>
                            <span className={`block font-semibold text-slate-800 ${isDone(t) ? 'line-through decoration-emerald-500 decoration-2' : ''}`}>{t.title}</span>
                            <span className="text-[11px] text-slate-400">{typeOf(t.type).label}</span>
                          </span>
                        </div>
                      </td>
                      <td className={td}><SubjectBadge subjectId={t.subject_id} short /></td>
                      <td className={td}><DueChip task={t} /></td>
                      <td className={td}><PriorityPill priority={t.priority} /></td>
                      <td className={td} onClick={(e) => e.stopPropagation()}>
                        <select value={t.status} onChange={(e) => update('tasks', t.id, { status: e.target.value })} className="rounded-full bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 focus:outline-none">
                          {TASK_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                        </select>
                      </td>
                      <td className={`${td} font-semibold`}>{t.grade !== null && t.grade !== undefined ? formatNumber(t.grade, 1) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </GlassCard>
        )}
      </section>

      <TaskForm open={!!editing} task={editing !== 'new' ? editing : null} defaults={{ subject_id: subject, type: newType, priority: newType === 'examen' ? 'alta' : 'media' }} onClose={() => setEditing(null)} />
    </div>
  )
}
