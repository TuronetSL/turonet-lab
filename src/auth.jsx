import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { FlaskConical, Lock } from 'lucide-react'
import { api } from './data.jsx'
import { Button, Input } from './components/kit.jsx'

const AuthCtx = createContext({ required: false, logout: () => {} })
export const useAuth = () => useContext(AuthCtx)

/** Shows a login screen when PANEL_PASSWORD is set on the server. */
export function AuthGate({ children }) {
  const [state, setState] = useState({ loading: true, required: false, logged: false, offline: false })

  const check = useCallback(async () => {
    try {
      const r = await api('GET', '/auth')
      setState({ loading: false, required: r.required, logged: r.logged, offline: false })
    } catch {
      setState({ loading: false, required: false, logged: false, offline: true })
    }
  }, [])

  useEffect(() => {
    check()
    const onUnauthorized = () => setState((s) => ({ ...s, logged: false, required: true }))
    window.addEventListener('tl:unauthorized', onUnauthorized)
    return () => window.removeEventListener('tl:unauthorized', onUnauthorized)
  }, [check])

  const logout = useCallback(async () => {
    await api('POST', '/logout').catch(() => {})
    setState((s) => ({ ...s, logged: false }))
  }, [])

  if (state.loading) return <div className="app-bg min-h-screen" />
  if (state.offline) return <Offline onRetry={check} />
  if (state.required && !state.logged) return <Login onDone={check} />
  return <AuthCtx.Provider value={{ required: state.required, logout }}>{children}</AuthCtx.Provider>
}

function Shell({ children }) {
  return (
    <div className="app-bg flex min-h-screen items-center justify-center p-4 font-sans">
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="glass w-full max-w-sm p-8 text-center">
        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-400 to-violet-500 text-white shadow-lg">
          <FlaskConical size={26} />
        </span>
        {children}
      </motion.div>
    </div>
  )
}

function Login({ onDone }) {
  const [pwd, setPwd] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      await api('POST', '/login', { password: pwd })
      onDone()
    } catch (err) {
      setError(err.message)
      setLoading(false)
    }
  }
  return (
    <Shell>
      <h1 className="text-[22px] font-semibold text-slate-900">Turonet <span className="font-serif italic font-normal text-indigo-400">Lab</span></h1>
      <p className="mb-6 mt-1 text-[12px] text-slate-500">Introduce la contraseña del panel</p>
      <form onSubmit={submit} className="space-y-3 text-left">
        <div className="relative">
          <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input type="password" autoFocus value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="Contraseña" className="pl-9" invalid={error} />
        </div>
        {error && <p className="text-[12px] text-rose-500">{error}</p>}
        <Button type="submit" variant="primary" className="w-full" disabled={!pwd || loading}>{loading ? 'Entrando…' : 'Entrar'}</Button>
      </form>
    </Shell>
  )
}

function Offline({ onRetry }) {
  return (
    <Shell>
      <h1 className="text-[18px] font-semibold text-slate-900">No hay conexión con el servidor</h1>
      <p className="mb-5 mt-2 text-[12px] leading-relaxed text-slate-500">
        La web no encuentra la API de Turonet Lab. Arranca el proyecto con <code className="rounded bg-slate-100 px-1">npm run dev</code> (o <code className="rounded bg-slate-100 px-1">npm start</code> en el servidor) y vuelve a intentarlo.
      </p>
      <Button variant="primary" onClick={onRetry} className="w-full">Reintentar</Button>
    </Shell>
  )
}
