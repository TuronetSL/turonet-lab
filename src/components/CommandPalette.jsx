import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight, CalendarClock, Copy, CornerDownLeft, GraduationCap, HeartPulse, ListTodo, LogOut, Moon, NotebookPen, Play, Plus, Power, PowerOff,
  Radar, RotateCcw, ScanSearch, Search, Server, Terminal, Timer, Zap,
} from 'lucide-react'
import { NAV } from './Sidebar.jsx'
import { TOOLS } from '../tools.js'
import { useNav } from '../nav.jsx'
import { api, dueLabel, useData, useLookups, useProxmox } from '../data.jsx'
import { useTimer } from '../timer.jsx'
import { useAuth } from '../auth.jsx'
import { useToast } from './kit.jsx'
import { usePowerAction } from '../pages/Machines.jsx'
import { BUILTIN } from '../lib/cheatsheets.js'
import { classesOn, dayOf, isoDay, toMin } from '../school.js'

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// "encender pfsense", "apaga win11", "ping 192.168.19.1"… (accents and case don't matter)
const POWER_VERBS = [
  { re: /^(encender|enciende|arrancar|arranca|iniciar|inicia|start)(?:\s+(.*))?$/, action: 'start' },
  { re: /^(apagar|apaga|parar|shutdown|stop)(?:\s+(.*))?$/, action: 'shutdown' },
  { re: /^(reiniciar|reinicia|reboot|restart)(?:\s+(.*))?$/, action: 'reboot' },
]
const DIAG_VERBS = [
  { re: /^(ping)\s+(\S+)$/, tab: 'ping', label: (h) => `Hacer ping a ${h}` },
  { re: /^(puertos|ports|nmap|escanear)\s+(\S+)$/, tab: 'ports', label: (h) => `Escanear los puertos de ${h}` },
  { re: /^(dns|nslookup|dig)\s+(\S+)$/, tab: 'dns', label: (h) => `Consulta DNS de ${h}` },
  { re: /^(traceroute|tracert|trace|ruta)\s+(\S+)$/, tab: 'trace', label: (h) => `Traceroute a ${h}` },
]
const IP_RE = /^\d{1,3}(\.\d{1,3}){3}$/
const POWER_TEXT = { start: { label: 'Encender', icon: Power }, shutdown: { label: 'Apagar', icon: PowerOff }, reboot: { label: 'Reiniciar', icon: RotateCcw } }

const GROUP_ORDER = ['Acciones', 'Máquinas', 'Páginas', 'Tareas', 'Apuntes', 'Asignaturas', 'Clases', 'Red', 'Servicios', 'Comandos']
const PER_GROUP = { Acciones: 8, Máquinas: 6, Comandos: 5 }

/** Every query word has to appear somewhere; a match at the start of the title ranks first. */
function score(item, words, full) {
  const hay = item._hay
  if (!words.every((w) => hay.includes(w))) return 0
  const t = norm(item.title)
  return t.startsWith(full) ? 3 : t.includes(full) ? 2 : 1
}

/** The next time a subject is taught, from the timetable: "hoy 12:40", "mañana 08:30", "el lunes 10:20". */
function nextClass(schedule, subjectId, now = new Date()) {
  const day = isoDay(now)
  const mins = now.getHours() * 60 + now.getMinutes()
  for (let k = 0; k < 8; k++) {
    const d = ((day - 1 + k) % 7) + 1
    const c = classesOn(schedule, d).find((x) => x.subject_id === subjectId && (k > 0 || toMin(x.end_time) > mins))
    if (c) {
      const live = k === 0 && toMin(c.start_time) <= mins
      const when = live ? 'ahora' : k === 0 ? `hoy a las ${c.start_time}` : k === 1 ? `mañana a las ${c.start_time}` : `el ${dayOf(d).label.toLowerCase()} a las ${c.start_time}`
      return { c, when, live }
    }
  }
  return null
}

export default function CommandPalette({ open, onClose }) {
  const { data } = useData()
  const { vms } = useProxmox()
  const { vmMeta, subjects } = useLookups()
  const { navigate } = useNav()
  const timer = useTimer()
  const { required, logout } = useAuth()
  const toast = useToast()
  const powerAction = usePowerAction()
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const [devices, setDevices] = useState([])
  const [monitors, setMonitors] = useState([])
  const inputRef = useRef(null)
  const listRef = useRef(null)

  // Network devices and services are loaded when the palette opens (they aren't in the main data)
  useEffect(() => {
    if (!open) return
    setQ('')
    setActive(0)
    setTimeout(() => inputRef.current?.focus(), 30)
    api('GET', '/netscan').then((s) => setDevices(s.devices || [])).catch(() => {})
    api('GET', '/monitors').then((m) => setMonitors(Array.isArray(m) ? m : m.monitors || [])).catch(() => {})
  }, [open])

  const go = (page, params) => () => navigate(page, params)

  // ——— Everything that can be found, built once per data change ———
  const index = useMemo(() => {
    if (!data) return []
    const items = []
    const add = (it) => items.push({ ...it, _hay: norm(`${it.title} ${it.sub || ''} ${it.keywords || ''}`) })

    // Quick actions
    add({ group: 'Acciones', icon: Plus, title: 'Nueva tarea', keywords: 'crear añadir examen practica entrega', run: go('tareas', { create: true }) })
    add({ group: 'Acciones', icon: Plus, title: 'Nuevo apunte', keywords: 'crear añadir nota escribir', run: go('apuntes', { create: true }) })
    add({
      group: 'Acciones', icon: Timer, title: timer.status === 'running' ? 'Ver el temporizador de estudio' : 'Empezar a estudiar', keywords: 'pomodoro estudio temporizador cronometro',
      run: () => { if (timer.status !== 'running') timer.start(); navigate('estudio') },
    })
    add({
      group: 'Acciones', icon: ScanSearch, title: 'Escanear la red ahora', keywords: 'inventario equipos dispositivos red escaneo',
      run: async () => {
        toast('Escaneando la red…', 'info')
        try {
          const r = await api('POST', '/netscan/scan')
          toast(`${r.result.online} equipos conectados${r.result.newDevices ? ` · ${r.result.newDevices} nuevos` : ''}`)
        } catch (e) {
          toast(e.message, 'error')
        }
      },
    })
    add({ group: 'Acciones', icon: Moon, title: 'Cambiar entre tema claro y oscuro', keywords: 'modo oscuro claro dark light tema', run: () => window.dispatchEvent(new Event('toggle-theme')) })
    add({ group: 'Acciones', icon: GraduationCap, title: 'Ver mis notas', keywords: 'calificaciones media evaluacion aprobar', run: go('horario', { tab: 'notas' }) })
    add({ group: 'Acciones', icon: Plus, title: 'Añadir un equipo al mapa de red', keywords: 'mapa red switch nodo', run: go('mapa') })
    add({ group: 'Acciones', icon: HeartPulse, title: 'Vigilar un servicio nuevo', keywords: 'monitor servicio caido uptime', run: go('monitor') })
    if (required) add({ group: 'Acciones', icon: LogOut, title: 'Cerrar sesión', keywords: 'salir logout', run: logout })

    // Pages and tools
    for (const n of NAV) add({ group: 'Páginas', icon: n.icon, title: n.label, keywords: n.id, run: go(n.id) })
    for (const t of TOOLS) add({ group: 'Páginas', icon: t.icon, title: t.label, sub: t.description, keywords: `${t.id} herramienta`, run: go(t.id) })

    // Machines
    for (const v of vms.filter((x) => !x.template)) {
      const meta = vmMeta.get(v.vmid)
      add({
        group: 'Máquinas', icon: Server, title: `${meta?.alias || v.name}`, sub: `${v.type === 'lxc' ? 'Contenedor' : 'VM'} ${v.vmid}${meta?.alias ? ` · ${v.name}` : ''}${meta?.purpose ? ` · ${meta.purpose}` : ''}`,
        keywords: `${v.vmid} ${v.name} maquina vm`, badge: v.status === 'running' ? 'on' : 'off', run: go('maquinas', { openId: v.vmid }),
      })
    }

    // Study data
    const subjectById = new Map(subjects.map((s) => [s.id, s]))
    for (const t of data.tasks) {
      const s = subjectById.get(t.subject_id)
      add({ group: 'Tareas', icon: ListTodo, title: t.title, sub: [s?.code || s?.name, t.due_date ? dueLabel(t.due_date) : null].filter(Boolean).join(' · '), keywords: `${t.type} ${t.notes || ''}`, run: go('tareas', { openId: t.id }) })
    }
    for (const n of data.notes) add({ group: 'Apuntes', icon: NotebookPen, title: n.title, sub: n.tags, keywords: n.content.slice(0, 2000), run: go('apuntes', { openId: n.id }) })
    const schedule = data.schedule || []
    for (const s of subjects) {
      add({ group: 'Asignaturas', icon: GraduationCap, title: s.name, sub: [s.code, s.teacher].filter(Boolean).join(' · '), keywords: 'asignatura modulo', run: go('asignaturas', { openId: s.id }) })
      const nc = nextClass(schedule, s.id)
      if (nc) add({ group: 'Clases', icon: CalendarClock, title: `${s.code || s.name}: ${nc.live ? 'en clase ahora' : `próxima clase ${nc.when}`}`, sub: `${nc.c.start_time}–${nc.c.end_time}${nc.c.room ? ` · ${nc.c.room}` : ''}`, keywords: `${s.name} ${s.code || ''} clase horario`, run: go('horario') })
    }

    // Network and services
    for (const d of devices) {
      add({
        group: 'Red', icon: Radar, title: d.name || d.hostname || d.vendor || d.ip, sub: [d.ip, d.vendor, d.mac].filter(Boolean).join(' · '),
        keywords: `${d.hostname || ''} ${d.kind || ''} equipo`, badge: d.online ? 'on' : 'off', run: go('inventario', { q: d.ip }),
      })
    }
    for (const m of monitors) {
      add({ group: 'Servicios', icon: HeartPulse, title: m.name, sub: `${m.target}${m.port ? `:${m.port}` : ''}`, keywords: `${m.type} servicio monitor`, badge: m.status === 'up' ? 'on' : m.status === 'down' ? 'down' : 'off', run: go('monitor') })
    }
    for (const w of data.wol_devices || []) {
      add({ group: 'Acciones', icon: Zap, title: `Despertar ${w.name} (Wake-on-LAN)`, sub: w.mac, keywords: 'encender wol despertar', run: () => wake(w) })
    }

    // Commands: yours first, then the built-in cheat sheets. Enter copies them.
    for (const c of [...(data.snippets || []), ...BUILTIN]) {
      add({ group: 'Comandos', icon: Terminal, title: c.title, sub: c.command, keywords: `${c.category} ${c.group || ''} ${c.description || ''} comando`, copy: c.command, run: () => copy(c.command) })
    }
    return items
  }, [data, vms, vmMeta, subjects, devices, monitors, timer.status, required]) // eslint-disable-line react-hooks/exhaustive-deps

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text)
      toast('Comando copiado')
    } catch {
      // Old way, for browsers that block the clipboard API (plain http, embedded browsers)
      const ta = Object.assign(document.createElement('textarea'), { value: text })
      ta.style.cssText = 'position:fixed;opacity:0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      if (ok) toast('Comando copiado')
      else toast('No se pudo copiar (el portapapeles necesita HTTPS)', 'error')
    }
  }
  async function wake(w) {
    try {
      await api('POST', '/tools/wol', { mac: w.mac, broadcast: w.broadcast })
      toast(`Paquete mágico enviado a ${w.name}`)
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  // ——— Results for the current query ———
  const results = useMemo(() => {
    const full = norm(q.trim())
    const out = []

    // Power commands: "encender pfsense"
    for (const v of POWER_VERBS) {
      const m = full.match(v.re)
      if (!m) continue
      const rest = (m[2] || '').trim()
      const list = vms.filter((x) => !x.template && (!rest || norm(`${x.vmid} ${x.name} ${vmMeta.get(x.vmid)?.alias || ''}`).includes(rest)))
      const wanted = list.filter((x) => (v.action === 'start' ? x.status !== 'running' : x.status === 'running'))
      for (const vm of (wanted.length ? wanted : list).slice(0, 6)) {
        const name = vmMeta.get(vm.vmid)?.alias || vm.name
        const already = v.action === 'start' ? vm.status === 'running' : vm.status !== 'running'
        out.push({
          group: 'Acciones', icon: POWER_TEXT[v.action].icon, title: `${POWER_TEXT[v.action].label} ${name}`,
          sub: already ? `Ya está ${vm.status === 'running' ? 'encendida' : 'apagada'}` : `${vm.type === 'lxc' ? 'Contenedor' : 'VM'} ${vm.vmid}${vm.self ? ' · aquí funciona este panel' : ''}`,
          badge: vm.status === 'running' ? 'on' : 'off', hint: POWER_TEXT[v.action].label, run: () => powerAction(vm, v.action),
        })
      }
      if (v.action === 'start') {
        for (const w of (data?.wol_devices || []).filter((x) => !rest || norm(x.name).includes(rest)).slice(0, 3)) {
          out.push({ group: 'Acciones', icon: Zap, title: `Despertar ${w.name} (Wake-on-LAN)`, sub: w.mac, hint: 'Encender', run: () => wake(w) })
        }
      }
    }
    // Diagnostics: "ping 192.168.19.1"
    for (const d of DIAG_VERBS) {
      const m = q.trim().match(new RegExp(d.re.source, 'i'))
      if (m) out.push({ group: 'Acciones', icon: Radar, title: d.label(m[2]), sub: 'Desde el servidor', hint: 'Lanzar', run: go('diagnostico', { tab: d.tab, host: m[2] }) })
    }
    if (IP_RE.test(q.trim())) {
      const ip = q.trim()
      out.push({ group: 'Acciones', icon: Radar, title: `Hacer ping a ${ip}`, sub: 'Desde el servidor', hint: 'Lanzar', run: go('diagnostico', { tab: 'ping', host: ip }) })
      out.push({ group: 'Acciones', icon: Radar, title: `Escanear los puertos de ${ip}`, sub: 'Desde el servidor', hint: 'Lanzar', run: go('diagnostico', { tab: 'ports', host: ip }) })
    }

    if (!full) {
      // Nothing typed: quick actions and pages to get started
      return [...index.filter((i) => i.group === 'Acciones' && !i.title.startsWith('Despertar')), ...index.filter((i) => i.group === 'Clases').slice(0, 3)]
    }
    const words = full.split(/\s+/).filter(Boolean)
    const scored = index.map((it) => ({ it, s: score(it, words, full) })).filter((x) => x.s > 0)
    // Commands only once there's something meaningful typed (there are hundreds)
    const byGroup = new Map()
    for (const { it, s } of scored.sort((a, b) => b.s - a.s)) {
      if (it.group === 'Comandos' && full.length < 3) continue
      const list = byGroup.get(it.group) || []
      if (list.length < (PER_GROUP[it.group] || 4)) list.push(it)
      byGroup.set(it.group, list)
    }
    const seen = new Set(out.map((o) => `${o.group}|${o.title}`))
    for (const g of GROUP_ORDER) for (const it of byGroup.get(g) || []) if (!seen.has(`${it.group}|${it.title}`)) out.push(it)
    // Keep groups together (power/diag rows first, inside "Acciones")
    return GROUP_ORDER.flatMap((g) => out.filter((o) => o.group === g))
  }, [q, index, vms, vmMeta, data]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setActive(0), [q])
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const run = (it) => {
    if (!it) return
    setQ('')
    onClose()
    it.run()
  }
  const onKey = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(results.length - 1, a + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(0, a - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      run(results[active])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    }
  }

  let lastGroup = null
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[120] flex items-start justify-center px-3 pt-[8vh] sm:pt-[12vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
          <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Buscar y acciones rápidas"
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="relative w-full max-w-xl overflow-hidden rounded-3xl border border-white bg-white/95 shadow-2xl backdrop-blur-xl"
          >
            <label className="flex items-center gap-3 border-b border-slate-100 px-4 py-3.5">
              <Search size={18} className="shrink-0 text-slate-400" />
              <input
                ref={inputRef}
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={onKey}
                placeholder="Busca o escribe una orden: encender pfsense, ping 192.168.19.1…"
                aria-label="Buscar"
                className="min-w-0 flex-1 bg-transparent text-[14px] text-slate-800 placeholder:text-slate-400 focus:outline-none"
              />
              <kbd className="hidden rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 sm:block">Esc</kbd>
            </label>
            <div ref={listRef} className="max-h-[60vh] overflow-y-auto p-1.5">
              {results.length === 0 && (
                <div className="px-4 py-8 text-center">
                  <p className="text-[13px] text-slate-600">Sin resultados para “{q}”</p>
                  <p className="mt-1 text-[11px] text-slate-400">Prueba con una máquina, una tarea, un equipo de la red, un comando… o «encender», «apagar», «ping».</p>
                </div>
              )}
              {results.map((it, i) => {
                const header = it.group !== lastGroup ? it.group : null
                lastGroup = it.group
                const Icon = it.icon || ArrowRight
                const on = i === active
                return (
                  <div key={`${it.group}-${it.title}-${i}`}>
                    {header && <p className="px-3 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{!q.trim() && header === 'Acciones' ? 'Acciones rápidas' : header}</p>}
                    <button
                      data-i={i}
                      onMouseMove={() => active !== i && setActive(i)}
                      onClick={() => run(it)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors ${on ? 'bg-indigo-50' : ''}`}
                    >
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${on ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'}`}><Icon size={14} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-slate-800">{it.title}</span>
                        {it.sub && <span className={`block truncate text-[11px] text-slate-500 ${it.copy ? 'font-mono' : ''}`}>{it.sub}</span>}
                      </span>
                      {it.badge && <span title={it.badge === 'on' ? 'Encendido' : it.badge === 'down' ? 'Caído' : 'Apagado'} className={`h-2 w-2 shrink-0 rounded-full ${it.badge === 'on' ? 'bg-emerald-500' : it.badge === 'down' ? 'bg-rose-500' : 'bg-slate-300'}`} />}
                      {on && (
                        <span className="hidden shrink-0 items-center gap-1 text-[10px] font-semibold text-indigo-600 sm:flex">
                          {it.copy ? <Copy size={11} /> : it.hint ? <Play size={11} /> : <CornerDownLeft size={11} />} {it.copy ? 'Copiar' : it.hint || 'Abrir'}
                        </span>
                      )}
                    </button>
                  </div>
                )
              })}
            </div>
            <div className="hidden items-center gap-4 border-t border-slate-100 px-4 py-2 text-[10px] text-slate-400 sm:flex">
              <span><kbd className="font-semibold text-slate-500">↑ ↓</kbd> moverse</span>
              <span><kbd className="font-semibold text-slate-500">Enter</kbd> abrir o ejecutar</span>
              <span className="ml-auto">Órdenes: encender · apagar · reiniciar · ping · puertos · dns</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
