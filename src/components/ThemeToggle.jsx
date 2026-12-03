import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Moon, Sun } from 'lucide-react'

const KEY = 'turonet-lab-theme'

export function applyTheme(theme, animate = false) {
  const root = document.documentElement
  if (animate) {
    root.classList.add('theme-transition')
    setTimeout(() => root.classList.remove('theme-transition'), 400)
  }
  root.classList.toggle('dark', theme === 'dark')
}

/** Sun/moon button. Remembers the choice; until you pick one it follows the system setting. */
export default function ThemeToggle() {
  const [theme, setTheme] = useState(() => (document.documentElement.classList.contains('dark') ? 'dark' : 'light'))

  // Follow the operating system while the user hasn't chosen
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (e) => {
      let saved = null
      try {
        saved = localStorage.getItem(KEY)
      } catch {
        /* ignore */
      }
      if (saved) return
      const t = e.matches ? 'dark' : 'light'
      applyTheme(t, true)
      setTheme(t)
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    applyTheme(next, true)
    setTheme(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      /* ignore */
    }
  }

  // The command palette (Ctrl K) can switch the theme too
  useEffect(() => {
    window.addEventListener('toggle-theme', toggle)
    return () => window.removeEventListener('toggle-theme', toggle)
  })

  const dark = theme === 'dark'
  return (
    <motion.button
      whileTap={{ scale: 0.9 }}
      onClick={toggle}
      className="glass relative flex h-10 w-10 items-center justify-center overflow-hidden !rounded-full"
      aria-label={dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      title={dark ? 'Modo claro' : 'Modo oscuro'}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          initial={{ y: 14, rotate: -90, opacity: 0 }}
          animate={{ y: 0, rotate: 0, opacity: 1 }}
          exit={{ y: -14, rotate: 90, opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="flex"
        >
          {dark ? <Sun size={16} className="text-amber-300" /> : <Moon size={16} className="text-slate-600" />}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  )
}
