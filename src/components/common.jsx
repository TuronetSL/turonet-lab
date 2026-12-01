import { Pill, StatusDot } from './ui.jsx'
import { Select } from './kit.jsx'
import { getColor, getIcon } from '../icons.js'
import { priorityOf, statusOf, useLookups } from '../data.jsx'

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
