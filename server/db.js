// SQLite database (built into Node 22.13+ as node:sqlite, so nothing to compile).
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export const DB_PATH = resolve(process.env.DB_PATH || 'data/turonet-lab.db')
mkdirSync(dirname(DB_PATH), { recursive: true })

export const db = new DatabaseSync(DB_PATH)
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;')

db.exec(`
CREATE TABLE IF NOT EXISTS subjects (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  code        TEXT,
  color       TEXT DEFAULT 'indigo',
  icon        TEXT DEFAULT 'book',
  teacher     TEXT,
  created_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS topics (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id  INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  position    INTEGER DEFAULT 0,
  done        INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tasks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id  INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  topic_id    INTEGER REFERENCES topics(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  type        TEXT DEFAULT 'practica',
  status      TEXT DEFAULT 'pendiente',
  priority    TEXT DEFAULT 'media',
  due_date    TEXT,
  grade       REAL,
  vmid        INTEGER,
  notes       TEXT,
  created_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS notes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id  INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  content     TEXT DEFAULT '',
  tags        TEXT DEFAULT '',
  vmid        INTEGER,
  pinned      INTEGER DEFAULT 0,
  created_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id  INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  started_at  TEXT NOT NULL,
  minutes     INTEGER NOT NULL,
  note        TEXT
);
CREATE TABLE IF NOT EXISTS vm_meta (
  vmid        INTEGER PRIMARY KEY,
  alias       TEXT,
  purpose     TEXT,
  subject_id  INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  notes       TEXT,
  favorite    INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE IF NOT EXISTS snippets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  category    TEXT DEFAULT 'linux',
  title       TEXT NOT NULL,
  command     TEXT NOT NULL,
  description TEXT,
  created_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS wol_devices (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  mac         TEXT NOT NULL,
  broadcast   TEXT DEFAULT '255.255.255.255',
  host        TEXT,
  created_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- Horario semanal de clases (day: 1 = lunes … 7 = domingo; horas 'HH:MM')
CREATE TABLE IF NOT EXISTS schedule (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id  INTEGER REFERENCES subjects(id) ON DELETE CASCADE,
  label       TEXT,
  day         INTEGER NOT NULL,
  start_time  TEXT NOT NULL,
  end_time    TEXT NOT NULL,
  room        TEXT,
  created_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- Elementos que cuentan para la nota de cada evaluación (examen 40 %, prácticas 30 %…)
CREATE TABLE IF NOT EXISTS grade_items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id  INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  term        INTEGER DEFAULT 1,
  name        TEXT NOT NULL,
  weight      REAL DEFAULT 0,
  grade       REAL,
  task_id     INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  created_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- Mapa de red editable. parent_id = a qué está conectado; device_id / vmid le dan el estado (encendido/apagado)
CREATE TABLE IF NOT EXISTS map_nodes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  label       TEXT NOT NULL,
  kind        TEXT DEFAULT 'unknown',
  ip          TEXT,
  parent_id   INTEGER REFERENCES map_nodes(id) ON DELETE SET NULL,
  device_id   INTEGER,
  vmid        INTEGER,
  link        TEXT DEFAULT 'cable',
  x           REAL,
  y           REAL,
  notes       TEXT,
  created_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- Equipos vistos en tu red (Herramientas → Inventario de red). Uno por MAC.
CREATE TABLE IF NOT EXISTS network_devices (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  mac         TEXT NOT NULL UNIQUE,
  ip          TEXT,
  hostname    TEXT,
  vendor      TEXT,
  name        TEXT,
  kind        TEXT,
  notes       TEXT,
  vmid        INTEGER,
  known       INTEGER DEFAULT 0,
  online      INTEGER DEFAULT 0,
  first_seen  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen   TEXT
);
-- Monitor de servicios: qué comprobar y su estado actual
CREATE TABLE IF NOT EXISTS monitors (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  type          TEXT NOT NULL,             -- http | tcp | ping | dns
  target        TEXT NOT NULL,             -- URL (http), equipo (tcp/ping) o servidor DNS (dns)
  port          INTEGER,
  query         TEXT,                      -- dns: nombre a consultar
  record_type   TEXT DEFAULT 'A',
  expected      TEXT,                      -- http: texto que debe aparecer · dns: valor esperado
  status_codes  TEXT DEFAULT '200-399',
  ignore_tls    INTEGER DEFAULT 1,
  interval_sec  INTEGER DEFAULT 60,
  timeout_ms    INTEGER DEFAULT 5000,
  retries       INTEGER DEFAULT 2,         -- fallos seguidos para darlo por caído
  notify        INTEGER DEFAULT 1,
  enabled       INTEGER DEFAULT 1,
  status        TEXT DEFAULT 'pending',    -- pending | up | down | paused
  fails         INTEGER DEFAULT 0,
  latency       INTEGER,
  last_error    TEXT,
  last_check    TEXT,
  last_change   TEXT,
  cert_expires  TEXT,
  cert_alerted  TEXT,
  created_at    TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
-- Cada comprobación (se guardan 30 días) y cada caída
CREATE TABLE IF NOT EXISTS monitor_checks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  monitor_id  INTEGER NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  ts          INTEGER NOT NULL,            -- segundos Unix
  ok          INTEGER NOT NULL,
  latency     INTEGER,
  error       TEXT
);
CREATE INDEX IF NOT EXISTS idx_monitor_checks ON monitor_checks(monitor_id, ts);
CREATE TABLE IF NOT EXISTS monitor_incidents (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  monitor_id  INTEGER NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
  started_at  TEXT NOT NULL,
  ended_at    TEXT,
  error       TEXT
);
`)

// Columns added after the first version (ALTER TABLE only if they're missing)
{
  const cols = db.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name)
  const add = (name, type) => !cols.includes(name) && db.exec(`ALTER TABLE tasks ADD COLUMN ${name} ${type}`)
  add('source', 'TEXT') //          'moodle' for imported tasks, NULL for your own
  add('external_id', 'TEXT') //     Moodle event UID
  add('external_due', 'TEXT') //    last due date Moodle gave us (to detect when a teacher changes it)
  add('external_course', 'TEXT') // Moodle course name (to map it to a subject)
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_external_id ON tasks(external_id) WHERE external_id IS NOT NULL')
}

/** Columns the API is allowed to write, per table. Anything else in a request is ignored. */
export const TABLES = {
  subjects: ['name', 'code', 'color', 'icon', 'teacher'],
  topics: ['subject_id', 'name', 'position', 'done'],
  tasks: ['subject_id', 'topic_id', 'title', 'type', 'status', 'priority', 'due_date', 'grade', 'vmid', 'notes'],
  notes: ['subject_id', 'title', 'content', 'tags', 'vmid', 'pinned', 'updated_at'],
  sessions: ['subject_id', 'started_at', 'minutes', 'note'],
  snippets: ['category', 'title', 'command', 'description'],
  wol_devices: ['name', 'mac', 'broadcast', 'host'],
  schedule: ['subject_id', 'label', 'day', 'start_time', 'end_time', 'room'],
  grade_items: ['subject_id', 'term', 'name', 'weight', 'grade', 'task_id'],
  map_nodes: ['label', 'kind', 'ip', 'parent_id', 'device_id', 'vmid', 'link', 'x', 'y', 'notes'],
}

export const MAP_KINDS = ['internet', 'router', 'switch', 'ap', 'firewall', 'proxmox', 'server', 'vm', 'pc', 'phone', 'tv', 'printer', 'iot', 'raspberry', 'unknown']
export const LINK_TYPES = ['cable', 'wifi', 'virtual']

const bad = (msg) => Object.assign(new Error(msg), { status: 400 })
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
const isNum = (v) => v === null || v === undefined || v === '' || Number.isFinite(Number(v))
/** Extra checks for tables whose rows the database alone can't validate. Gets the row as it will be saved. */
const VALIDATE = {
  map_nodes(r) {
    if (!String(r.label || '').trim()) throw bad('Ponle un nombre')
    if (r.kind != null && !MAP_KINDS.includes(r.kind)) throw bad('Tipo de equipo no válido')
    if (r.link != null && !LINK_TYPES.includes(r.link)) throw bad('Tipo de conexión no válido')
    if (r.ip && !/^[\w.:-]{1,253}$/.test(r.ip)) throw bad('IP o nombre no válido')
    if (r.parent_id != null && r.parent_id !== '') {
      const parent = Number(r.parent_id)
      if (!get('map_nodes', parent)) throw bad('El equipo al que lo conectas no existe')
      // Connecting a node to itself or to one of its own descendants would make a loop
      for (let p = parent, n = 0; p != null && n < 1000; p = get('map_nodes', p)?.parent_id, n++) {
        if (r.id != null && p === r.id) throw bad('No puedes conectarlo a sí mismo ni a un equipo que cuelga de él')
      }
    }
  },
  schedule(r) {
    if (!r.subject_id && !String(r.label || '').trim()) throw bad('Elige una asignatura o escribe un nombre')
    if (!(Number(r.day) >= 1 && Number(r.day) <= 7)) throw bad('Día no válido')
    if (!HHMM.test(r.start_time || '') || !HHMM.test(r.end_time || '')) throw bad('Hora no válida (HH:MM)')
    if (r.end_time <= r.start_time) throw bad('La hora de fin debe ser posterior a la de inicio')
  },
  grade_items(r) {
    if (!String(r.name || '').trim()) throw bad('Escribe qué se evalúa')
    if (!(Number(r.term) >= 1 && Number(r.term) <= 3)) throw bad('Evaluación no válida')
    if (!isNum(r.weight) || Number(r.weight) < 0 || Number(r.weight) > 100) throw bad('El peso va de 0 a 100 %')
    if (!isNum(r.grade) || (r.grade !== null && r.grade !== undefined && r.grade !== '' && (Number(r.grade) < 0 || Number(r.grade) > 10))) throw bad('La nota va de 0 a 10')
  },
}

const toSql = (v) => (typeof v === 'boolean' ? (v ? 1 : 0) : v === undefined || v === '' ? null : v)

export function list(table) {
  return db.prepare(`SELECT * FROM ${table} ORDER BY id DESC`).all()
}

export function get(table, id) {
  return db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id)
}

export function insert(table, body) {
  VALIDATE[table]?.(body)
  const cols = TABLES[table].filter((c) => body[c] !== undefined)
  if (!cols.length) throw Object.assign(new Error('Sin datos'), { status: 400 })
  const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`
  const { lastInsertRowid } = db.prepare(sql).run(...cols.map((c) => toSql(body[c])))
  return get(table, Number(lastInsertRowid))
}

export function update(table, id, body) {
  const cols = TABLES[table].filter((c) => body[c] !== undefined)
  if (table === 'notes' && !cols.includes('updated_at')) {
    cols.push('updated_at')
    body.updated_at = new Date().toISOString()
  }
  if (!cols.length) return get(table, id)
  if (VALIDATE[table]) {
    const current = get(table, id)
    if (!current) return null
    VALIDATE[table]({ ...current, ...Object.fromEntries(cols.map((c) => [c, body[c]])) })
  }
  db.prepare(`UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...cols.map((c) => toSql(body[c])), id)
  return get(table, id)
}

export function remove(table, id) {
  // A node of the network map that goes away leaves its children connected to its own parent
  if (table === 'map_nodes') db.prepare('UPDATE map_nodes SET parent_id = (SELECT parent_id FROM map_nodes WHERE id = ?) WHERE parent_id = ?').run(id, id)
  return db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id).changes > 0
}

export function upsertVmMeta(vmid, body) {
  const row = { alias: null, purpose: null, subject_id: null, notes: null, favorite: 0, ...db.prepare('SELECT * FROM vm_meta WHERE vmid = ?').get(vmid), ...body }
  db.prepare(
    `INSERT INTO vm_meta (vmid, alias, purpose, subject_id, notes, favorite) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(vmid) DO UPDATE SET alias = excluded.alias, purpose = excluded.purpose, subject_id = excluded.subject_id,
     notes = excluded.notes, favorite = excluded.favorite`,
  ).run(vmid, toSql(row.alias), toSql(row.purpose), toSql(row.subject_id), toSql(row.notes), toSql(row.favorite) ?? 0)
  return db.prepare('SELECT * FROM vm_meta WHERE vmid = ?').get(vmid)
}

export const DEFAULT_SETTINGS = { userName: '', weeklyGoalHours: '10', pomodoroMinutes: '25', breakMinutes: '5' }

export function getSettings() {
  const out = { ...DEFAULT_SETTINGS }
  for (const r of db.prepare('SELECT key, value FROM settings').all()) out[r.key] = r.value
  return out
}

export function setSettings(patch) {
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
  for (const [k, v] of Object.entries(patch)) if (k in DEFAULT_SETTINGS) stmt.run(k, String(v ?? ''))
  return getSettings()
}

export function snapshot() {
  return {
    subjects: list('subjects'),
    topics: db.prepare('SELECT * FROM topics ORDER BY subject_id, position, id').all(),
    tasks: list('tasks'),
    notes: list('notes'),
    sessions: db.prepare('SELECT * FROM sessions ORDER BY started_at DESC').all(),
    vm_meta: db.prepare('SELECT * FROM vm_meta').all(),
    snippets: list('snippets'),
    wol_devices: list('wol_devices'),
    network_devices: db.prepare('SELECT * FROM network_devices ORDER BY id').all(),
    monitors: db.prepare('SELECT * FROM monitors ORDER BY id').all(),
    schedule: db.prepare('SELECT * FROM schedule ORDER BY day, start_time, id').all(),
    grade_items: db.prepare('SELECT * FROM grade_items ORDER BY subject_id, term, id').all(),
    map_nodes: db.prepare('SELECT * FROM map_nodes ORDER BY id').all(),
    settings: getSettings(),
  }
}

/** Replaces everything with an exported backup (inside a transaction). */
export function restore(data) {
  // Keep the record of migrations already applied, so importing doesn't re-run them
  // (also Telegram link and Moodle course mapping: they belong to this server, not to the backup)
  const applied = db.prepare("SELECT key, value FROM settings WHERE key LIKE 'migration_%' OR key LIKE 'telegram%' OR key LIKE 'moodle%' OR key LIKE 'netscan%'").all()
  db.exec('BEGIN')
  try {
    db.exec('UPDATE map_nodes SET parent_id = NULL')
    for (const t of ['map_nodes', 'grade_items', 'schedule', 'sessions', 'notes', 'tasks', 'topics', 'vm_meta', 'subjects', 'settings', 'snippets', 'wol_devices', 'network_devices', 'monitors']) db.exec(`DELETE FROM ${t}`)
    const keep = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)')
    for (const m of applied) keep.run(m.key, m.value)
    const ins = (table, cols, rows) => {
      const stmt = db.prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
      for (const r of rows || []) stmt.run(...cols.map((c) => toSql(r[c])))
    }
    ins('subjects', ['id', ...TABLES.subjects, 'created_at'], data.subjects)
    ins('topics', ['id', ...TABLES.topics], data.topics)
    ins('tasks', ['id', ...TABLES.tasks, 'created_at', 'source', 'external_id', 'external_due', 'external_course'], data.tasks)
    ins('notes', ['id', ...TABLES.notes, 'created_at'], data.notes)
    ins('sessions', ['id', ...TABLES.sessions], data.sessions)
    ins('vm_meta', ['vmid', 'alias', 'purpose', 'subject_id', 'notes', 'favorite'], data.vm_meta)
    ins('snippets', ['id', ...TABLES.snippets, 'created_at'], data.snippets)
    ins('wol_devices', ['id', ...TABLES.wol_devices, 'created_at'], data.wol_devices)
    ins('schedule', ['id', ...TABLES.schedule, 'created_at'], data.schedule)
    ins('grade_items', ['id', ...TABLES.grade_items, 'created_at'], data.grade_items)
    ins('monitors', ['id', 'name', 'type', 'target', 'port', 'query', 'record_type', 'expected', 'status_codes', 'ignore_tls', 'interval_sec', 'timeout_ms', 'retries', 'notify', 'enabled', 'created_at'], data.monitors)
    ins('network_devices', ['id', 'mac', 'ip', 'hostname', 'vendor', 'name', 'kind', 'notes', 'vmid', 'known', 'online', 'first_seen', 'last_seen'], data.network_devices)
    // Map nodes go in without their connections first (a parent may come later in the list), then the connections
    ins('map_nodes', ['id', 'label', 'kind', 'ip', 'device_id', 'vmid', 'link', 'x', 'y', 'notes', 'created_at'], data.map_nodes)
    const setParent = db.prepare('UPDATE map_nodes SET parent_id = ? WHERE id = ?')
    for (const n of data.map_nodes || []) if (n.parent_id != null) setParent.run(n.parent_id, n.id)
    setSettings(data.settings || {})
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('seeded', '1')").run()
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

/** Deletes the example tasks, notes and study sessions (keeps subjects and topics). */
export function clearExamples() {
  db.exec('DELETE FROM sessions; DELETE FROM notes; DELETE FROM tasks; DELETE FROM vm_meta;')
}

// ——— First run: 1º ASIR modules with their topics, plus a few examples ———
const INGLES_TOPICS = [
  'Vocabulario técnico de informática y redes',
  'Comprensión de documentación técnica',
  'Emails y comunicación escrita profesional',
  'Soporte técnico y atención al cliente',
  'Presentaciones y reuniones en inglés',
  'CV, carta de presentación y entrevista de trabajo',
]
const SEED = [
  ['Implantación de Sistemas Operativos', 'ISO', 'indigo', 'monitor', ['Instalación de sistemas operativos', 'Usuarios, grupos y permisos', 'Sistemas de archivos', 'Procesos y servicios', 'Dominios y Active Directory', 'Scripts en Bash y PowerShell']],
  ['Planificación y Administración de Redes', 'PAR', 'sky', 'network', ['Modelos OSI y TCP/IP', 'Direccionamiento IPv4 y subnetting', 'Cableado estructurado', 'Switching y VLANs', 'Enrutamiento', 'IPv6']],
  ['Fundamentos de Hardware', 'FH', 'amber', 'cpu', ['Componentes del ordenador', 'Montaje y mantenimiento', 'Almacenamiento y RAID', 'Virtualización', 'Periféricos e impresoras']],
  ['Gestión de Bases de Datos', 'GBD', 'emerald', 'database', ['Modelo entidad-relación', 'Modelo relacional y normalización', 'SQL: DDL', 'SQL: DML y consultas', 'Vistas, usuarios y permisos']],
  ['Lenguajes de Marcas', 'LMSGI', 'rose', 'code', ['HTML y CSS', 'XML, DTD y XSD', 'XPath y XSLT', 'JSON']],
  ['Inglés profesional', 'IP', 'purple', 'languages', INGLES_TOPICS],
  ['Laboratorio de pruebas', 'LAB', 'slate', 'lab', []],
]

function seed() {
  if (db.prepare("SELECT value FROM settings WHERE key = 'seeded'").get()) return
  const day = 86400000
  const iso = (offsetDays) => new Date(Date.now() + offsetDays * day).toISOString().slice(0, 10)
  const subj = {}
  const insS = db.prepare('INSERT INTO subjects (name, code, color, icon) VALUES (?, ?, ?, ?)')
  const insT = db.prepare('INSERT INTO topics (subject_id, name, position, done) VALUES (?, ?, ?, ?)')
  for (const [name, code, color, icon, topics] of SEED) {
    const id = Number(insS.run(name, code, color, icon).lastInsertRowid)
    subj[code] = id
    topics.forEach((t, i) => insT.run(id, t, i, i < 2 ? 1 : 0))
  }
  const insTask = db.prepare('INSERT INTO tasks (subject_id, title, type, status, priority, due_date, grade, vmid, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  insTask.run(subj.PAR, 'Práctica: servidor DNS con BIND9', 'practica', 'en_curso', 'alta', iso(3), null, 100, 'Zona directa e inversa para turonet.local')
  insTask.run(subj.ISO, 'Examen tema 3: sistemas de archivos', 'examen', 'pendiente', 'alta', iso(6), null, null, null)
  insTask.run(subj.GBD, 'Ejercicios de normalización (1FN-3FN)', 'tarea', 'pendiente', 'media', iso(9), null, null, null)
  insTask.run(subj.ISO, 'Script de copias de seguridad en Bash', 'practica', 'calificada', 'media', iso(-10), 8.5, 102, null)
  insTask.run(subj.LMSGI, 'Validar XML con un XSD', 'tarea', 'entregada', 'baja', iso(-2), null, null, null)

  const insN = db.prepare('INSERT INTO notes (subject_id, title, content, tags, vmid, pinned) VALUES (?, ?, ?, ?, ?, ?)')
  insN.run(subj.PAR, 'Instalar BIND9 en Debian', [
    '# Servidor DNS con BIND9',
    '',
    'Instalar el paquete:',
    '',
    '```bash',
    'sudo apt update && sudo apt install bind9 bind9-utils',
    '```',
    '',
    '## Archivos importantes',
    '- `/etc/bind/named.conf.local` → declarar las zonas',
    '- `/etc/bind/db.turonet.local` → zona directa',
    '',
    'Comprobar la configuración antes de reiniciar:',
    '',
    '```bash',
    'sudo named-checkconf',
    'sudo named-checkzone turonet.local /etc/bind/db.turonet.local',
    'sudo systemctl restart bind9',
    '```',
  ].join('\n'), 'dns, debian, servicios', 100, 1)
  insN.run(subj.FH, 'Crear un contenedor LXC en Proxmox', [
    '# LXC en Proxmox',
    '',
    '1. Descargar plantilla: **local → CT Templates → Templates**',
    '2. Botón **Create CT**, elegir la plantilla Debian',
    '3. Red: `vmbr0`, IP estática o DHCP',
    '',
    'Desde la consola del nodo:',
    '',
    '```bash',
    'pct list',
    'pct start 200',
    'pct enter 200',
    '```',
  ].join('\n'), 'proxmox, lxc, virtualización', null, 0)

  const insSes = db.prepare('INSERT INTO sessions (subject_id, started_at, minutes, note) VALUES (?, ?, ?, ?)')
  const codes = Object.keys(subj)
  for (let d = 13; d >= 0; d--) {
    if (d % 3 === 1) continue
    const code = codes[(d * 7) % codes.length]
    const start = new Date(Date.now() - d * day)
    start.setHours(17 + (d % 3), 0, 0, 0)
    if (start.getTime() > Date.now()) start.setTime(Date.now() - 2 * 3600000)
    insSes.run(subj[code], start.toISOString(), [25, 50, 45, 30, 75][d % 5], null)
  }
  db.prepare("INSERT INTO settings (key, value) VALUES ('seeded', '1')").run()
}
seed()

// ——— Migraciones: cambios en los datos de quien ya tiene el panel instalado (cada una se ejecuta una sola vez) ———
function migrate(flag, fn) {
  if (db.prepare('SELECT value FROM settings WHERE key = ?').get(flag)) return
  fn()
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').run(flag, new Date().toISOString())
}

// 2026-12: añadir Inglés profesional si no existe ya (por siglas o por nombre)
migrate('migration_ingles_ip', () => {
  const exists = db.prepare("SELECT 1 FROM subjects WHERE upper(code) = 'IP' OR lower(name) LIKE '%ingl%'").get()
  if (exists) return
  const id = Number(db.prepare('INSERT INTO subjects (name, code, color, icon) VALUES (?, ?, ?, ?)').run('Inglés profesional', 'IP', 'purple', 'languages').lastInsertRowid)
  const ins = db.prepare('INSERT INTO topics (subject_id, name, position, done) VALUES (?, ?, ?, 0)')
  INGLES_TOPICS.forEach((t, i) => ins.run(id, t, i))
})

// 2026-12: añadir Laboratorio de pruebas (curso ASIR1-LAB de Moodle) si no existe ya
migrate('migration_laboratorio_lab', () => {
  const exists = db.prepare("SELECT 1 FROM subjects WHERE upper(code) = 'LAB' OR lower(name) LIKE '%laboratorio%'").get()
  if (exists) return
  db.prepare('INSERT INTO subjects (name, code, color, icon) VALUES (?, ?, ?, ?)').run('Laboratorio de pruebas', 'LAB', 'slate', 'lab')
})
