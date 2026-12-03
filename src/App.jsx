import { Component } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import Sidebar from './components/Sidebar.jsx'
import BottomNav from './components/BottomNav.jsx'
import Topbar from './components/Topbar.jsx'
import { ease } from './components/ui.jsx'
import { Button, ConfirmProvider, ToastProvider } from './components/kit.jsx'
import { NavProvider, useNav } from './nav.jsx'
import { DataProvider, ProxmoxProvider, useData } from './data.jsx'
import { TimerProvider } from './timer.jsx'
import { AuthGate } from './auth.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Machines from './pages/Machines.jsx'
import Subjects from './pages/Subjects.jsx'
import Tasks from './pages/Tasks.jsx'
import Schedule from './pages/Schedule.jsx'
import Calendar from './pages/Calendar.jsx'
import Notes from './pages/Notes.jsx'
import Study from './pages/Study.jsx'
import Settings from './pages/Settings.jsx'
import Subnets from './pages/tools/Subnets.jsx'
import BaseConverter from './pages/tools/BaseConverter.jsx'
import NetDiag from './pages/tools/NetDiag.jsx'
import Cheatsheets from './pages/tools/Cheatsheets.jsx'
import WakeOnLan from './pages/tools/WakeOnLan.jsx'
import NetInventory from './pages/tools/NetInventory.jsx'
import Monitor from './pages/tools/Monitor.jsx'
import NetMap from './pages/tools/NetMap.jsx'

const PAGES = { dashboard: Dashboard, maquinas: Machines, asignaturas: Subjects, horario: Schedule, tareas: Tasks, calendario: Calendar, apuntes: Notes, estudio: Study, ajustes: Settings, subredes: Subnets, conversor: BaseConverter, diagnostico: NetDiag, inventario: NetInventory, mapa: NetMap, monitor: Monitor, chuletas: Cheatsheets, wol: WakeOnLan }

/** If a page crashes, show the error there instead of leaving the whole panel blank. */
class PageErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) {
    return { error }
  }
  componentDidCatch(error, info) {
    console.error('Error en la página:', error, info?.componentStack)
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="glass mx-auto max-w-xl p-8 text-center">
        <p className="text-[16px] font-semibold text-slate-900">Esta página ha fallado</p>
        <p className="mt-2 text-[12px] text-slate-500">El resto del panel sigue funcionando. Detalle técnico:</p>
        <pre className="mt-3 overflow-x-auto rounded-xl bg-slate-100 px-3 py-2 text-left font-mono text-[11px] text-rose-600">{String(this.state.error?.message || this.state.error)}</pre>
        <div className="mt-4 flex justify-center gap-2">
          <Button onClick={() => this.setState({ error: null })}>Reintentar</Button>
          <Button variant="primary" onClick={() => window.location.reload()}>Recargar el panel</Button>
        </div>
      </div>
    )
  }
}

function Shell() {
  const { page, params, key } = useNav()
  const { data, error, reload } = useData()
  const Page = PAGES[page]
  return (
    <div className="app-bg flex min-h-screen gap-5 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] font-sans md:p-4">
      <Sidebar />
      <main className="min-w-0 flex-1 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-6 md:pr-1">
        <Topbar />
        {!data ? (
          <div className="glass p-8 text-center text-[13px] text-slate-500">
            {error ? (
              <>
                <p className="mb-3 text-rose-600">No se pudieron cargar los datos: {error}</p>
                <Button onClick={reload}>Reintentar</Button>
              </>
            ) : (
              'Cargando…'
            )}
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={`${page}-${key}`}
              initial={{ opacity: 0, y: 14, filter: 'blur(10px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none', transform: 'none' } }}
              exit={{ opacity: 0, y: -10, filter: 'blur(10px)' }}
              transition={{ duration: 0.4, ease }}
            >
              <PageErrorBoundary key={page}>
                <Page params={params} />
              </PageErrorBoundary>
            </motion.div>
          </AnimatePresence>
        )}
      </main>
      <BottomNav />
    </div>
  )
}

export default function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <AuthGate>
          <DataProvider>
            <ProxmoxProvider>
              <TimerProvider>
                <NavProvider>
                  <Shell />
                </NavProvider>
              </TimerProvider>
            </ProxmoxProvider>
          </DataProvider>
        </AuthGate>
      </ConfirmProvider>
    </ToastProvider>
  )
}
