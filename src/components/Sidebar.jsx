import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CalendarDays, FlaskConical, GraduationCap, LayoutGrid, ListTodo, NotebookPen, Server, Settings, Timer } from 'lucide-react'
import { useNav } from '../nav.jsx'
import { daysUntil, isOpen, useData, useProxmox } from '../data.jsx'
import { useTimer } from '../timer.jsx'

export const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'maquinas', label: 'Máquinas', icon: Server },
  { id: 'asignaturas', label: 'Asignaturas', icon: GraduationCap },
  { id: 'tareas', label: 'Tareas y exámenes', icon: ListTodo },
  { id: 'calendario', label: 'Calendario', icon: CalendarDays },
  { id: 'apuntes', label: 'Apuntes', icon: NotebookPen },
  { id: 'estudio', label: 'Estudio', icon: Timer },
  { id: 'ajustes', label: 'Ajustes', icon: Settings },
]

function NavButton({ item, active, onClick, badge, dot }) {
  const [hover, setHover] = useState(false)
  const Icon = item.icon
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
      aria-label={item.label}
      aria-current={active ? 'page' : undefined}
    >
      {active && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-2xl bg-white shadow-[0_6px_20px_-6px_rgba(165,180,252,0.9)]" transition={{ type: 'spring', stiffness: 380, damping: 30 }} />}
      <Icon size={19} strokeWidth={1.9} className={`relative transition-colors ${active ? 'text-indigo-600' : 'text-indigo-200/70 hover:text-white'}`} />
      {badge > 0 && (
        <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-semibold text-white ring-2 ring-[#1b2560]">{badge}</span>
      )}
      {dot && <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400 ring-2 ring-[#1b2560]" />}
      <AnimatePresence>
        {hover && (
          <motion.span initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -4 }} transition={{ duration: 0.15 }} className="pointer-events-none absolute left-[54px] z-50 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg">
            {item.label}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  )
}

export default function Sidebar() {
  const { page, navigate } = useNav()
  const { data } = useData()
  const { vms } = useProxmox()
  const timer = useTimer()
  const urgent = (data?.tasks || []).filter((t) => isOpen(t) && t.due_date && daysUntil(t.due_date) <= 2).length
  const badges = { tareas: urgent }
  const running = vms.filter((v) => v.status === 'running' && !v.template).length
  const main = NAV.filter((n) => n.id !== 'ajustes')

  return (
    <aside className="sidebar no-scrollbar sticky top-4 z-40 flex h-[calc(100vh-2rem)] w-[68px] shrink-0 flex-col items-center overflow-y-auto rounded-[28px] bg-gradient-to-b from-[#24307a] via-[#1b2560] to-[#141b4a] py-5 shadow-[0_20px_40px_-20px_rgba(20,27,74,0.8)]">
      <motion.button
        onClick={() => navigate('dashboard')}
        whileHover={{ rotate: 15, scale: 1.05 }}
        className="mb-8 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-400 to-violet-500 text-white shadow-lg shadow-indigo-900/40"
        aria-label="Turonet Lab inicio"
      >
        <FlaskConical size={20} strokeWidth={2.2} />
      </motion.button>
      <nav className="flex flex-1 flex-col gap-2 pb-4">
        {main.map((item) => (
          <NavButton
            key={item.id}
            item={item}
            active={page === item.id}
            badge={badges[item.id]}
            dot={item.id === 'estudio' && timer.status === 'running'}
            onClick={() => navigate(item.id)}
          />
        ))}
      </nav>
      <span className="mb-3 text-center text-[9px] font-semibold leading-tight text-indigo-200/60" title="Máquinas encendidas">
        {running}
        <br />
        ON
      </span>
      <NavButton item={NAV[NAV.length - 1]} active={page === 'ajustes'} onClick={() => navigate('ajustes')} />
    </aside>
  )
}
