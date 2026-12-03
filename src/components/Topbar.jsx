import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, ChevronDown, ChevronRight, ListTodo, LogOut, NotebookPen, Search, Server, Settings, Timer, Wifi, WifiOff, FlaskConical } from 'lucide-react'
import { pageLabel } from './Sidebar.jsx'
import { useNav } from '../nav.jsx'
import { daysUntil, dueLabel, isOpen, useData, useLookups, useProxmox } from '../data.jsx'
import { useTimer, clock } from '../timer.jsx'
import { useAuth } from '../auth.jsx'
import ThemeToggle from './ThemeToggle.jsx'

function useClickOutside(open, close) {
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const h = (e) => ref.current && !ref.current.contains(e.target) && close()
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open, close])
  return ref
}

const dropdown = 'absolute right-0 z-50 mt-2 overflow-hidden rounded-2xl border border-white bg-white/95 p-1.5 shadow-2xl backdrop-blur-xl'

function Row({ icon: Icon, title, sub, onClick }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-indigo-50">
      <Icon size={14} className="shrink-0 text-slate-400" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12px] font-medium text-slate-800">{title}</span>
        {sub && <span className="block truncate text-[11px] text-slate-500">{sub}</span>}
      </span>
    </button>
  )
}

function GlobalSearch() {
  const { data } = useData()
  const { vms } = useProxmox()
  const { vmMeta } = useLookups()
  const { navigate } = useNav()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const inputRef = useRef(null)
  const ref = useClickOutside(open, () => setOpen(false))

  useEffect(() => {
    const h = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
        setOpen(true)
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  const results = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s || !data) return null
    return {
      maquinas: vms.filter((v) => `${v.vmid} ${v.name} ${vmMeta.get(v.vmid)?.alias || ''} ${vmMeta.get(v.vmid)?.purpose || ''}`.toLowerCase().includes(s)).slice(0, 4),
      tareas: data.tasks.filter((t) => t.title.toLowerCase().includes(s)).slice(0, 4),
      apuntes: data.notes.filter((n) => `${n.title} ${n.tags} ${n.content}`.toLowerCase().includes(s)).slice(0, 4),
    }
  }, [q, data, vms, vmMeta])

  const go = (page, params) => {
    navigate(page, params)
    setOpen(false)
    setQ('')
    inputRef.current?.blur()
  }
  const empty = results && !results.maquinas.length && !results.tareas.length && !results.apuntes.length
  const Group = ({ title, children }) => (
    <div className="mb-1">
      <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{title}</p>
      {children}
    </div>
  )

  return (
    <div ref={ref} className="relative hidden md:block">
      <label className="glass flex items-center gap-2 !rounded-full px-4 py-2">
        <Search size={15} className="text-slate-400" />
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          placeholder="Buscar máquinas, tareas, apuntes…"
          className="w-52 bg-transparent text-[12px] text-slate-700 placeholder:text-slate-400 focus:outline-none lg:w-64"
        />
        <kbd className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">Ctrl K</kbd>
      </label>
      <AnimatePresence>
        {open && results && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }} className={`${dropdown} left-0 w-full min-w-[320px]`}>
            {empty && <p className="px-3 py-4 text-center text-[12px] text-slate-500">Sin resultados para “{q}”</p>}
            {results.maquinas.length > 0 && (
              <Group title="Máquinas">
                {results.maquinas.map((v) => <Row key={v.vmid} icon={Server} title={`${v.vmid} · ${vmMeta.get(v.vmid)?.alias || v.name}`} sub={v.status === 'running' ? 'Encendida' : 'Apagada'} onClick={() => go('maquinas', { openId: v.vmid })} />)}
              </Group>
            )}
            {results.tareas.length > 0 && (
              <Group title="Tareas">
                {results.tareas.map((t) => <Row key={t.id} icon={ListTodo} title={t.title} sub={dueLabel(t.due_date)} onClick={() => go('tareas', { openId: t.id })} />)}
              </Group>
            )}
            {results.apuntes.length > 0 && (
              <Group title="Apuntes">
                {results.apuntes.map((n) => <Row key={n.id} icon={NotebookPen} title={n.title} sub={n.tags} onClick={() => go('apuntes', { openId: n.id })} />)}
              </Group>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Notifications() {
  const { data } = useData()
  const { navigate } = useNav()
  const [open, setOpen] = useState(false)
  const ref = useClickOutside(open, () => setOpen(false))
  const items = (data?.tasks || [])
    .filter((t) => isOpen(t) && t.due_date && daysUntil(t.due_date) <= 3)
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
  return (
    <div ref={ref} className="relative">
      <motion.button whileTap={{ scale: 0.92 }} onClick={() => setOpen((o) => !o)} className="glass relative flex h-10 w-10 items-center justify-center !rounded-full" aria-label="Avisos">
        <Bell size={16} className="text-slate-600" />
        {items.length > 0 && <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-semibold text-white ring-2 ring-white">{items.length}</span>}
      </motion.button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }} className={`${dropdown} w-80`}>
            <p className="px-3 pb-2 pt-1.5 text-[13px] font-semibold text-slate-900">Próximas entregas</p>
            {items.length === 0 && <p className="px-3 pb-3 text-[12px] text-slate-500">Nada urgente en los próximos 3 días.</p>}
            {items.map((t) => {
              const d = daysUntil(t.due_date)
              return (
                <button key={t.id} onClick={() => { navigate('tareas', { openId: t.id }); setOpen(false) }} className="flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left hover:bg-indigo-50">
                  <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${d < 0 ? 'bg-rose-500' : d <= 1 ? 'bg-amber-500' : 'bg-indigo-400'}`} />
                  <span className="text-[12px] text-slate-700"><b>{t.title}</b><br /><span className={d < 0 ? 'text-rose-500' : 'text-slate-500'}>{dueLabel(t.due_date)}</span></span>
                </button>
              )
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function Profile() {
  const { data } = useData()
  const { navigate } = useNav()
  const { required, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useClickOutside(open, () => setOpen(false))
  const name = data?.settings?.userName || 'Estudiante'
  const initials = name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className="glass flex items-center gap-2.5 !rounded-full py-1.5 pl-1.5 pr-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-rose-400 text-[12px] font-semibold text-white">{initials}</span>
        <span className="hidden text-left leading-tight sm:block">
          <span className="block text-[12px] font-semibold text-slate-900">{name}</span>
          <span className="block text-[10px] text-slate-500">1º ASIR</span>
        </span>
        <ChevronDown size={14} className={`text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }} className={`${dropdown} w-52`}>
            <button onClick={() => { navigate('ajustes'); setOpen(false) }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[12px] text-slate-700 hover:bg-indigo-50"><Settings size={14} /> Ajustes</button>
            {required && <button onClick={logout} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[12px] text-rose-600 hover:bg-rose-50"><LogOut size={14} /> Cerrar sesión</button>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function ConnectionBadge() {
  const { status, error } = useProxmox()
  const { navigate } = useNav()
  if (!status) return null
  const demo = status.mode === 'demo'
  const ok = status.connected && !error
  return (
    <button onClick={() => navigate('ajustes')} title={error || status.error || ''} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold ring-1 ${demo ? 'bg-amber-50 text-amber-700 ring-amber-100' : ok ? 'bg-emerald-50 text-emerald-700 ring-emerald-100' : 'bg-rose-50 text-rose-700 ring-rose-100'}`}>
      {demo ? <FlaskConical size={12} /> : ok ? <Wifi size={12} /> : <WifiOff size={12} />}
      <span className="hidden sm:inline">{demo ? 'Modo demo' : ok ? `Proxmox ${status.version || ''}` : 'Sin conexión con Proxmox'}</span>
    </button>
  )
}

function TimerPill() {
  const t = useTimer()
  const { navigate } = useNav()
  const { subjectById } = useLookups()
  if (t.status === 'idle') return null
  return (
    <motion.button initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} onClick={() => navigate('estudio')} className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-[12px] font-semibold text-white shadow-lg ${t.mode === 'focus' ? 'bg-indigo-600 shadow-indigo-300/50' : 'bg-emerald-500 shadow-emerald-200/50'}`}>
      <Timer size={13} className={t.status === 'running' ? 'animate-pulse' : ''} />
      <span className="font-mono">{clock(t.remaining)}</span>
      <span className="hidden font-medium opacity-80 lg:inline">{t.mode === 'focus' ? subjectById.get(t.subjectId)?.code || 'Estudio' : 'Descanso'}</span>
    </motion.button>
  )
}

export default function Topbar() {
  const { page } = useNav()
  const [now, setNow] = useState(new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000)
    return () => clearInterval(id)
  }, [])
  const label = pageLabel(page)

  return (
    <header className="relative z-30 mb-5 flex flex-wrap items-center gap-2 md:mb-6 md:gap-3">
      <div className="glass flex items-center gap-2 !rounded-full px-4 py-2 text-[12px]">
        <span className="font-semibold text-slate-900">Turonet Lab</span>
        <ChevronRight size={13} className="text-slate-400" />
        <AnimatePresence mode="wait">
          <motion.span key={label} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }} className="text-slate-500">{label}</motion.span>
        </AnimatePresence>
      </div>
      <div className="hidden items-center gap-2 text-[12px] text-slate-500 lg:flex">
        <span className="capitalize">{now.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
        <span className="font-semibold text-slate-800">{now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      <ConnectionBadge />
      <TimerPill />
      <div className="ml-auto flex items-center gap-3">
        <GlobalSearch />
        <ThemeToggle />
        <Notifications />
        <Profile />
      </div>
    </header>
  )
}
