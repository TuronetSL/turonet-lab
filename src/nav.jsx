import { createContext, useCallback, useContext, useEffect, useState } from 'react'

export const PAGES = ['dashboard', 'maquinas', 'asignaturas', 'horario', 'tareas', 'calendario', 'apuntes', 'estudio', 'ajustes', 'subredes', 'conversor', 'diagnostico', 'monitor', 'inventario', 'mapa', 'chuletas', 'wol']

const NavCtx = createContext(null)

function pageFromHash() {
  const p = window.location.hash.replace(/^#\/?/, '')
  return PAGES.includes(p) ? p : 'dashboard'
}

export function NavProvider({ children }) {
  const [route, setRoute] = useState(() => ({ page: pageFromHash(), params: {}, key: 0 }))

  useEffect(() => {
    const onHash = () => {
      const page = pageFromHash()
      setRoute((r) => (r.page === page ? r : { page, params: {}, key: r.key + 1 }))
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const navigate = useCallback((page, params = {}) => {
    setRoute((r) => ({ page, params, key: r.key + 1 }))
    if (pageFromHash() !== page) window.location.hash = `/${page}`
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  return <NavCtx.Provider value={{ ...route, navigate }}>{children}</NavCtx.Provider>
}

export const useNav = () => useContext(NavCtx)
