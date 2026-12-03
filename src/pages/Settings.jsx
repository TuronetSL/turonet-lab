import { useEffect, useRef, useState } from 'react'
import { Activity, AlertTriangle, Bot, CheckCircle2, ExternalLink, ShieldCheck, Smartphone, Database, Download, Eraser, FlaskConical, GraduationCap, Loader2, RefreshCw, Save, Send, Server, Upload, User, XCircle } from 'lucide-react'
import { GlassCard, PageTitle } from '../components/ui.jsx'
import { Button, Field, Input, Toggle, useConfirm, useToast } from '../components/kit.jsx'
import { SubjectSelect } from '../components/common.jsx'
import { api, useData, useProxmox } from '../data.jsx'

function timeAgo(iso) {
  if (!iso) return 'nunca'
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 1) return 'hace un momento'
  if (min < 60) return `hace ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `hace ${h} h`
  return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function TelegramSection() {
  const toast = useToast()
  const confirm = useConfirm()
  const [st, setSt] = useState(null)
  const [busy, setBusy] = useState('')

  const load = () => api('GET', '/telegram').then(setSt).catch((e) => setSt({ error: e.message }))
  useEffect(() => {
    load()
  }, [])
  // While a pairing code is active, check every 3 s whether you've sent it to the bot
  useEffect(() => {
    if (!st?.pairing || st.linked) return
    const id = setInterval(async () => {
      const s = await api('GET', '/telegram').catch(() => null)
      if (s) {
        setSt(s)
        if (s.linked) toast('Telegram vinculado')
      }
    }, 3000)
    return () => clearInterval(id)
  }, [st?.pairing, st?.linked]) // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (key, fn, okMsg) => {
    setBusy(key)
    try {
      const r = await fn()
      if (r && typeof r === 'object' && 'configured' in r) setSt(r)
      if (okMsg) toast(okMsg)
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setBusy('')
    }
  }
  const setPref = (patch) => run('prefs', () => api('PUT', '/telegram/prefs', patch))

  return (
    <Section icon={Send} title="Avisos por Telegram" text="Resumen diario, tareas nuevas de Moodle y alertas de tus máquinas en el móvil" delay={0.25}>
      {!st ? (
        <p className="text-[12px] text-slate-500">Cargando…</p>
      ) : !st.configured ? (
        <div className="space-y-3 text-[12px] text-slate-600">
          <div className="flex items-start gap-3 rounded-2xl bg-amber-50 px-4 py-3">
            <FlaskConical size={18} className="mt-0.5 text-amber-600" />
            <p><b className="text-slate-800">Sin configurar.</b> Necesitas crear tu bot (gratis, 2 minutos):</p>
          </div>
          <ol className="list-decimal space-y-1 pl-5">
            <li>En Telegram, abre <b>@BotFather</b> y envía <code className="rounded bg-slate-100 px-1">/newbot</code>.</li>
            <li>Ponle un nombre (p. ej. <i>Turonet Lab</i>) y un usuario que acabe en <code className="rounded bg-slate-100 px-1">bot</code>.</li>
            <li>BotFather te da un <b>token</b> (<code className="rounded bg-slate-100 px-1">123456:ABC…</code>). Ponlo en el <code className="rounded bg-slate-100 px-1">.env</code> como <code className="rounded bg-slate-100 px-1">TELEGRAM_BOT_TOKEN=…</code> y reinicia el servicio.</li>
            <li>Vuelve aquí para vincular tu chat.</li>
          </ol>
          <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">El token es como una contraseña del bot: se queda en el servidor y no llega al navegador.</p>
        </div>
      ) : !st.bot ? (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-[12px] text-rose-700">El token está puesto pero Telegram no lo acepta, o no hay conexión. Revisa <code>TELEGRAM_BOT_TOKEN</code> y los registros del servicio.</p>
      ) : !st.linked ? (
        <div className="space-y-3">
          <div className="flex items-start gap-3 rounded-2xl bg-indigo-50/70 px-4 py-3 text-[12px]">
            <Bot size={18} className="mt-0.5 text-indigo-500" />
            <p className="text-slate-600">Bot <b className="text-slate-800">@{st.bot.username}</b> listo. Falta vincular tu chat para que sepa a quién escribir (y no responda a nadie más).</p>
          </div>
          {st.pairing ? (
            <div className="rounded-2xl bg-slate-50 p-4 text-center">
              <p className="text-[12px] text-slate-500">Tu código (válido 10 minutos)</p>
              <p className="my-2 font-mono text-[32px] font-semibold tracking-[0.3em] text-slate-900">{st.pairing.code}</p>
              <a href={`https://t.me/${st.bot.username}?start=${st.pairing.code}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full bg-sky-500 px-4 py-2 text-[12px] font-semibold text-white hover:bg-sky-600">
                <Send size={14} /> Abrir Telegram y vincular
              </a>
              <p className="mt-3 text-[11px] text-slate-500">Pulsa <b>Iniciar</b> en el chat del bot. O envíale: <code className="rounded bg-white px-1">/vincular {st.pairing.code}</code></p>
              <p className="mt-1 flex items-center justify-center gap-1.5 text-[11px] text-indigo-500"><Loader2 size={12} className="animate-spin" /> Esperando…</p>
            </div>
          ) : (
            <Button variant="primary" icon={Send} onClick={() => run('pair', () => api('POST', '/telegram/pair'))} disabled={busy === 'pair'}>Vincular mi Telegram</Button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-[12px]">
            <CheckCircle2 size={18} className="text-emerald-600" />
            <p className="flex-1 text-slate-600"><b className="text-slate-800">Vinculado</b> con @{st.bot.username}. Prueba a escribirle <code className="rounded bg-white px-1">/hoy</code>.</p>
            <Button size="sm" onClick={() => run('test', () => api('POST', '/telegram/test'), 'Mensaje de prueba enviado')} disabled={!!busy}>Enviar prueba</Button>
          </div>
          <div className="space-y-3 rounded-2xl bg-slate-50 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Toggle size="sm" checked={st.prefs.daily} onChange={(v) => setPref({ daily: v })} label="Resumen diario de entregas y exámenes" />
              <span className="flex items-center gap-2 text-[12px] text-slate-500">
                a las
                <input type="time" value={st.prefs.dailyTime} onChange={(e) => setPref({ dailyTime: e.target.value })} className="rounded-lg border border-slate-200 bg-white/80 px-2 py-1 font-mono text-[12px] text-slate-800" disabled={!st.prefs.daily} />
              </span>
            </div>
            <div><Toggle size="sm" checked={st.prefs.moodle} onChange={(v) => setPref({ moodle: v })} label="Avisarme de tareas nuevas en Moodle" /></div>
            <div><Toggle size="sm" checked={st.prefs.vmAlerts} onChange={(v) => setPref({ vmAlerts: v })} label="Avisarme cuando se apague una máquina (o se pierda Proxmox)" /></div>
            {st.prefs.vmAlerts && (
              <div className="pl-11">
                <Toggle size="sm" checked={st.prefs.vmAlertsPanel !== false} onChange={(v) => setPref({ vmAlertsPanel: v })} label="Incluir también las que apago yo desde el panel" />
              </div>
            )}
            <div><Toggle size="sm" checked={st.prefs.monitors !== false} onChange={(v) => setPref({ monitors: v })} label="Avisarme cuando un servicio del monitor se caiga o se recupere" /></div>
            <div><Toggle size="sm" checked={st.prefs.netNew !== false} onChange={(v) => setPref({ netNew: v })} label="Avisarme cuando aparezca un equipo nuevo en mi red" /></div>
            <div><Toggle size="sm" checked={st.prefs.health !== false} onChange={(v) => setPref({ health: v })} label="Avisarme de discos llenos, RAM o CPU altas, reinicios de Proxmox y el certificado del panel" /></div>
            <div><Toggle size="sm" checked={st.prefs.tasks !== false} onChange={(v) => setPref({ tasks: v })} label="Avisarme cuando falle una copia de seguridad u otra tarea de Proxmox" /></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={Send} onClick={() => run('digest', () => api('POST', '/telegram/digest'), 'Resumen enviado')} disabled={!!busy}>Enviar el resumen ahora</Button>
            <Button
              size="sm"
              variant="ghost"
              className="!text-rose-600 hover:!bg-rose-50"
              onClick={async () => {
                if (await confirm({ title: '¿Desvincular Telegram?', message: 'Dejarás de recibir avisos y el bot no responderá a tus comandos hasta que lo vuelvas a vincular.', confirmText: 'Desvincular' })) run('unlink', () => api('POST', '/telegram/unlink'), 'Telegram desvinculado')
              }}
            >
              Desvincular
            </Button>
          </div>
          <p className="text-[11px] text-slate-500">Comandos: /hoy · /semana · /examenes · /maquinas · /alertas · /moodle · /ayuda</p>
        </div>
      )}
    </Section>
  )
}

const THRESHOLDS = [
  { key: 'diskPct', label: 'Disco lleno a partir de', unit: '%', min: 50, max: 99, help: 'Almacenamientos de Proxmox y discos de los contenedores' },
  { key: 'memPct', label: 'RAM alta a partir de', unit: '%', min: 50, max: 99, help: 'De todo el servidor' },
  { key: 'cpuPct', label: 'CPU alta a partir de', unit: '%', min: 50, max: 100, help: 'De todo el servidor' },
  { key: 'hotMinutes', label: 'RAM o CPU alta durante', unit: 'min', min: 2, max: 120, help: 'Para no avisar de picos cortos' },
]
const LEVEL_DOT = { ok: 'bg-emerald-500', warn: 'bg-amber-500', error: 'bg-rose-500' }

function HealthSection() {
  const toast = useToast()
  const [st, setSt] = useState(null)
  const [prefs, setPrefs] = useState(null)
  const [draft, setDraft] = useState({})
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api('GET', '/health').then(setSt).catch(() => setSt({ active: [], log: [], error: 'No disponible' }))
    api('GET', '/telegram').then((t) => setPrefs(t.prefs)).catch(() => {})
  }, [])
  const check = async () => {
    setBusy(true)
    try {
      setSt(await api('POST', '/health/check'))
      toast('Comprobado')
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const saveThreshold = async (key, raw) => {
    const t = THRESHOLDS.find((x) => x.key === key)
    const v = Math.round(Number(raw))
    if (!Number.isFinite(v) || v < t.min || v > t.max) {
      toast(`${t.label}: entre ${t.min} y ${t.max} ${t.unit}`, 'error')
      setDraft((d) => ({ ...d, [key]: undefined }))
      return
    }
    if (v === prefs[key]) return
    try {
      const r = await api('PUT', '/telegram/prefs', { [key]: v })
      setPrefs(r.prefs)
      setDraft((d) => ({ ...d, [key]: undefined }))
      toast('Umbral guardado')
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  return (
    <Section icon={Activity} title="Alertas del homelab" text="Discos casi llenos, RAM o CPU altas, reinicios de Proxmox, copias de seguridad fallidas y el certificado del panel" delay={0.22}>
      {!st ? (
        <p className="text-[12px] text-slate-500">Cargando…</p>
      ) : (
        <div className="space-y-4">
          {st.active.length === 0 ? (
            <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 px-4 py-3 text-[12px]">
              <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
              <p className="flex-1 text-slate-600"><b className="text-slate-800">Todo en orden.</b> {st.lastRun ? `Última comprobación ${timeAgo(st.lastRun)}.` : 'Aún no se ha comprobado.'}</p>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {st.active.map((a) => (
                <li key={a.key} className="flex items-center gap-3 rounded-2xl bg-amber-50 px-4 py-2.5 text-[12px]">
                  <AlertTriangle size={16} className="shrink-0 text-amber-600" />
                  <span className="flex-1 font-medium text-slate-800">{a.title}</span>
                  {a.since && <span className="text-[11px] text-slate-500">desde {timeAgo(a.since)}</span>}
                </li>
              ))}
            </ul>
          )}
          {st.error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-[12px] text-rose-700">No se pudo comprobar: {st.error}</p>}

          {prefs && (
            <div className="grid grid-cols-1 gap-3 rounded-2xl bg-slate-50 px-4 py-3 sm:grid-cols-2">
              {THRESHOLDS.map((t) => (
                <label key={t.key} className="block text-[12px]">
                  <span className="font-medium text-slate-700">{t.label}</span>
                  <span className="mt-1 flex items-center gap-2">
                    <input
                      type="number"
                      min={t.min}
                      max={t.max}
                      value={draft[t.key] ?? prefs[t.key]}
                      onChange={(e) => setDraft((d) => ({ ...d, [t.key]: e.target.value }))}
                      onBlur={(e) => saveThreshold(t.key, e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                      className="w-20 rounded-lg border border-slate-200 bg-white/80 px-2 py-1 font-mono text-[12px] text-slate-800"
                    />
                    <span className="text-slate-500">{t.unit}</span>
                  </span>
                  <span className="mt-0.5 block text-[11px] text-slate-400">{t.help}</span>
                </label>
              ))}
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-[12px] font-semibold text-slate-700">Últimos avisos</p>
              {st.log.length > 0 && (
                <button onClick={() => api('POST', '/health/clear-log').then(setSt)} className="text-[11px] text-slate-400 hover:text-slate-600">Vaciar</button>
              )}
            </div>
            {st.log.length === 0 ? (
              <p className="text-[12px] text-slate-500">Ninguno todavía.</p>
            ) : (
              <ul className="max-h-48 space-y-1 overflow-y-auto pr-1">
                {st.log.map((l, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-[12px]">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${LEVEL_DOT[l.level] || 'bg-slate-400'}`} />
                    <span className="flex-1 text-slate-700">{l.text}</span>
                    <span className="shrink-0 text-[11px] text-slate-400">{timeAgo(l.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" icon={busy ? Loader2 : RefreshCw} onClick={check} disabled={busy}>Comprobar ahora</Button>
            <p className="text-[11px] text-slate-500">Se comprueba solo cada 2 minutos. Los avisos llegan por Telegram si lo tienes vinculado.</p>
          </div>
        </div>
      )}
    </Section>
  )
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
          <div className={`rounded-2xl px-4 py-3 text-[12px] ${st.submissions?.configured ? (st.submissions.ok === false ? 'bg-rose-50' : 'bg-emerald-50') : 'bg-slate-50'}`}>
            <p className="mb-1 flex items-center gap-2 font-semibold text-slate-800">
              {st.submissions?.configured ? (st.submissions.ok === false ? <XCircle size={15} className="text-rose-600" /> : <CheckCircle2 size={15} className="text-emerald-600" />) : <GraduationCap size={15} className="text-slate-400" />}
              Detectar lo que ya has entregado
            </p>
            {st.submissions?.configured ? (
              <p className="text-slate-600">
                {st.submissions.ok === false
                  ? `Error: ${st.submissions.error}`
                  : 'Activado: en cada sincronización, las tareas y cuestionarios que ya has entregado en Moodle se marcan solos como entregados.'}
              </p>
            ) : (
              <div className="space-y-1 text-slate-600">
                <p>El calendario no dice si ya entregaste una tarea. Para que se marque sola, añade la clave de la app de Moodle:</p>
                <ol className="list-decimal space-y-0.5 pl-5">
                  <li>En Moodle: tu foto → <b>Preferencias</b> → <b>Claves de seguridad</b>.</li>
                  <li>Copia la <b>clave</b> de <i>Moodle mobile web service</i>. Si no aparece, inicia sesión una vez en la app de Moodle del móvil y vuelve a mirar.</li>
                  <li>Ponla en el <code className="rounded bg-white px-1">.env</code> como <code className="rounded bg-white px-1">MOODLE_WS_TOKEN=…</code> y reinicia.</li>
                </ol>
                <p className="text-[11px] text-slate-500">Mientras tanto, puedes marcar las tareas como hechas con el círculo ✓ o con el botón del bot.</p>
              </div>
            )}
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500">
            Se sincroniza sola cada hora. Lo que tenga "examen", "prueba" o "parcial" en el título entra como examen. Tus cambios (estado, tipo, título) no se pisan; si el profesor cambia una fecha en Moodle, se actualiza aquí.
          </p>
        </div>
      )}
    </Section>
  )
}

function MobileAppSection() {
  const toast = useToast()
  const [info, setInfo] = useState(undefined)
  const [canInstall, setCanInstall] = useState(!!window.__installPrompt)
  const [os, setOs] = useState(/iphone|ipad|ipod/i.test(navigator.userAgent) ? 'ios' : 'android')
  const secure = window.isSecureContext && location.protocol === 'https:'
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone

  useEffect(() => {
    fetch('/api/auth', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((r) => setInfo(r.https || null))
      .catch(() => setInfo(null))
    const on = () => setCanInstall(true)
    window.addEventListener('installable', on)
    return () => window.removeEventListener('installable', on)
  }, [])

  const httpsUrl = info ? `https://${location.hostname}:${info.port}` : ''
  const install = async () => {
    const p = window.__installPrompt
    if (!p) return
    p.prompt()
    const { outcome } = await p.userChoice
    window.__installPrompt = null
    setCanInstall(false)
    if (outcome === 'accepted') toast('Turonet Lab instalada')
  }

  const Step = ({ n, children }) => (
    <li className="flex gap-2.5">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[10px] font-bold text-indigo-600">{n}</span>
      <span className="min-w-0">{children}</span>
    </li>
  )

  return (
    <Section icon={Smartphone} title="App móvil" text="Instala el panel en el móvil con su icono y a pantalla completa (con WireGuard, también fuera de casa)" delay={0.3}>
      {info === undefined ? (
        <p className="text-[12px] text-slate-500">Cargando…</p>
      ) : installed ? (
        <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-[12px] font-medium text-emerald-700">
          <CheckCircle2 size={15} /> Estás usando la app instalada.
        </p>
      ) : secure ? (
        <div className="space-y-3 text-[12px] text-slate-600">
          <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 font-medium text-emerald-700">
            <ShieldCheck size={15} /> Conexión segura (HTTPS): ya puedes instalarla.
          </p>
          {canInstall ? (
            <Button variant="primary" icon={Download} onClick={install}>Instalar Turonet Lab</Button>
          ) : (
            <ul className="space-y-2">
              <Step n="1">
                {os === 'ios' ? <>En Safari pulsa <b>Compartir</b> (el cuadrado con la flecha).</> : <>Abre el menú <b>⋮</b> de Chrome.</>}
              </Step>
              <Step n="2">
                Elige <b>{os === 'ios' ? 'Añadir a pantalla de inicio' : 'Instalar aplicación'}</b> y confirma.
              </Step>
            </ul>
          )}
        </div>
      ) : !info ? (
        <div className="space-y-2 text-[12px] text-slate-600">
          <p>El móvil solo instala webs como app si van por <b>HTTPS</b>. Crea el certificado en el contenedor (una vez):</p>
          <Code>bash /opt/turonet-lab/deploy/make-cert.sh{'\n'}systemctl restart turonet-lab</Code>
        </div>
      ) : (
        <div className="space-y-4 text-[12px] text-slate-600">
          <div className="flex gap-1 rounded-xl bg-slate-100/80 p-1">
            {[
              ['android', 'Android'],
              ['ios', 'iPhone / iPad'],
            ].map(([id, label]) => (
              <button key={id} onClick={() => setOs(id)} className={`flex-1 rounded-lg py-1.5 text-[12px] font-semibold transition ${os === id ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500'}`}>
                {label}
              </button>
            ))}
          </div>
          <p>Hazlo <b>desde el móvil</b>. El panel usa un certificado de tu propia autoridad (“Turonet Lab CA”), así que primero el móvil tiene que confiar en ella:</p>
          <ol className="space-y-2.5">
            <Step n="1">
              Descarga el certificado:{' '}
              <a href="/turonet-ca.crt" className="font-semibold text-indigo-600 underline underline-offset-2">turonet-lab-ca.crt</a>
            </Step>
            {os === 'android' ? (
              <Step n="2">
                <b>Ajustes → Seguridad → Más ajustes de seguridad → Instalar desde almacenamiento → Certificado de CA</b> y elige el archivo
                (el nombre exacto del menú cambia según la marca; busca “certificado” en Ajustes).
              </Step>
            ) : (
              <>
                <Step n="2">Ábrelo en Safari y pulsa <b>Permitir</b>. Luego <b>Ajustes → Perfil descargado → Instalar</b>.</Step>
                <Step n="3">
                  <b>Ajustes → General → Información → Ajustes de confianza de certificados</b> y activa <b>Turonet Lab CA</b>.
                </Step>
              </>
            )}
            <Step n={os === 'android' ? '3' : '4'}>
              Abre la versión segura:{' '}
              <a href={httpsUrl} className="inline-flex items-center gap-1 break-all font-mono font-semibold text-indigo-600 underline underline-offset-2">
                {httpsUrl} <ExternalLink size={11} />
              </a>
            </Step>
            <Step n={os === 'android' ? '4' : '5'}>
              {os === 'ios' ? (
                <>En Safari: <b>Compartir → Añadir a pantalla de inicio</b>.</>
              ) : (
                <>En Chrome: menú <b>⋮ → Instalar aplicación</b> (o el aviso que aparece abajo).</>
              )}
            </Step>
          </ol>
          <p className="text-[11px] text-slate-400">
            Fuera de casa: conéctate a tu WireGuard y abre la app normalmente. Si accedes por otra IP o nombre, añádelos al certificado con{' '}
            <span className="font-mono">make-cert.sh &lt;ip&gt;</span> (la CA no cambia, no hay que reinstalarla).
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
          <Code>{`pveum role add TuronetLab -privs "VM.Audit VM.PowerMgmt Sys.Audit Datastore.Audit VM.Snapshot VM.Snapshot.Rollback"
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
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <HealthSection />
        <TelegramSection />
        <MoodleSection />
        <MobileAppSection />
      </div>
    </div>
  )
}
