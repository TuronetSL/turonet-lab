import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { animate, motion } from 'framer-motion'

export const ease = [0.22, 1, 0.36, 1]

export function formatNumber(value, decimals = 0) {
  try {
    return new Intl.NumberFormat('es-ES', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: 'always',
    }).format(value)
  } catch {
    return value.toFixed(decimals)
  }
}

/** Number that counts up from its previous value to the new one. */
export function CountUp({ value, decimals = 0, prefix = '', suffix = '', duration = 1.4 }) {
  const ref = useRef(null)
  const prev = useRef(0)

  useEffect(() => {
    const node = ref.current
    const controls = animate(prev.current, value, {
      duration,
      ease,
      onUpdate: (v) => {
        node.textContent = prefix + formatNumber(v, decimals) + suffix
      },
    })
    prev.current = value
    return () => controls.stop()
  }, [value, decimals, prefix, suffix, duration])

  return <span ref={ref}>{prefix + formatNumber(0, decimals) + suffix}</span>
}

/** Measures an element's width so SVG charts can draw at real pixel size. */
export function useMeasure() {
  const ref = useRef(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, width]
}

/** Glass card that fades in and lifts slightly on hover. */
export function GlassCard({ children, className = '', delay = 0, hover = true, dark = false }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay, ease }}
      whileHover={hover ? { y: -4, transition: { duration: 0.25 } } : undefined}
      className={`${dark ? 'glass-dark' : 'glass'} ${className}`}
    >
      {children}
    </motion.div>
  )
}

/** Page title: plain words plus one word in italic serif, like "Welcome back, *Name*". */
export function PageTitle({ children, accent, subtitle, breakLine = false }) {
  return (
    <div>
      <motion.h1
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease }}
        className="text-[34px] sm:text-[42px] leading-[1.05] font-semibold tracking-tight text-slate-900"
      >
        {children}
        {breakLine ? <br /> : ' '}
        <span className="font-serif italic font-normal text-indigo-400 text-[40px] sm:text-[50px]">
          {accent}
        </span>
      </motion.h1>
      {subtitle && <p className="mt-2 text-[13px] text-slate-500">{subtitle}</p>}
    </div>
  )
}

export function Pill({ children, tone = 'slate' }) {
  const tones = {
    green: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
    amber: 'bg-amber-50 text-amber-600 ring-amber-100',
    red: 'bg-rose-50 text-rose-600 ring-rose-100',
    blue: 'bg-indigo-50 text-indigo-600 ring-indigo-100',
    violet: 'bg-violet-50 text-violet-600 ring-violet-100',
    sky: 'bg-sky-50 text-sky-600 ring-sky-100',
    slate: 'bg-slate-50 text-slate-600 ring-slate-100',
  }
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ${tones[tone]}`}>
      {children}
    </span>
  )
}

export function StatusDot({ tone = 'green' }) {
  const colors = {
    green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-rose-500', blue: 'bg-indigo-500',
    violet: 'bg-violet-500', sky: 'bg-sky-500', slate: 'bg-slate-400',
  }
  return <span className={`h-1.5 w-1.5 rounded-full ${colors[tone]}`} />
}

export function SegmentedToggle({ options, value, onChange, id }) {
  return (
    <div className="flex rounded-full bg-slate-100/80 p-0.5 text-[11px] font-medium">
      {options.map((opt) => (
        <button
          key={opt.value}
          onClick={() => onChange(opt.value)}
          className="relative rounded-full px-3 py-1 text-slate-500 transition-colors"
        >
          {value === opt.value && (
            <motion.span
              layoutId={`seg-${id}`}
              className="absolute inset-0 rounded-full bg-white shadow-sm"
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            />
          )}
          <span className={`relative ${value === opt.value ? 'text-slate-900' : ''}`}>{opt.label}</span>
        </button>
      ))}
    </div>
  )
}
