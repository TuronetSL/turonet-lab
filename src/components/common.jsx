import { Check } from 'lucide-react'
import { Pill, StatusDot } from './ui.jsx'
import { Select, useToast } from './kit.jsx'
import { getColor, getIcon } from '../icons.js'
import { priorityOf, statusOf, useData, useLookups } from '../data.jsx'

export const isDone = (t) => t.status === 'entregada' || t.status === 'calificada'

/** Round check to mark a task as done (entregada) or back to pending. */
export function DoneCheck({ task, size = 20, onDark = false }) {
  const { update } = useData()
  const toast = useToast()
  const done = isDone(task)
  const toggle = async (e) => {
    e.stopPropagation()
    e.preventDefault()
    if (task.status === 'calificada') return toast('Ya está calificada: cámbiala desde la tarea si hace falta', 'info')
    try {
      await update('tasks', task.id, { status: done ? 'pendiente' : 'entregada' })
      toast(done ? `“${task.title}” vuelve a pendiente` : `✅ “${task.title}” hecha`, done ? 'info' : 'success')
    } catch (err) {
      toast(err.message, 'error')
    }
  }
  return (
    <button
      type="button"
      onClick={toggle}
      onMouseDown={(e) => e.stopPropagation()}
      draggable={false}
      title={done ? 'Marcar como pendiente' : 'Marcar como hecha'}
      aria-label={done ? 'Marcar como pendiente' : 'Marcar como hecha'}
      className={`group/check flex shrink-0 items-center justify-center rounded-full border-2 transition ${
        done
          ? 'border-emerald-500 bg-emerald-500 text-white'
          : onDark
            ? 'border-white/60 text-transparent hover:border-white hover:text-white/80'
            : 'border-slate-300 bg-white/70 text-transparent hover:border-emerald-500 hover:text-emerald-500'
      }`}
      style={{ width: size, height: size }}
    >
      <Check size={size * 0.62} strokeWidth={3} />
    </button>
  )
}

export function SubjectBadge({ subjectId, short = false }) {
  const { subjectById } = useLookups()
  const s = subjectById.get(subjectId)
  if (!s) return <Pill>Sin asignatura</Pill>
  return <Pill tone={getColor(s.color).tone}>{short ? s.code || s.name : s.name}</Pill>
}

export function SubjectIcon({ subject, size = 40 }) {
  const c = getColor(subject?.color)
  const Icon = getIcon(subject?.icon)
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${c.gradient} text-white shadow-md`} style={{ width: size, height: size }}>
      <Icon size={Math.round(size * 0.45)} />
    </span>
  )
}

export function SubjectSelect({ value, onChange, allowEmpty = true, emptyLabel = 'Sin asignatura', className = '' }) {
  const { subjects } = useLookups()
  return (
    <Select value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)} className={className}>
      {allowEmpty && <option value="">{emptyLabel}</option>}
      {subjects.map((s) => (
        <option key={s.id} value={s.id}>{s.code ? `${s.code} · ` : ''}{s.name}</option>
      ))}
    </Select>
  )
}

export function TaskStatusPill({ status }) {
  const s = statusOf(status)
  return <Pill tone={s.tone}><StatusDot tone={s.tone} /> {s.label}</Pill>
}

export function PriorityPill({ priority }) {
  const p = priorityOf(priority)
  return <Pill tone={p.tone}>{p.label}</Pill>
}

/** Small orange "M" mark for tasks imported from Moodle. */
export function MoodleBadge({ task, onDark = false }) {
  if (task?.source !== 'moodle') return null
  return (
    <span
      title={`Importada de Moodle${task.external_course ? ` · ${task.external_course}` : ''}`}
      className={`inline-flex h-4 shrink-0 items-center rounded px-1 text-[9px] font-bold tracking-wide ${onDark ? 'bg-white/25 text-white' : 'bg-orange-100 text-orange-600'}`}
    >
      MOODLE
    </span>
  )
}

/** Thin progress bar. */
export function Bar({ value, color = '#6366f1', className = 'h-1.5' }) {
  const pct = Math.max(0, Math.min(1, value || 0)) * 100
  return (
    <div className={`overflow-hidden rounded-full bg-slate-100 ${className}`}>
      <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${pct}%`, background: color }} />
    </div>
  )
}
