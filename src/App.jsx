import { AnimatePresence, motion } from 'framer-motion'
import Sidebar from './components/Sidebar.jsx'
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
import Calendar from './pages/Calendar.jsx'
import Notes from './pages/Notes.jsx'
import Study from './pages/Study.jsx'
import Settings from './pages/Settings.jsx'
import Subnets from './pages/tools/Subnets.jsx'
import BaseConverter from './pages/tools/BaseConverter.jsx'

const PAGES = { dashboard: Dashboard, maquinas: Machines, asignaturas: Subjects, tareas: Tasks, calendario: Calendar, apuntes: Notes, estudio: Study, ajustes: Settings, subredes: Subnets, conversor: BaseConverter }

function Shell() {
  const { page, params, key } = useNav()
  const { data, error, reload } = useData()
  const Page = PAGES[page]
  return (
    <div className="app-bg flex min-h-screen gap-5 p-4 font-sans">
      <Sidebar />
      <main className="min-w-0 flex-1 pb-6 pr-1">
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
              <Page params={params} />
            </motion.div>
          </AnimatePresence>
        )}
      </main>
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
