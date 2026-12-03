// Moodle → Turonet Lab: reads the calendar export (iCal URL) and turns due dates into tasks.
// Read-only: it never sends anything to Moodle. The URL is a private link, so it lives in .env.
import { db } from './db.js'

const SETTING = {
  map: 'moodleCourseMap', //       { "Nombre del curso": subjectId | null }
  courses: 'moodleCourses', //     courses seen in the last sync
  lastSync: 'moodleLastSync',
  lastResult: 'moodleLastResult',
}

// ——— iCal parsing ———
const unescapeText = (v) => v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1')

export function parseICS(text) {
  // Lines starting with a space/tab continue the previous one ("folding")
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n')
  const events = []
  let cur = null
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') cur = {}
    else if (line === 'END:VEVENT') {
      if (cur) events.push(cur)
      cur = null
    } else if (cur) {
      const i = line.indexOf(':')
      if (i < 0) continue
      const [name, ...params] = line.slice(0, i).split(';')
      cur[name.toUpperCase()] = { value: unescapeText(line.slice(i + 1)), params: params.join(';') }
    }
  }
  return events
}

/**
 * Due date as YYYY-MM-DD in the student's time zone (the container may run in UTC).
 * One minute is subtracted so a deadline "at 00:00 on the 7th" counts as the end of the 6th,
 * which is what teachers mean (and 23:59 stays on its own day).
 */
function dueDate(prop, timeZone) {
  if (!prop) return null
  const v = prop.value.trim()
  if (/^\d{8}$/.test(v)) return `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/)
  if (!m) return null
  const fmt = (d, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  if (!m[7]) {
    // Local "wall time" without zone: shift by one minute in that same clock
    const wall = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - 60000)
    return fmt(wall, 'UTC')
  }
  const instant = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - 60000)
  return fmt(instant, timeZone)
}

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

// Moodle adds words like "vence" or "cierra" to event names. "Abre" events are skipped:
// what matters is the deadline, not when an activity opens.
const SKIP = /(\b(abre|se abre|opens|apertura|comienza|empieza|debe calificarse|is due to be graded|para calificar)\s*$)|(^\s*(apertura|abre)\b)/i
const SUFFIX = /\s*(\(|-|:)?\s*(vence|vencimiento|esta pendiente|está pendiente|debe entregarse|fecha de entrega|cierra|se cierra|finaliza|termina|is due|closes|due)\s*\)?\s*$/i
const PREFIX = /^\s*(vencimiento|fecha de entrega|cierre|entrega)\s*(de|:)?\s*/i

function cleanTitle(summary) {
  return summary.replace(SUFFIX, '').replace(PREFIX, '').trim() || summary.trim()
}

function guessType(title) {
  const t = norm(title)
  if (/\b(examen|prueba|parcial|recuperacion|evaluacion final|control)\b/.test(t)) return 'examen'
  if (/\bpractica/.test(t)) return 'practica'
  if (/\bproyecto\b/.test(t)) return 'proyecto'
  return 'tarea'
}

/** Best-effort match between a Moodle course name and one of your subjects. */
export function autoMatch(course, subjects) {
  const c = norm(course)
  if (!c) return null
  // Course codes like "ASIR1-FFH", "ASIR1-PARE-2", "ASIR1-ISOII": compare each piece with the subject's code.
  // Exact piece first ("ISO"), then a piece that starts with it ("ISOII", "PARE"), then one that ends with it ("FFH").
  const tokens = c.split(/[^a-z0-9]+/).filter((t) => t.length >= 2 && !/^\d+$/.test(t))
  const withCode = subjects.filter((s) => norm(s.code).replace(/[^a-z0-9]/g, '').length >= 2)
  const code = (s) => norm(s.code).replace(/[^a-z0-9]/g, '')
  for (const test of [(t, k) => t === k, (t, k) => t.startsWith(k), (t, k) => t.endsWith(k)]) {
    const hits = withCode.filter((s) => tokens.some((t) => test(t, code(s))))
    if (hits.length) return hits.sort((a, b) => code(b).length - code(a).length)[0].id // longest code wins
  }
  for (const s of subjects) {
    const n = norm(s.name)
    if (n && (c.includes(n) || n.includes(c))) return s.id
  }
  // At least two meaningful words in common (e.g. "Sistemas Operativos")
  const words = (x) => new Set(norm(x).split(/[^a-z0-9]+/).filter((w) => w.length > 3))
  const cw = words(course)
  let best = null
  let bestScore = 1
  for (const s of subjects) {
    const score = [...words(s.name)].filter((w) => cw.has(w)).length
    if (score > bestScore) {
      best = s.id
      bestScore = score
    }
  }
  return best
}

// ——— Settings helpers (internal keys, not editable from the generic settings API) ———
const readJSON = (key, fallback) => {
  try {
    const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key)
    return r ? JSON.parse(r.value) : fallback
  } catch {
    return fallback
  }
}
const write = (key, value) =>
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, typeof value === 'string' ? value : JSON.stringify(value))

export function createMoodle(env = process.env) {
  const url = (env.MOODLE_ICAL_URL || '').trim()
  const timeZone = (env.MOODLE_TZ || 'Europe/Madrid').trim()
  const configured = /^https?:\/\//i.test(url)
  let running = null

  // ——— Optional: Moodle web services (the mobile app's API) to know what you've already submitted ———
  const wsToken = (env.MOODLE_WS_TOKEN || '').trim()
  const wsBase = (env.MOODLE_URL || (configured ? new URL(url).origin : '')).replace(/\/+$/, '')
  const wsConfigured = /^[a-f0-9]{32}$/i.test(wsToken) && !!wsBase
  let wsState = { ok: null, error: '', checkedAt: null }

  async function ws(wsfunction, params = {}) {
    const body = new URLSearchParams({ wstoken: wsToken, wsfunction, moodlewsrestformat: 'json' })
    for (const [k, v] of Object.entries(params)) body.append(k, String(v))
    const res = await fetch(`${wsBase}/webservice/rest/server.php`, { method: 'POST', body, signal: AbortSignal.timeout(20000) })
    const data = await res.json().catch(() => null)
    if (!data) throw new Error(`Moodle respondió ${res.status}`)
    if (data.exception || data.errorcode) {
      const msg = data.errorcode === 'invalidtoken' ? 'La clave de Moodle (MOODLE_WS_TOKEN) no es válida o ha caducado' : `Moodle: ${data.message || data.errorcode}`
      throw Object.assign(new Error(msg), { code: data.errorcode })
    }
    return data
  }

  /** Is this Moodle calendar event (assignment / quiz) already done by you? Returns true, false or null (unknown). */
  async function isSubmitted(eventId) {
    const cache = readJSON('moodleEventModules', {})
    let info = cache[eventId]
    if (!info) {
      const r = await ws('core_calendar_get_calendar_event_by_id', { eventid: eventId })
      info = { mod: r?.event?.modulename || '', instance: r?.event?.instance || 0 }
      cache[eventId] = info
      write('moodleEventModules', cache)
    }
    if (info.mod === 'assign' && info.instance) {
      const s = await ws('mod_assign_get_submission_status', { assignid: info.instance })
      const st = s?.lastattempt?.submission?.status || s?.lastattempt?.teamsubmission?.status
      return st === 'submitted'
    }
    if (info.mod === 'quiz' && info.instance) {
      const a = await ws('mod_quiz_get_user_attempts', { quizid: info.instance, status: 'finished' })
      return (a?.attempts || []).length > 0
    }
    return null // other activity types: we can't tell
  }

  /** Marks as "entregada" the Moodle tasks you've already submitted. Never un-marks anything. */
  async function syncSubmissions() {
    if (!wsConfigured) return { checked: 0, marked: 0 }
    const pending = db.prepare("SELECT id, external_id, title FROM tasks WHERE source = 'moodle' AND status IN ('pendiente', 'en_curso') AND external_id IS NOT NULL").all()
    const mark = db.prepare("UPDATE tasks SET status = 'entregada' WHERE id = ? AND status IN ('pendiente', 'en_curso')")
    let marked = 0
    const markedItems = []
    try {
      for (const t of pending) {
        const eventId = Number(String(t.external_id).split('@')[0])
        if (!Number.isInteger(eventId)) continue
        if (await isSubmitted(eventId)) {
          mark.run(t.id)
          marked++
          markedItems.push(t.title)
        }
      }
      wsState = { ok: true, error: '', checkedAt: new Date().toISOString() }
    } catch (e) {
      wsState = { ok: false, error: e.name === 'TimeoutError' ? 'Moodle no responde (tiempo agotado)' : e.message, checkedAt: new Date().toISOString() }
    }
    return { checked: pending.length, marked, markedItems }
  }

  function subjectFor(course, map, subjects) {
    if (Object.prototype.hasOwnProperty.call(map, course)) return map[course]
    return autoMatch(course, subjects)
  }

  async function fetchEvents() {
    const res = await fetch(url, { headers: { Accept: 'text/calendar, */*' }, signal: AbortSignal.timeout(20000) })
    if (!res.ok) throw new Error(`Moodle respondió ${res.status}. ¿La URL del calendario sigue siendo válida?`)
    const text = await res.text()
    if (!text.includes('BEGIN:VCALENDAR')) throw new Error('La URL no devuelve un calendario. Revisa MOODLE_ICAL_URL.')
    return parseICS(text)
  }

  async function doSync() {
    const startedAt = new Date().toISOString()
    try {
      const events = await fetchEvents()
      const subjects = db.prepare('SELECT id, name, code FROM subjects').all()
      const map = readJSON(SETTING.map, {})
      const findByUid = db.prepare('SELECT id, due_date, external_due, subject_id FROM tasks WHERE external_id = ?')
      const insert = db.prepare(
        `INSERT INTO tasks (subject_id, title, type, status, priority, due_date, notes, source, external_id, external_due, external_course)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'moodle', ?, ?, ?)`,
      )
      const today = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
      const updateDue = db.prepare('UPDATE tasks SET due_date = ?, external_due = ? WHERE id = ?')
      const updateSubject = db.prepare('UPDATE tasks SET subject_id = ?, external_course = ? WHERE id = ?')
      const result = { added: 0, updated: 0, unchanged: 0, skipped: 0, total: events.length }
      const newItems = [] // for notifications (Telegram)
      const codeOf = new Map(subjects.map((s) => [s.id, s.code]))
      const courses = new Set()

      db.exec('BEGIN')
      try {
        for (const ev of events) {
          const uid = ev.UID?.value?.trim()
          const summary = ev.SUMMARY?.value?.trim() || ''
          const due = dueDate(ev.DTSTART, timeZone)
          if (!uid || !summary || !due || SKIP.test(summary)) {
            result.skipped++
            continue
          }
          const course = (ev.CATEGORIES?.value || '').split(',')[0].trim()
          if (course) courses.add(course)
          const subjectId = course ? subjectFor(course, map, subjects) : null
          const existing = findByUid.get(uid)

          if (!existing) {
            const title = cleanTitle(summary)
            const type = guessType(title)
            const description = (ev.DESCRIPTION?.value || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600)
            // Already past when first imported: most likely done, so don't flood the panel with "overdue" tasks
            const past = due < today
            const notes = [
              `Importado de Moodle${course ? ` · ${course}` : ''}`,
              past ? 'Ya había vencido al importarla: se marcó como entregada. Cámbiala si no es así.' : '',
              description,
            ].filter(Boolean).join('\n\n')
            insert.run(subjectId, title, type, past ? 'entregada' : 'pendiente', type === 'examen' ? 'alta' : 'media', due, notes, uid, due, course || null)
            result.added++
            newItems.push({ title, due, type, past, code: codeOf.get(subjectId) || null })
            continue
          }
          let changed = false
          // The teacher moved the deadline: follow Moodle (but not if you moved it yourself in the panel)
          if (existing.external_due !== due) {
            const youMovedIt = existing.external_due && existing.due_date !== existing.external_due
            updateDue.run(youMovedIt ? existing.due_date : due, due, existing.id)
            changed = !youMovedIt
          }
          if (existing.subject_id == null && subjectId != null) {
            updateSubject.run(subjectId, course || null, existing.id)
            changed = true
          }
          changed ? result.updated++ : result.unchanged++
        }
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }

      const subs = await syncSubmissions()
      result.submitted = subs.marked
      write(SETTING.courses, [...courses].sort())
      write(SETTING.lastSync, startedAt)
      write(SETTING.lastResult, { ok: true, ...result })
      return { ok: true, ...result, newItems, submittedItems: subs.markedItems || [] }
    } catch (e) {
      const message = e.name === 'TimeoutError' ? 'Moodle no responde (tiempo agotado)' : e.message
      write(SETTING.lastSync, startedAt)
      write(SETTING.lastResult, { ok: false, error: message })
      throw Object.assign(new Error(message), { status: 502 })
    }
  }

  return {
    configured,
    async sync() {
      if (!configured) throw Object.assign(new Error('Falta MOODLE_ICAL_URL en el archivo .env'), { status: 400 })
      // If a sync is already running, wait for it instead of starting another one
      running ||= doSync().finally(() => (running = null))
      return running
    },
    status() {
      const subjects = db.prepare('SELECT id, name, code FROM subjects').all()
      const map = readJSON(SETTING.map, {})
      const courses = readJSON(SETTING.courses, [])
      const counts = Object.fromEntries(db.prepare("SELECT external_course c, count(*) n FROM tasks WHERE source = 'moodle' GROUP BY external_course").all().map((r) => [r.c, r.n]))
      return {
        configured,
        host: configured ? new URL(url).host : null, // never the full URL: it contains your private token
        timeZone,
        lastSync: readJSON(SETTING.lastSync, null) || db.prepare('SELECT value FROM settings WHERE key = ?').get(SETTING.lastSync)?.value || null,
        lastResult: readJSON(SETTING.lastResult, null),
        imported: db.prepare("SELECT count(*) n FROM tasks WHERE source = 'moodle'").get().n,
        submissions: { configured: wsConfigured, ...wsState },
        courses: courses.map((name) => {
          const manual = Object.prototype.hasOwnProperty.call(map, name)
          return { name, subject_id: manual ? map[name] : autoMatch(name, subjects), auto: !manual, tasks: counts[name] || 0 }
        }),
      }
    },
    /** Assign a Moodle course to a subject; also re-labels the tasks already imported from it. */
    setCourseSubject(course, subjectId) {
      const map = readJSON(SETTING.map, {})
      map[course] = subjectId ?? null
      write(SETTING.map, map)
      db.prepare("UPDATE tasks SET subject_id = ? WHERE source = 'moodle' AND external_course = ?").run(subjectId ?? null, course)
    },
  }
}
