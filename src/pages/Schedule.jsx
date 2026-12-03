import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { CalendarClock, Copy, Link2, MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { GlassCard, PageTitle, SegmentedToggle } from '../components/ui.jsx'
import { ActionsMenu, Button, EmptyState, Field, Input, Modal, Select, useConfirm, useToast } from '../components/kit.jsx'
import { Bar, SubjectIcon, SubjectSelect } from '../components/common.jsx'
import { useData, useLookups } from '../data.jsx'
import { getColor } from '../icons.js'
import { useNav } from '../nav.jsx'
import {
  DAYS, PASS, TERMS, classStatus, classesOn, dayOf, effectiveGrade, fmtGrade, fromMin, gradeTone, isoDay, span, subjectResult, termResult, toMin,
} from '../school.js'

const PX = 1.1 // pixels per minute in the weekly grid

function useNow(ms = 30000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

/** Name to show for a timetable entry: the subject, or the free text (recreo, tutoría…). */
function useEntryInfo() {
  const { subjectById } = useLookups()
  return (c) => {
    const s = c.subject_id ? subjectById.get(c.subject_id) : null
    return { subject: s, name: s ? s.name : c.label || 'Clase', code: s ? s.code || s.name : c.label || 'Clase', color: s ? getColor(s.color).color : '#94a3b8' }
  }
}

// ——— Timetable ———

function ScheduleForm({ open, onClose, entry, preset }) {
  const { create, update, remove } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const [f, setF] = useState({})
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setError('')
    if (entry) setF({ subject_id: entry.subject_id, label: entry.label || '', days: [entry.day], start_time: entry.start_time, end_time: entry.end_time, room: entry.room || '' })
    else {
      const start = preset?.start || '08:00'
      setF({ subject_id: preset?.subject_id ?? null, label: '', days: [preset?.day || 1], start_time: start, end_time: fromMin(Math.min(toMin(start) + 55, 23 * 60 + 59)), room: '' })
    }
  }, [open, entry, preset])

  const toggleDay = (d) => {
    if (entry) return setF({ ...f, days: [d] })
    setF({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d] })
  }

  const save = async () => {
    if (!f.subject_id && !f.label.trim()) return setError('Elige una asignatura o escribe un nombre')
    if (!f.days.length) return setError('Marca al menos un día')
    if (!f.start_time || !f.end_time || f.end_time <= f.start_time) return setError('La hora de fin debe ser posterior a la de inicio')
    const base = { subject_id: f.subject_id, label: f.subject_id ? null : f.label.trim(), start_time: f.start_time, end_time: f.end_time, room: f.room.trim() }
    try {
      if (entry) await update('schedule', entry.id, { ...base, day: f.days[0] })
      else for (const day of [...f.days].sort()) await create('schedule', { ...base, day })
      toast(entry ? 'Clase actualizada' : f.days.length > 1 ? `${f.days.length} clases añadidas` : 'Clase añadida')
      onClose()
    } catch (e) {
      setError(e.message)
    }
  }

  const del = async () => {
    if (!(await confirm({ title: '¿Quitar esta clase del horario?', message: `Se quita el ${dayOf(entry.day).label.toLowerCase()} de ${entry.start_time} a ${entry.end_time}.` }))) return
    await remove('schedule', entry.id)
    toast('Clase quitada')
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={entry ? 'Editar clase' : 'Añadir al horario'}
      footer={
        <>
          {entry && <Button variant="danger" icon={Trash2} onClick={del} className="mr-auto">Quitar</Button>}
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={save}>{entry ? 'Guardar' : 'Añadir'}</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); save() }} className="grid grid-cols-2 gap-4">
        <Field label="Asignatura" className="col-span-2">
          <SubjectSelect value={f.subject_id} onChange={(v) => setF({ ...f, subject_id: v })} emptyLabel="Otra cosa (recreo, tutoría…)" />
        </Field>
        {!f.subject_id && (
          <Field label="Nombre" className="col-span-2"><Input value={f.label || ''} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Recreo" /></Field>
        )}
        <Field label={entry ? 'Día' : 'Días'} hint={entry ? undefined : 'Puedes marcar varios: se crea una clase por día.'} className="col-span-2">
          <div className="flex flex-wrap gap-1.5">
            {DAYS.map((d) => (
              <button key={d.id} type="button" onClick={() => toggleDay(d.id)} className={`h-9 min-w-11 rounded-xl px-2 text-[12px] font-semibold transition ${f.days?.includes(d.id) ? 'bg-indigo-600 text-white' : 'bg-slate-50 text-slate-500 hover:bg-indigo-50'}`}>
                {d.abbr}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Empieza"><Input type="time" value={f.start_time || ''} onChange={(e) => setF({ ...f, start_time: e.target.value })} /></Field>
        <Field label="Termina"><Input type="time" value={f.end_time || ''} onChange={(e) => setF({ ...f, end_time: e.target.value })} /></Field>
        <Field label="Aula" className="col-span-2"><Input value={f.room || ''} onChange={(e) => setF({ ...f, room: e.target.value })} placeholder="Opcional" /></Field>
        {error && <p className="col-span-2 rounded-xl bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{error}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  )
}

function NowBanner({ schedule, now }) {
  const info = useEntryInfo()
  const st = classStatus(schedule, now)
  const line = (() => {
    if (st.current) {
      const c = info(st.current)
      return <>Ahora: <b>{c.name}</b>{st.current.room ? ` (${st.current.room})` : ''}, termina en {span(toMin(st.current.end_time) - st.minutes)}{st.next ? <> · Después: <b>{info(st.next).code}</b> a las {st.next.start_time}</> : null}</>
    }
    if (st.next) return <>Siguiente clase: <b>{info(st.next).name}</b> a las {st.next.start_time}{st.next.room ? ` en ${st.next.room}` : ''} (en {span(toMin(st.next.start_time) - st.minutes)})</>
    if (st.nextDay) {
      const first = st.nextDay.classes[0]
      const when = st.nextDay.inDays === 1 ? 'Mañana' : `El ${dayOf(st.nextDay.day).label.toLowerCase()}`
      return <>{st.today.length ? 'Hoy ya no tienes más clases.' : 'Hoy no tienes clase.'} {when} empiezas a las {first.start_time} con <b>{info(first).name}</b>.</>
    }
    return null
  })()
  if (!line) return null
  return (
    <p className="mb-4 flex items-start gap-2 rounded-2xl bg-indigo-50 px-4 py-3 text-[13px] text-indigo-700">
      <CalendarClock size={16} className="mt-0.5 shrink-0 text-indigo-500" />
      <span>{line}</span>
    </p>
  )
}

function WeekGrid({ schedule, now, onEdit, onNew }) {
  const info = useEntryInfo()
  const today = isoDay(now)
  const days = DAYS.filter((d) => d.id <= 5 || schedule.some((c) => c.day === d.id))
  const starts = schedule.map((c) => toMin(c.start_time))
  const ends = schedule.map((c) => toMin(c.end_time))
  const from = Math.min(...starts) - 10
  const to = Math.max(...ends) + 10
  const height = (to - from) * PX
  // The time axis shows the real start/end times of your classes (08:30, 09:25…), not round hours
  const ticks = [...new Set([...starts, ...ends])].sort((a, b) => a - b)
  const labels = ticks.filter((m, i) => i === 0 || (m - ticks[i - 1]) * PX >= 12)
  const nowMin = now.getHours() * 60 + now.getMinutes()

  const clickColumn = (e, day) => {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top
    const m = from + Math.floor(y / PX / 30) * 30
    onNew({ day, start: fromMin(Math.min(m, to - 30)) })
  }

  return (
    <div className="hidden sm:block">
      <div className="grid gap-x-1.5" style={{ gridTemplateColumns: `40px repeat(${days.length}, minmax(0, 1fr))` }}>
        <div />
        {days.map((d) => (
          <div key={d.id} className={`pb-2 text-center text-[12px] font-semibold ${d.id === today ? 'text-indigo-600' : 'text-slate-500'}`}>{d.label}</div>
        ))}
        <div className="relative" style={{ height }}>
          {labels.map((m) => (
            <span key={m} className="absolute right-1 -translate-y-1/2 text-[10px] tabular-nums text-slate-400" style={{ top: (m - from) * PX }}>{fromMin(m)}</span>
          ))}
        </div>
        {days.map((d) => (
          <div
            key={d.id}
            onClick={(e) => clickColumn(e, d.id)}
            title="Pulsa en un hueco para añadir una clase"
            className={`relative cursor-copy rounded-xl ${d.id === today ? 'bg-indigo-50/60' : 'bg-slate-50/70'}`}
            style={{ height }}
          >
            {ticks.map((m) => (
              <div key={m} className="pointer-events-none absolute inset-x-0 border-t border-slate-200/60" style={{ top: (m - from) * PX }} />
            ))}
            {classesOn(schedule, d.id).map((c) => {
              const e = info(c)
              const top = (toMin(c.start_time) - from) * PX
              const h = (toMin(c.end_time) - toMin(c.start_time)) * PX
              const live = d.id === today && toMin(c.start_time) <= nowMin && nowMin < toMin(c.end_time)
              return (
                <button
                  key={c.id}
                  onClick={(ev) => { ev.stopPropagation(); onEdit(c) }}
                  className={`absolute inset-x-1 overflow-hidden rounded-lg border-l-[3px] px-2 py-1 text-left transition hover:brightness-95 ${live ? 'ring-2 ring-indigo-400' : ''}`}
                  style={{ top: top + 1, height: Math.max(h - 2, 18), borderLeftColor: e.color, backgroundColor: `${e.color}26` }}
                  title={`${e.name} · ${c.start_time}–${c.end_time}${c.room ? ` · ${c.room}` : ''}`}
                >
                  <p className="truncate text-[12px] font-semibold leading-tight text-slate-800">{e.code}</p>
                  {h >= 34 && c.room && <p className="truncate text-[10px] text-slate-500">{c.room}</p>}
                </button>
              )
            })}
            {d.id === today && nowMin >= from && nowMin <= to && (
              <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: (nowMin - from) * PX }}>
                <span className="-ml-1 h-2 w-2 rounded-full bg-rose-500" />
                <span className="h-px flex-1 bg-rose-500" />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function DayList({ schedule, now, onEdit, onNew }) {
  const info = useEntryInfo()
  const today = isoDay(now)
  const days = DAYS.filter((d) => d.id <= 5 || schedule.some((c) => c.day === d.id))
  const [day, setDay] = useState(() => (days.some((d) => d.id === today) ? today : 1))
  const list = classesOn(schedule, day)
  const nowMin = now.getHours() * 60 + now.getMinutes()

  return (
    <div className="sm:hidden">
      <div className="mb-3 flex gap-1.5">
        {days.map((d) => (
          <button key={d.id} onClick={() => setDay(d.id)} className={`relative h-10 flex-1 rounded-xl text-[13px] font-semibold transition ${day === d.id ? 'bg-indigo-600 text-white' : 'bg-slate-50 text-slate-500'}`}>
            {d.short}
            {d.id === today && day !== d.id && <span className="absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-indigo-500" />}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-3 py-6 text-center text-[12px] text-slate-500">Sin clases el {dayOf(day).label.toLowerCase()}.</p>
      ) : (
        <ul className="space-y-1.5">
          {list.map((c, i) => {
            const e = info(c)
            const gap = i > 0 ? toMin(c.start_time) - toMin(list[i - 1].end_time) : 0
            const live = day === today && toMin(c.start_time) <= nowMin && nowMin < toMin(c.end_time)
            return (
              <li key={c.id}>
                {gap >= 10 && <p className="py-1 pl-16 text-[10px] text-slate-400">Hueco de {span(gap)}</p>}
                <button onClick={() => onEdit(c)} className={`flex w-full items-center gap-3 rounded-xl bg-white/70 px-3 py-2.5 text-left ring-1 ${live ? 'ring-2 ring-indigo-400' : 'ring-slate-100'}`}>
                  <span className="w-12 shrink-0 text-[11px] leading-tight text-slate-500"><b className="block text-[12px] text-slate-800">{c.start_time}</b>{c.end_time}</span>
                  <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: e.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-slate-800">{e.name}</span>
                    {c.room && <span className="flex items-center gap-1 text-[11px] text-slate-500"><MapPin size={10} /> {c.room}</span>}
                  </span>
                  {live && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white">Ahora</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <Button icon={Plus} className="mt-3 w-full" onClick={() => onNew({ day, start: list.length ? list[list.length - 1].end_time : '08:00' })}>Añadir clase el {dayOf(day).label.toLowerCase()}</Button>
    </div>
  )
}

function Timetable() {
  const { data } = useData()
  const { subjectById } = useLookups()
  const now = useNow()
  const [form, setForm] = useState(null) // { entry } | { preset }
  const schedule = data.schedule || []

  const hoursBySubject = useMemo(() => {
    const m = new Map()
    for (const c of schedule) if (c.subject_id) m.set(c.subject_id, (m.get(c.subject_id) || 0) + toMin(c.end_time) - toMin(c.start_time))
    return [...m.entries()].map(([id, min]) => ({ s: subjectById.get(id), min })).filter((x) => x.s).sort((a, b) => b.min - a.min)
  }, [schedule, subjectById])

  return (
    <>
      {schedule.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="Añade tu horario"
          text="Mete tus clases una vez y el panel te dirá qué toca ahora y cuál es la siguiente, también en el Dashboard."
          action={<Button variant="primary" icon={Plus} onClick={() => setForm({ preset: { day: 1, start: '08:00' } })}>Añadir la primera clase</Button>}
        />
      ) : (
        <GlassCard hover={false} className="p-4 sm:p-5">
          <NowBanner schedule={schedule} now={now} />
          <WeekGrid schedule={schedule} now={now} onEdit={(entry) => setForm({ entry })} onNew={(preset) => setForm({ preset })} />
          <DayList schedule={schedule} now={now} onEdit={(entry) => setForm({ entry })} onNew={(preset) => setForm({ preset })} />
          {hoursBySubject.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
              <span className="mr-1 text-[11px] text-slate-500">Horas a la semana:</span>
              {hoursBySubject.map(({ s, min }) => (
                <span key={s.id} className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: getColor(s.color).color }} /> {s.code || s.name} <b>{fmtGrade(min / 60, 1)} h</b>
                </span>
              ))}
            </div>
          )}
        </GlassCard>
      )}
      <ScheduleForm open={!!form} onClose={() => setForm(null)} entry={form?.entry} preset={form?.preset} />
    </>
  )
}

// ——— Grades ———

function ItemForm({ open, onClose, item, preset }) {
  const { data, create, update } = useData()
  const { subjectById } = useLookups()
  const toast = useToast()
  const [f, setF] = useState({})
  const [error, setError] = useState('')
  const subject = subjectById.get(item?.subject_id ?? preset?.subject_id)
  const tasks = (data.tasks || []).filter((t) => t.subject_id === subject?.id)

  useEffect(() => {
    if (!open) return
    setError('')
    if (item) setF({ name: item.name, weight: item.weight ?? '', grade: item.grade ?? '', term: item.term, task_id: item.task_id })
    else {
      const used = (data.grade_items || []).filter((i) => i.subject_id === preset.subject_id && i.term === preset.term).reduce((a, i) => a + (Number(i.weight) || 0), 0)
      setF({ name: '', weight: used < 100 ? 100 - used : '', grade: '', term: preset.term, task_id: null })
    }
  }, [open, item, preset]) // eslint-disable-line react-hooks/exhaustive-deps

  const num = (v) => (v === '' || v == null ? null : Number(String(v).replace(',', '.')))
  const save = async () => {
    const body = { subject_id: subject.id, name: f.name.trim(), weight: num(f.weight) ?? 0, grade: num(f.grade), term: Number(f.term), task_id: f.task_id || null }
    if (!body.name) return setError('Escribe qué se evalúa (examen, prácticas…)')
    if (Number.isNaN(body.weight) || Number.isNaN(body.grade)) return setError('Peso y nota tienen que ser números')
    try {
      if (item) await update('grade_items', item.id, body)
      else await create('grade_items', body)
      toast(item ? 'Guardado' : 'Añadido')
      onClose()
    } catch (e) {
      setError(e.message)
    }
  }

  const pickTask = (id) => {
    const t = tasks.find((x) => x.id === id)
    setF({ ...f, task_id: id, name: f.name || t?.title || '' })
  }

  if (!subject) return null
  return (
    <Modal open={open} onClose={onClose} title={item ? 'Editar nota' : 'Añadir nota'} subtitle={subject.name}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save}>{item ? 'Guardar' : 'Añadir'}</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save() }} className="grid grid-cols-2 gap-4">
        <Field label="Qué se evalúa" className="col-span-2"><Input autoFocus value={f.name || ''} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Examen tema 1-3" /></Field>
        <Field label="Peso (%)" hint="Cuánto cuenta en la evaluación"><Input inputMode="decimal" value={f.weight ?? ''} onChange={(e) => setF({ ...f, weight: e.target.value })} placeholder="40" /></Field>
        <Field label="Nota (0-10)" hint="Vacía si aún no la tienes"><Input inputMode="decimal" value={f.grade ?? ''} onChange={(e) => setF({ ...f, grade: e.target.value })} placeholder="—" /></Field>
        <Field label="Evaluación">
          <Select value={f.term || 1} onChange={(e) => setF({ ...f, term: Number(e.target.value) })}>
            {TERMS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </Select>
        </Field>
        <Field label="Tarea vinculada" hint="Si no pones nota aquí, usa la de la tarea">
          <Select value={f.task_id ?? ''} onChange={(e) => pickTask(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Ninguna</option>
            {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}{t.grade != null ? ` (${fmtGrade(t.grade)})` : ''}</option>)}
          </Select>
        </Field>
        {error && <p className="col-span-2 rounded-xl bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{error}</p>}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  )
}

/** Grade typed straight into the list: saved on Enter or when leaving the box. */
function GradeInput({ item, taskGrade }) {
  const { update } = useData()
  const toast = useToast()
  const [v, setV] = useState(item.grade == null ? '' : String(item.grade).replace('.', ','))
  useEffect(() => setV(item.grade == null ? '' : String(item.grade).replace('.', ',')), [item.grade])
  const commit = async () => {
    const n = v.trim() === '' ? null : Number(v.replace(',', '.'))
    if (n === item.grade) return
    if (n != null && (Number.isNaN(n) || n < 0 || n > 10)) {
      toast('La nota va de 0 a 10', 'error')
      return setV(item.grade == null ? '' : String(item.grade).replace('.', ','))
    }
    try {
      await update('grade_items', item.id, { grade: n })
    } catch (e) {
      toast(e.message, 'error')
    }
  }
  return (
    <input
      value={v}
      inputMode="decimal"
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      placeholder={taskGrade != null ? fmtGrade(taskGrade) : '—'}
      aria-label={`Nota de ${item.name}`}
      className="h-8 w-14 rounded-lg border border-slate-200 bg-white/80 text-center text-[13px] font-semibold text-slate-800 placeholder:font-normal placeholder:text-slate-400 focus:border-indigo-300 focus:outline-none focus:ring-2 focus:ring-indigo-100"
    />
  )
}

function StatusLine({ r }) {
  if (r.final != null) {
    return r.final >= PASS
      ? <p className="text-[12px] font-medium text-emerald-700">Evaluación aprobada con un {fmtGrade(r.final)}.</p>
      : <p className="text-[12px] font-medium text-rose-700">Suspendida con un {fmtGrade(r.final)}: toca recuperar.</p>
  }
  const left = `${Math.round(r.remainingShare * 100)} %`
  if (r.needed <= 0) return <p className="text-[12px] font-medium text-emerald-700">Aprobado asegurado aunque saques un 0 en lo que queda ({left}).</p>
  if (r.needed > 10) return <p className="text-[12px] font-medium text-rose-700">Aunque saques un 10 en lo que queda ({left}) no llegas al 5.</p>
  return (
    <p className={`text-[12px] font-medium ${r.needed > 7 ? 'text-amber-700' : 'text-slate-600'}`}>
      Necesitas un <b>{fmtGrade(Math.ceil(r.needed * 100) / 100)}</b> de media en lo que queda ({left}) para aprobar.
    </p>
  )
}

function SubjectTermCard({ subject, term, items, taskById, onAdd, onEdit }) {
  const { remove } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const r = termResult(items, taskById)
  const shown = r.final ?? r.current
  const del = async (i) => {
    if (await confirm({ title: `¿Borrar “${i.name}”?`, message: 'Se quita de esta evaluación.' })) {
      await remove('grade_items', i.id)
      toast('Borrado')
    }
  }
  return (
    <GlassCard hover={false} className="p-4">
      <div className="mb-3 flex items-center gap-3">
        <SubjectIcon subject={subject} size={34} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-slate-900">{subject.name}</p>
          <p className="text-[11px] text-slate-500">{r.final != null ? 'Nota de la evaluación' : r.current != null ? `Media de lo calificado (${Math.round(r.gradedShare * 100)} %)` : 'Sin notas todavía'}</p>
        </div>
        <span className={`text-[26px] font-semibold tabular-nums ${gradeTone(shown)}`}>{fmtGrade(shown)}</span>
      </div>
      <ul className="divide-y divide-slate-100">
        {items.map((i) => {
          const task = i.task_id ? taskById.get(i.task_id) : null
          return (
            <li key={i.id} className="flex items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-medium text-slate-700">{i.name}</span>
                {task && <span className="flex items-center gap-1 truncate text-[10px] text-slate-400"><Link2 size={10} /> {task.title}</span>}
              </span>
              <span className="w-12 text-right text-[11px] tabular-nums text-slate-500">{fmtGrade(Number(i.weight) || 0, 1)} %</span>
              <GradeInput item={i} taskGrade={task?.grade} />
              <ActionsMenu items={[{ label: 'Editar', icon: Pencil, onClick: () => onEdit(i) }, { label: 'Borrar', icon: Trash2, danger: true, onClick: () => del(i) }]} />
            </li>
          )
        })}
      </ul>
      <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
        <Bar value={r.gradedShare} color={getColor(subject.color).color} />
        <StatusLine r={r} />
        {r.totalWeight > 0 && Math.abs(r.totalWeight - 100) > 0.01 && (
          <p className="text-[11px] text-amber-700">Los pesos suman {fmtGrade(r.totalWeight, 1)} %: se reparten en proporción.</p>
        )}
        <button onClick={() => onAdd(subject.id, term)} className="text-[12px] font-medium text-indigo-600">+ Añadir nota</button>
      </div>
    </GlassCard>
  )
}

function FinalTable({ subjects, items, taskById }) {
  const rows = subjects.map((s) => ({ s, r: subjectResult(items.filter((i) => i.subject_id === s.id), taskById) })).filter((x) => x.r.average != null)
  if (!rows.length) return <p className="rounded-xl bg-slate-50 px-3 py-6 text-center text-[12px] text-slate-500">Cuando tengas notas en alguna evaluación verás aquí la media de cada asignatura.</p>
  const avgs = rows.map((x) => x.r.average)
  const overall = avgs.reduce((a, b) => a + b, 0) / avgs.length
  const passed = rows.filter((x) => x.r.average >= PASS).length
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl bg-white/60 p-3 ring-1 ring-slate-100"><p className="text-[11px] text-slate-500">Media general</p><p className={`text-[24px] font-semibold ${gradeTone(overall)}`}>{fmtGrade(overall)}</p></div>
        <div className="rounded-2xl bg-white/60 p-3 ring-1 ring-slate-100"><p className="text-[11px] text-slate-500">Aprobando</p><p className="text-[24px] font-semibold text-slate-900">{passed}<span className="text-[15px] text-slate-400">/{rows.length}</span></p></div>
        <div className="rounded-2xl bg-white/60 p-3 ring-1 ring-slate-100"><p className="text-[11px] text-slate-500">En riesgo</p><p className={`text-[24px] font-semibold ${rows.length - passed ? 'text-rose-600' : 'text-slate-900'}`}>{rows.length - passed}</p></div>
      </div>
      <GlassCard hover={false} className="overflow-hidden">
        <table className="w-full table-fixed text-[12px]">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] text-slate-400">
              <th className="px-3 py-2.5 text-left font-semibold">Asignatura</th>
              {TERMS.map((t) => <th key={t.id} className="w-12 py-2.5 text-center font-semibold sm:w-16">{t.short}</th>)}
              <th className="w-14 py-2.5 pr-3 text-right font-semibold sm:w-20">Media</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(({ s, r }) => (
              <tr key={s.id}>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2 font-medium text-slate-700"><span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: getColor(s.color).color }} /><span className="truncate sm:hidden">{s.code || s.name}</span><span className="hidden truncate sm:inline">{s.name}</span></span>
                </td>
                {TERMS.map((t) => {
                  const tr = r.terms[t.id]
                  const v = tr ? (tr.final ?? tr.current) : null
                  return <td key={t.id} className={`py-2.5 text-center tabular-nums ${gradeTone(v)} ${tr && tr.final == null && v != null ? 'italic' : ''}`}>{fmtGrade(v, 1)}</td>
                })}
                <td className={`py-2.5 pr-3 text-right text-[13px] font-semibold tabular-nums ${gradeTone(r.average)}`}>{fmtGrade(r.average)}{!r.complete && <span className="text-slate-400">*</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </GlassCard>
      <p className="text-[11px] text-slate-500">En cursiva, evaluaciones con notas pendientes. * Media provisional: la media es la de las evaluaciones que ya tienen notas.</p>
    </div>
  )
}

function Grades() {
  const { data, create } = useData()
  const { subjects } = useLookups()
  const toast = useToast()
  const [term, setTerm] = useState(() => {
    // Start on the latest term that has grades
    const used = (data.grade_items || []).map((i) => i.term)
    return used.length ? Math.max(...used) : 1
  })
  const [form, setForm] = useState(null)
  const items = useMemo(() => [...(data.grade_items || [])].sort((a, b) => a.id - b.id), [data.grade_items])
  const taskById = useMemo(() => new Map((data.tasks || []).map((t) => [t.id, t])), [data.tasks])
  const withItems = subjects.filter((s) => items.some((i) => i.subject_id === s.id && i.term === term))
  const without = subjects.filter((s) => !withItems.includes(s))

  const copyFrom = async (s, fromTerm) => {
    const src = items.filter((i) => i.subject_id === s.id && i.term === fromTerm)
    for (const i of src) await create('grade_items', { subject_id: s.id, term, name: i.name, weight: i.weight })
    toast(`Copiados ${src.length} criterios de la ${TERMS[fromTerm - 1].short}`)
  }

  return (
    <>
      <div className="mb-4 flex">
        <SegmentedToggle id="term" value={term} onChange={setTerm} options={[...TERMS.map((t) => ({ value: t.id, label: t.short })), { value: 'final', label: 'Final' }]} />
      </div>
      {term === 'final' ? (
        <FinalTable subjects={subjects} items={items} taskById={taskById} />
      ) : (
        <div className="space-y-4">
          {withItems.length === 0 && (
            <p className="rounded-2xl bg-indigo-50 px-4 py-3 text-[13px] text-indigo-700">
              Añade cómo se evalúa cada asignatura (por ejemplo examen 60 %, prácticas 30 %, actitud 10 %) y ve metiendo las notas. El panel calcula tu media y lo que te falta para aprobar.
            </p>
          )}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {withItems.map((s) => (
              <SubjectTermCard key={s.id} subject={s} term={term} items={items.filter((i) => i.subject_id === s.id && i.term === term)} taskById={taskById}
                onAdd={(subject_id, t) => setForm({ preset: { subject_id, term: t } })} onEdit={(item) => setForm({ item })} />
            ))}
          </div>
          {without.length > 0 && (
            <GlassCard hover={false} className="p-4">
              <p className="mb-2 text-[12px] font-semibold text-slate-700">{withItems.length ? 'Sin notas en esta evaluación' : 'Tus asignaturas'}</p>
              <ul className="divide-y divide-slate-100">
                {without.map((s) => {
                  const prev = [...TERMS].reverse().find((t) => t.id !== term && items.some((i) => i.subject_id === s.id && i.term === t.id))
                  return (
                    <li key={s.id} className="flex items-center gap-2 py-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: getColor(s.color).color }} />
                      <span className="min-w-0 flex-1 truncate text-[12px] text-slate-700">{s.name}</span>
                      {prev && <Button size="sm" icon={Copy} title={`Copiar los criterios de la ${prev.short}`} onClick={() => copyFrom(s, prev.id)}><span className="sm:hidden">{prev.short}</span><span className="hidden sm:inline">Criterios de la {prev.short}</span></Button>}
                      <Button size="sm" icon={Plus} onClick={() => setForm({ preset: { subject_id: s.id, term } })}>Añadir</Button>
                    </li>
                  )
                })}
              </ul>
            </GlassCard>
          )}
        </div>
      )}
      <ItemForm open={!!form} onClose={() => setForm(null)} item={form?.item} preset={form?.preset} />
    </>
  )
}

export default function Schedule() {
  const { params } = useNav()
  const [tab, setTab] = useState(params.tab === 'notas' ? 'notas' : 'horario')
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle accent={tab === 'notas' ? 'notas' : 'horario'} subtitle={tab === 'notas' ? 'Tus notas por evaluación, la media y lo que te falta para aprobar.' : 'Tus clases de la semana. Pulsa una para editarla.'}>
          {tab === 'notas' ? 'Tus' : 'Tu'}
        </PageTitle>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <SegmentedToggle id="school-tab" value={tab} onChange={setTab} options={[{ value: 'horario', label: 'Horario' }, { value: 'notas', label: 'Notas' }]} />
        </motion.div>
      </div>
      {tab === 'horario' ? <Timetable /> : <Grades />}
    </div>
  )
}

