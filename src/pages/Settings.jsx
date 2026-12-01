import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Database, Download, Eraser, FlaskConical, GraduationCap, RefreshCw, Save, Server, Upload, User, XCircle } from 'lucide-react'
import { GlassCard, PageTitle } from '../components/ui.jsx'
import { Button, Field, Input, useConfirm, useToast } from '../components/kit.jsx'
import { SubjectSelect } from '../components/common.jsx'
import { useData, useProxmox } from '../data.jsx'

function timeAgo(iso) {
  if (!iso) return 'nunca'
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'hace un momento'
  if (min < 60) return `hace ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `hace ${h} h`
  return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function MoodleSection() {
  const { moodleStatus, moodleSync, moodleSetCourse } = useData()
  const toast = useToast()
  const [st, setSt] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    moodleStatus().then(setSt).catch((e) => setSt({ error: e.message }))
  }, [moodleStatus])

  const sync = async () => {
    setBusy(true)
    try {
      const r = await moodleSync()
      setSt(r.status)
      const { added, updated } = r.result
      toast(added || updated ? `Moodle: ${added} nuevas, ${updated} actualizadas` : 'Moodle: todo al día', added || updated ? 'success' : 'info')
    } catch (e) {
      toast(e.message, 'error')
      moodleStatus().then(setSt).catch(() => {})
    } finally {
      setBusy(false)
    }
  }
  const setCourse = async (course, subjectId) => {
    try {
      setSt(await moodleSetCourse(course, subjectId))
      toast(`${course} asignado`)
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  const last = st?.lastResult
  return (
    <Section icon={GraduationCap} title="Moodle del instituto" text="Importa automáticamente tus tareas y exámenes desde el calendario de Moodle" delay={0.2}>
      {!st ? (
        <p className="text-[12px] text-slate-500">Cargando…</p>
      ) : !st.configured ? (
        <div className="space-y-3 text-[12px] text-slate-600">
          <div className="flex items-start gap-3 rounded-2xl bg-amber-50 px-4 py-3">
            <FlaskConical size={18} className="mt-0.5 text-amber-600" />
            <p><b className="text-slate-800">Sin configurar.</b> Falta la URL del calendario de Moodle en el archivo <code className="rounded bg-slate-100 px-1">.env</code> del servidor.</p>
          </div>
          <ol className="list-decimal space-y-1 pl-5">
            <li>En Moodle: <b>Calendario → Importar o exportar calendarios → Exportar calendario</b>.</li>
            <li>Elige <b>Todos los eventos</b> e <b>Intervalo personalizado</b>, y pulsa <b>Obtener URL del calendario</b>.</li>
            <li>Pégala en el <code className="rounded bg-slate-100 px-1">.env</code> como <code className="rounded bg-slate-100 px-1">MOODLE_ICAL_URL=…</code> y reinicia el servicio.</li>
          </ol>
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">La URL lleva un código privado: trátala como una contraseña. Se queda en el servidor y nunca llega al navegador.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className={`flex flex-wrap items-start gap-3 rounded-2xl px-4 py-3 ${last && !last.ok ? 'bg-rose-50' : 'bg-emerald-50'}`}>
            {last && !last.ok ? <XCircle size={18} className="mt-0.5 text-rose-600" /> : <CheckCircle2 size={18} className="mt-0.5 text-emerald-600" />}
            <div className="flex-1 text-[12px]">
              <p className="font-semibold text-slate-800">Conectado a {st.host}</p>
              <p className="text-slate-600">
                {last && !last.ok
                  ? `Error en la última sincronización: ${last.error}`
                  : `Última sincronización: ${timeAgo(st.lastSync)} · ${st.imported} tareas importadas${last ? ` · ${last.total} eventos en el calendario` : ''}`}
              </p>
            </div>
            <Button size="sm" icon={RefreshCw} onClick={sync} disabled={busy}>{busy ? 'Sincronizando…' : 'Sincronizar ahora'}</Button>
          </div>

          {st.courses.length > 0 && (
            <div>
              <p className="mb-2 text-[12px] font-semibold text-slate-700">Cursos de Moodle → tus asignaturas</p>
              <ul className="space-y-1.5">
                {st.courses.map((c) => (
                  <li key={c.name} className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-[12px] font-semibold text-slate-800">{c.name}</span>
                      <span className="text-[11px] text-slate-500">{c.tasks} tarea{c.tasks === 1 ? '' : 's'} · {c.auto ? (c.subject_id ? 'asignado automáticamente' : 'sin asignar') : 'asignado por ti'}</span>
                    </span>
                    <SubjectSelect value={c.subject_id} onChange={(v) => setCourse(c.name, v)} emptyLabel="Ninguna" className="w-56" />
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-[11px] leading-relaxed text-slate-500">
            Se sincroniza sola cada hora. Lo que tenga "examen", "prueba" o "parcial" en el título entra como examen. Tus cambios (estado, tipo, título) no se pisan; si el profesor cambia una fecha en Moodle, se actualiza aquí.
          </p>
        </div>
      )}
    </Section>
  )
}

function Section({ icon: Icon, title, text, children, delay }) {
  return (
    <GlassCard delay={delay} hover={false} className="p-6">
      <div className="mb-5 flex items-start gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-500"><Icon size={16} /></span>
        <div>
          <h3 className="text-[14px] font-semibold text-slate-900">{title}</h3>
          <p className="text-[12px] text-slate-500">{text}</p>
        </div>
      </div>
      {children}
    </GlassCard>
  )
}

const Code = ({ children }) => <pre className="overflow-x-auto rounded-xl bg-[#141b4a] px-4 py-3 font-mono text-[11px] leading-relaxed text-indigo-50">{children}</pre>

export default function Settings() {
  const { data, saveSettings, importBackup, clearExamples } = useData()
  const { status, checkStatus, refresh, nodes } = useProxmox()
  const toast = useToast()
  const confirm = useConfirm()
  const [f, setF] = useState(data.settings)
  const [testing, setTesting] = useState(false)
  const fileRef = useRef(null)
  useEffect(() => setF(data.settings), [data.settings])
  const dirty = ['userName', 'weeklyGoalHours', 'pomodoroMinutes', 'breakMinutes'].some((k) => String(f[k] ?? '') !== String(data.settings[k] ?? ''))

  const save = async () => {
    for (const k of ['weeklyGoalHours', 'pomodoroMinutes', 'breakMinutes']) {
      const n = Number(f[k])
      if (!(n > 0 && n < 1000)) return toast('Revisa los números: deben ser mayores que 0', 'error')
    }
    await saveSettings({ userName: (f.userName || '').trim(), weeklyGoalHours: f.weeklyGoalHours, pomodoroMinutes: f.pomodoroMinutes, breakMinutes: f.breakMinutes })
    toast('Ajustes guardados')
  }
  const test = async () => {
    setTesting(true)
    await checkStatus()
    await refresh()
    setTesting(false)
  }
  const importFile = async (file) => {
    if (!file) return
    try {
      const json = JSON.parse(await file.text())
      if (!(await confirm({ title: '¿Importar copia?', message: `Se reemplazarán asignaturas, tareas, apuntes y sesiones por los del archivo “${file.name}”.`, confirmText: 'Importar', danger: false }))) return
      await importBackup(json)
      toast('Copia importada')
    } catch (e) {
      toast(e instanceof SyntaxError ? 'El archivo no es un JSON válido' : e.message, 'error')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const demo = status?.mode === 'demo'
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle accent="ajustes" subtitle="Conexión con Proxmox, tu perfil, el temporizador y las copias de seguridad">Tus</PageTitle>
        <Button variant="primary" icon={Save} onClick={save} disabled={!dirty}>{dirty ? 'Guardar cambios' : 'Todo guardado'}</Button>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Section icon={Server} title="Conexión con Proxmox" text="El servidor de Turonet Lab habla con la API de Proxmox usando un token" delay={0.05}>
          <div className={`mb-4 flex items-start gap-3 rounded-2xl px-4 py-3 ${demo ? 'bg-amber-50' : status?.connected ? 'bg-emerald-50' : 'bg-rose-50'}`}>
            {demo ? <FlaskConical size={18} className="mt-0.5 text-amber-600" /> : status?.connected ? <CheckCircle2 size={18} className="mt-0.5 text-emerald-600" /> : <XCircle size={18} className="mt-0.5 text-rose-600" />}
            <div className="flex-1 text-[12px]">
              <p className="font-semibold text-slate-800">{demo ? 'Modo demo' : status?.connected ? 'Conectado' : 'Sin conexión'}</p>
              <p className="text-slate-600">
                {demo ? 'No hay token en el archivo .env, así que ves máquinas de ejemplo.' : status?.connected ? `${status.url} · Proxmox VE ${status.version} · ${nodes.length} nodo${nodes.length === 1 ? '' : 's'}` : status?.error}
              </p>
            </div>
            <Button size="sm" icon={RefreshCw} onClick={test} disabled={testing}>{testing ? 'Probando…' : 'Probar'}</Button>
          </div>
          <p className="mb-2 text-[12px] font-semibold text-slate-700">Cómo conectarlo (resumen, la guía completa está en README.md):</p>
          <ol className="mb-3 list-decimal space-y-1 pl-5 text-[12px] text-slate-600">
            <li>En la consola de tu nodo Proxmox (Shell), crea un usuario, un rol y un token:</li>
          </ol>
          <Code>{`pveum role add TuronetLab -privs "VM.Audit VM.PowerMgmt Sys.Audit Datastore.Audit"
pveum user add turonetlab@pve --comment "Panel Turonet Lab"
pveum acl modify / -user turonetlab@pve -role TuronetLab
pveum user token add turonetlab@pve panel --privsep 1
pveum acl modify / -token 'turonetlab@pve!panel' -role TuronetLab`}</Code>
          <ol start={2} className="mt-3 list-decimal space-y-1 pl-5 text-[12px] text-slate-600">
            <li>Copia el <b>secret</b> que muestra el último comando (solo se ve una vez).</li>
            <li>En la carpeta del proyecto, copia <code className="rounded bg-slate-100 px-1">.env.example</code> como <code className="rounded bg-slate-100 px-1">.env</code> y rellena <code className="rounded bg-slate-100 px-1">PROXMOX_URL</code> y <code className="rounded bg-slate-100 px-1">PROXMOX_TOKEN_SECRET</code>.</li>
            <li>Reinicia el servidor (<code className="rounded bg-slate-100 px-1">npm run dev</code>) y pulsa <b>Probar</b>.</li>
          </ol>
          <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">El token se queda en el servidor: nunca llega al navegador. Para ver la IP de las VMs, instala <code>qemu-guest-agent</code> dentro de cada una.</p>
        </Section>

        <div className="space-y-5">
          <Section icon={User} title="Perfil y temporizador" text="Se guarda en la base de datos del servidor" delay={0.1}>
            <form onSubmit={(e) => { e.preventDefault(); save() }} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Tu nombre" className="sm:col-span-2"><Input value={f.userName || ''} onChange={(e) => setF({ ...f, userName: e.target.value })} placeholder="Para el saludo del Dashboard" /></Field>
              <Field label="Objetivo de estudio semanal (horas)"><Input type="number" min="1" value={f.weeklyGoalHours} onChange={(e) => setF({ ...f, weeklyGoalHours: e.target.value })} /></Field>
              <Field label="Pomodoro (minutos)"><Input type="number" min="1" value={f.pomodoroMinutes} onChange={(e) => setF({ ...f, pomodoroMinutes: e.target.value })} /></Field>
              <Field label="Descanso (minutos)"><Input type="number" min="1" value={f.breakMinutes} onChange={(e) => setF({ ...f, breakMinutes: e.target.value })} /></Field>
              <button type="submit" className="hidden" />
            </form>
          </Section>

          <Section icon={Database} title="Datos" text="SQLite en data/turonet-lab.db, dentro de la carpeta del proyecto" delay={0.15}>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3">
                <div><p className="text-[13px] font-medium text-slate-800">Exportar copia de seguridad</p><p className="text-[11px] text-slate-500">{data.subjects.length} asignaturas · {data.tasks.length} tareas · {data.notes.length} apuntes · {data.sessions.length} sesiones</p></div>
                <Button icon={Download} onClick={() => { window.location.href = '/api/export' }}>Descargar .json</Button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3">
                <div><p className="text-[13px] font-medium text-slate-800">Importar copia</p><p className="text-[11px] text-slate-500">Reemplaza los datos actuales</p></div>
                <Button icon={Upload} onClick={() => fileRef.current?.click()}>Elegir archivo</Button>
                <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => importFile(e.target.files?.[0])} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50/70 px-4 py-3">
                <div><p className="text-[13px] font-medium text-slate-800">Borrar datos de ejemplo</p><p className="text-[11px] text-slate-500">Elimina tareas, apuntes, sesiones y notas de máquinas. Mantiene asignaturas y temas.</p></div>
                <Button
                  icon={Eraser}
                  onClick={async () => {
                    if (await confirm({ title: '¿Empezar con tus propios datos?', message: 'Se borrarán todas las tareas, apuntes, sesiones de estudio y notas de máquinas. Las asignaturas y temas se quedan. No se puede deshacer.', confirmText: 'Borrar' })) {
                      await clearExamples()
                      toast('Listo: ya puedes meter tus datos')
                    }
                  }}
                >
                  Borrar
                </Button>
              </div>
            </div>
          </Section>
        </div>
      </div>
      <MoodleSection />
    </div>
  )
}
