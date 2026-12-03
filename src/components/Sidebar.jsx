import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { CalendarClock, CalendarDays, FlaskConical, GraduationCap, LayoutGrid, ListTodo, NotebookPen, Server, Settings, Timer, Wrench } from 'lucide-react'
import { useNav } from '../nav.jsx'
import { daysUntil, isOpen, useData, useProxmox } from '../data.jsx'
import { useTimer } from '../timer.jsx'
import { TOOLS, TOOL_IDS, toolsByGroup } from '../tools.js'

export const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'maquinas', label: 'Máquinas', icon: Server },
  { id: 'asignaturas', label: 'Asignaturas', icon: GraduationCap },
  { id: 'horario', label: 'Horario y notas', icon: CalendarClock },
  { id: 'tareas', label: 'Tareas y exámenes', icon: ListTodo },
  { id: 'calendario', label: 'Calendario', icon: CalendarDays },
  { id: 'apuntes', label: 'Apuntes', icon: NotebookPen },
  { id: 'estudio', label: 'Estudio', icon: Timer },
  { id: 'ajustes', label: 'Ajustes', icon: Settings },
]

/** Page title for the top bar (main pages and tools). */
export function pageLabel(id) {
  return NAV.find((n) => n.id === id)?.label || TOOLS.find((t) => t.id === id)?.label || ''
}

/**
 * The sidebar scrolls vertically, which would cut off anything sticking out to the right,
 * so tooltips and the tools menu are rendered in a portal at the button's screen position.
 */
function useAnchor(ref, open) {
  const [pos, setPos] = useState(null)
  useEffect(() => {
    if (!open || !ref.current) return
    const update = () => {
      const r = ref.current.getBoundingClientRect()
      setPos({ top: r.top + r.height / 2, left: r.right + 10 })
    }
    update()
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [open, ref])
  return pos
}

function Tooltip({ anchorRef, show, children }) {
  const pos = useAnchor(anchorRef, show)
  return createPortal(
    <AnimatePresence>
      {show && pos && (
        <motion.span
          initial={{ opacity: 0, x: -4 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -4 }}
          transition={{ duration: 0.15 }}
          style={{ top: pos.top, left: pos.left }}
          className="pointer-events-none fixed z-[150] -translate-y-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg"
        >
          {children}
        </motion.span>
      )}
    </AnimatePresence>,
    document.body,
  )
}

function NavButton({ item, active, onClick, badge, dot, tooltip = true, buttonRef, expanded }) {
  const [hover, setHover] = useState(false)
  const ownRef = useRef(null)
  const ref = buttonRef || ownRef
  const Icon = item.icon
  return (
    <button
      ref={ref}
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
      aria-label={item.label}
      aria-current={active ? 'page' : undefined}
      aria-expanded={expanded}
    >
      {active && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-2xl bg-white shadow-[0_6px_20px_-6px_rgba(165,180,252,0.9)]" transition={{ type: 'spring', stiffness: 380, damping: 30 }} />}
      {expanded && !active && <span className="absolute inset-0 rounded-2xl bg-white/10" />}
      <Icon size={19} strokeWidth={1.9} className={`relative transition-colors ${active ? 'text-indigo-600' : 'text-indigo-200/70 hover:text-white'}`} />
      {badge > 0 && (
        <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-semibold text-white ring-2 ring-[#1b2560]">{badge}</span>
      )}
      {dot && <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-400 ring-2 ring-[#1b2560]" />}
      {tooltip && <Tooltip anchorRef={ref} show={hover}>{item.label}</Tooltip>}
    </button>
  )
}

function ToolsMenu() {
  const { page, navigate } = useNav()
  const [open, setOpen] = useState(false)
  const [top, setTop] = useState(null)
  const btnRef = useRef(null)
  const menuRef = useRef(null)
  const pos = useAnchor(btnRef, open)
  const active = TOOL_IDS.includes(page)
  const groups = toolsByGroup()

  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      if (!menuRef.current?.contains(e.target) && !btnRef.current?.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  // Keep the whole panel on screen: start next to the button, but move up if it would go past the bottom
  useLayoutEffect(() => {
    if (!open || !pos || !menuRef.current) return setTop(null)
    const h = menuRef.current.offsetHeight
    setTop(Math.max(12, Math.min(pos.top - 60, window.innerHeight - h - 12)))
  }, [open, pos])

  return (
    <>
      <NavButton
        item={{ id: 'herramientas', label: 'Herramientas', icon: Wrench }}
        active={active}
        expanded={open}
        tooltip={!open}
        buttonRef={btnRef}
        onClick={() => setOpen((o) => !o)}
      />
      {createPortal(
        <AnimatePresence>
          {open && pos && (
            <motion.div
              ref={menuRef}
              initial={{ opacity: 0, x: -8, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -8, scale: 0.98 }}
              transition={{ duration: 0.16 }}
              style={{ top: top ?? 12, left: pos.left, visibility: top === null ? 'hidden' : 'visible', width: `min(600px, calc(100vw - ${pos.left + 16}px))` }}
              className="fixed z-[150] max-h-[calc(100vh-24px)] origin-left overflow-y-auto overscroll-contain rounded-2xl border border-white bg-white/95 p-3 shadow-2xl backdrop-blur-xl"
              role="menu"
            >
              <p className="flex items-center gap-2 px-2 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <Wrench size={12} /> Herramientas
              </p>
              <div className="space-y-3">
                {groups.map((g) => (
                  <div key={g.id}>
                    <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-indigo-400">{g.label}</p>
                    <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                      {g.tools.map((t) => {
                        const Icon = t.icon
                        const current = page === t.id
                        return (
                          <button
                            key={t.id}
                            role="menuitem"
                            onClick={() => {
                              navigate(t.id)
                              setOpen(false)
                            }}
                            className={`group flex items-start gap-3 rounded-xl px-2.5 py-2 text-left transition ${current ? 'bg-indigo-50' : 'hover:bg-indigo-50'}`}
                          >
                            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${current ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-500 group-hover:bg-indigo-100'}`}>
                              <Icon size={17} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-semibold text-slate-800">{t.label}</span>
                              <span className="line-clamp-2 block text-[11px] leading-snug text-slate-500">{t.description}</span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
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
    <aside className="sidebar no-scrollbar sticky top-4 z-40 hidden h-[calc(100vh-2rem)] md:flex w-[68px] shrink-0 flex-col items-center overflow-y-auto rounded-[28px] bg-gradient-to-b from-[#24307a] via-[#1b2560] to-[#141b4a] py-5 shadow-[0_20px_40px_-20px_rgba(20,27,74,0.8)]">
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
        <span className="mx-auto my-1 h-px w-6 bg-white/10" />
        <ToolsMenu />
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
