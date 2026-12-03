import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { CalendarClock, CalendarDays, GraduationCap, LayoutGrid, ListTodo, MoreHorizontal, NotebookPen, Server, Settings, Timer, X } from 'lucide-react'
import { useNav } from '../nav.jsx'
import { daysUntil, isOpen, useData } from '../data.jsx'
import { useTimer } from '../timer.jsx'
import { toolsByGroup } from '../tools.js'

const MAIN = [
  { id: 'dashboard', label: 'Inicio', icon: LayoutGrid },
  { id: 'maquinas', label: 'Máquinas', icon: Server },
  { id: 'tareas', label: 'Tareas', icon: ListTodo },
  { id: 'calendario', label: 'Calendario', icon: CalendarDays },
]
const MORE = [
  { id: 'asignaturas', label: 'Asignaturas', icon: GraduationCap },
  { id: 'horario', label: 'Horario y notas', icon: CalendarClock },
  { id: 'apuntes', label: 'Apuntes', icon: NotebookPen },
  { id: 'estudio', label: 'Estudio', icon: Timer },
  { id: 'ajustes', label: 'Ajustes', icon: Settings },
]

/** Phone navigation: a tab bar at the bottom (the sidebar is hidden on small screens). */
export default function BottomNav() {
  const { page, navigate } = useNav()
  const { data } = useData()
  const timer = useTimer()
  const [open, setOpen] = useState(false)
  const urgent = (data?.tasks || []).filter((t) => isOpen(t) && t.due_date && daysUntil(t.due_date) <= 2).length
  const inMore = !MAIN.some((m) => m.id === page)

  useEffect(() => setOpen(false), [page])

  const go = (id) => {
    navigate(id)
    setOpen(false)
  }

  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-gradient-to-b from-[#1e2868]/95 to-[#141b4a]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden" aria-label="Navegación">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {MAIN.map(({ id, label, icon: Icon }) => {
            const active = page === id
            return (
              <button key={id} onClick={() => go(id)} className="relative flex flex-col items-center gap-0.5 py-2" aria-current={active ? 'page' : undefined}>
                {active && <motion.span layoutId="bottom-active" className="absolute top-0 h-0.5 w-8 rounded-full bg-indigo-300" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
                <span className="relative">
                  <Icon size={21} strokeWidth={1.9} className={active ? 'text-white' : 'text-indigo-200/60'} />
                  {id === 'tareas' && urgent > 0 && (
                    <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">{urgent}</span>
                  )}
                </span>
                <span className={`text-[10px] font-medium ${active ? 'text-white' : 'text-indigo-200/60'}`}>{label}</span>
              </button>
            )
          })}
          <button onClick={() => setOpen((o) => !o)} className="relative flex flex-col items-center gap-0.5 py-2" aria-expanded={open}>
            {inMore && !open && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-indigo-300" />}
            <span className="relative">
              <MoreHorizontal size={21} className={inMore || open ? 'text-white' : 'text-indigo-200/60'} />
              {timer.status === 'running' && <span className="absolute -right-1 -top-0.5 h-2 w-2 animate-pulse rounded-full bg-emerald-400" />}
            </span>
            <span className={`text-[10px] font-medium ${inMore || open ? 'text-white' : 'text-indigo-200/60'}`}>Más</span>
          </button>
        </div>
      </nav>

      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div className="fixed inset-0 z-[60] md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', stiffness: 380, damping: 36 }}
                className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-3xl border-t border-white bg-white/95 px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl backdrop-blur-xl"
              >
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300" />
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-[14px] font-semibold text-slate-900">Más secciones</p>
                  <button onClick={() => setOpen(false)} className="text-slate-400" aria-label="Cerrar"><X size={18} /></button>
                </div>
                <div className="mb-5 grid grid-cols-4 gap-2">
                  {MORE.map(({ id, label, icon: Icon }) => (
                    <button key={id} onClick={() => go(id)} className={`flex flex-col items-center gap-1.5 rounded-2xl py-3 ${page === id ? 'bg-indigo-50' : 'active:bg-slate-100'}`}>
                      <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${page === id ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-500'}`}><Icon size={20} /></span>
                      <span className="text-[11px] font-medium text-slate-700">{label}</span>
                    </button>
                  ))}
                </div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Herramientas</p>
                <div className="space-y-3">
                  {toolsByGroup().map((g) => (
                    <div key={g.id}>
                      <p className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-indigo-400">{g.label}</p>
                      <div className="space-y-1">
                        {g.tools.map(({ id, label, description, icon: Icon }) => (
                          <button key={id} onClick={() => go(id)} className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left ${page === id ? 'bg-indigo-50' : 'active:bg-slate-100'}`}>
                            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${page === id ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-500'}`}><Icon size={17} /></span>
                            <span className="min-w-0">
                              <span className="block text-[13px] font-semibold text-slate-800">{label}</span>
                              <span className="block truncate text-[11px] text-slate-500">{description}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  )
}
