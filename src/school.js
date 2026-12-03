// Timetable and grade calculations (shared by the "Horario y notas" page and the Dashboard).

export const DAYS = [
  { id: 1, short: 'L', abbr: 'Lun', label: 'Lunes' },
  { id: 2, short: 'M', abbr: 'Mar', label: 'Martes' },
  { id: 3, short: 'X', abbr: 'Mié', label: 'Miércoles' },
  { id: 4, short: 'J', abbr: 'Jue', label: 'Jueves' },
  { id: 5, short: 'V', abbr: 'Vie', label: 'Viernes' },
  { id: 6, short: 'S', abbr: 'Sáb', label: 'Sábado' },
  { id: 7, short: 'D', abbr: 'Dom', label: 'Domingo' },
]
export const dayOf = (id) => DAYS[(id - 1 + 7) % 7]

/** 'HH:MM' → minutes since midnight. */
export const toMin = (t) => {
  const [h, m] = String(t || '0:0').split(':').map(Number)
  return h * 60 + m
}
export const fromMin = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
/** 1 = Monday … 7 = Sunday (JS getDay() starts on Sunday). */
export const isoDay = (d = new Date()) => ((d.getDay() + 6) % 7) + 1

export const classesOn = (schedule, day) => schedule.filter((c) => c.day === day).sort((a, b) => a.start_time.localeCompare(b.start_time))

/** What's on now: the class in progress, the next one today, and if today is over, the first class of the next school day. */
export function classStatus(schedule, now = new Date()) {
  const day = isoDay(now)
  const minutes = now.getHours() * 60 + now.getMinutes()
  const today = classesOn(schedule, day)
  const current = today.find((c) => toMin(c.start_time) <= minutes && minutes < toMin(c.end_time)) || null
  const next = today.find((c) => toMin(c.start_time) > minutes) || null
  let nextDay = null
  if (!next) {
    for (let k = 1; k <= 7; k++) {
      const d = ((day - 1 + k) % 7) + 1
      const list = classesOn(schedule, d)
      if (list.length) {
        nextDay = { day: d, inDays: k, classes: list }
        break
      }
    }
  }
  return { day, minutes, today, current, next, nextDay }
}

/** Minutes until/since, as "25 min" or "1 h 10 min". */
export function span(min) {
  const h = Math.floor(min / 60)
  const m = min % 60
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`
}

// ——— Grades ———
export const TERMS = [
  { id: 1, short: '1ª', label: '1ª evaluación' },
  { id: 2, short: '2ª', label: '2ª evaluación' },
  { id: 3, short: '3ª', label: '3ª evaluación' },
]
export const PASS = 5

export const fmtGrade = (v, digits = 2) => (v == null ? '—' : (Math.round(v * 10 ** digits) / 10 ** digits).toLocaleString('es-ES', { maximumFractionDigits: digits }))
export const gradeTone = (v) => (v == null ? 'text-slate-400' : v >= PASS ? 'text-emerald-600' : 'text-rose-600')

/** The item's own grade, or the grade of the task it's linked to. */
export function effectiveGrade(item, taskById) {
  if (item.grade != null) return item.grade
  const t = item.task_id ? taskById.get(item.task_id) : null
  return t && t.grade != null ? t.grade : null
}

/**
 * Weighted result of one term.
 * If no weights are set, every item counts the same. If the weights don't add up to 100 they're used as proportions.
 *  - current: average of what's been graded so far
 *  - final:   the term's grade, once everything is graded
 *  - needed:  average you need in what's left to reach a 5 (≤ 0: already passed; > 10: can't be reached)
 */
export function termResult(items, taskById) {
  if (!items.length) return null
  const totalWeight = items.reduce((a, i) => a + (Number(i.weight) || 0), 0)
  const w = (i) => (totalWeight ? Number(i.weight) || 0 : 1)
  const W = totalWeight || items.length
  let gW = 0
  let gS = 0
  for (const i of items) {
    const g = effectiveGrade(i, taskById)
    if (g == null) continue
    gW += w(i)
    gS += w(i) * g
  }
  const rW = W - gW
  return {
    totalWeight,
    gradedShare: W ? gW / W : 0,
    current: gW ? gS / gW : null,
    final: rW <= 1e-9 && gW ? gS / W : null,
    needed: rW > 1e-9 ? (PASS * W - gS) / rW : null,
    remainingShare: W ? rW / W : 0,
  }
}

/** Per-term results of a subject and its average (the mean of the terms that have grades). */
export function subjectResult(items, taskById) {
  const terms = {}
  const values = []
  let complete = true
  for (const t of TERMS) {
    const r = termResult(items.filter((i) => i.term === t.id), taskById)
    terms[t.id] = r
    const v = r ? (r.final ?? r.current) : null
    if (v != null) values.push(v)
    if (!r || r.final == null) complete = false
  }
  return { terms, average: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null, complete }
}
