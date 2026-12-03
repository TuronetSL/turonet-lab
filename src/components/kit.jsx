import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { CircleAlert, CircleCheck, Info, MoreHorizontal, X, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { ease } from './ui.jsx'

// ——— Buttons ———
const VARIANTS = {
  primary: 'bg-indigo-600 text-white shadow-lg shadow-indigo-300/40 hover:bg-indigo-500',
  secondary: 'bg-white/75 text-slate-700 ring-1 ring-white shadow-sm hover:bg-white hover:text-slate-900 backdrop-blur',
  danger: 'bg-rose-500 text-white shadow-lg shadow-rose-200/60 hover:bg-rose-600',
  ghost: 'text-slate-600 hover:bg-slate-100/80',
  dark: 'bg-slate-900 text-white hover:bg-slate-800',
  soft: 'bg-indigo-50 text-indigo-600 hover:bg-indigo-100',
}

export function Button({ variant = 'secondary', size = 'md', icon: Icon, children, className = '', type = 'button', ...props }) {
  const sizes = { sm: 'px-3 py-1.5 text-[11px]', md: 'px-4 py-2 text-[12px]' }
  return (
    <motion.button
      type={type}
      whileTap={{ scale: 0.97 }}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors disabled:pointer-events-none disabled:opacity-50 ${VARIANTS[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {Icon && <Icon size={size === 'sm' ? 13 : 14} />}
      {children}
    </motion.button>
  )
}

export function IconButton({ icon: Icon, label, tone = 'default', className = '', ...props }) {
  const tones = {
    default: 'text-slate-400 hover:bg-slate-100 hover:text-slate-700',
    danger: 'text-slate-400 hover:bg-rose-50 hover:text-rose-600',
    primary: 'text-slate-400 hover:bg-indigo-50 hover:text-indigo-600',
  }
  return (
    <button type="button" title={label} aria-label={label} className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${tones[tone]} ${className}`} {...props}>
      <Icon size={15} />
    </button>
  )
}

// ——— Form controls ———
export const inputCls =
  'w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-[13px] text-slate-800 placeholder:text-slate-400 transition focus:border-indigo-400 focus:outline-none focus:ring-4 focus:ring-indigo-100 disabled:bg-slate-50 disabled:text-slate-400'

export function Field({ label, error, hint, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-1.5 block text-[12px] font-medium text-slate-600">{label}</span>}
      {children}
      {error ? (
        <span className="mt-1 block text-[11px] text-rose-500">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-[11px] text-slate-400">{hint}</span>
      ) : null}
    </label>
  )
}

export function Input({ className = '', invalid, ...props }) {
  return <input className={`${inputCls} ${invalid ? '!border-rose-300 focus:!ring-rose-100' : ''} ${className}`} {...props} />
}

export function Textarea({ className = '', ...props }) {
  return <textarea className={`${inputCls} min-h-[80px] resize-y ${className}`} {...props} />
}

export function Select({ className = '', children, ...props }) {
  return (
    <div className={`relative ${className}`}>
      <select className={`${inputCls} cursor-pointer appearance-none pr-8`} {...props}>
        {children}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
    </div>
  )
}

export function Toggle({ checked, onChange, label, size = 'md' }) {
  const w = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11'
  const k = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'
  const move = size === 'sm' ? 16 : 20
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center gap-2.5 text-[12px] font-medium text-slate-600"
    >
      <span className={`relative inline-flex shrink-0 items-center rounded-full p-0.5 transition-colors ${w} ${checked ? 'bg-indigo-600' : 'bg-slate-200'}`}>
        <motion.span animate={{ x: checked ? move : 0 }} transition={{ type: 'spring', stiffness: 500, damping: 32 }} className={`rounded-full bg-white shadow ${k}`} />
      </span>
      {label}
    </button>
  )
}

export function Checkbox({ checked, indeterminate, onChange, label }) {
  const ref = useRef(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!indeterminate
  }, [indeterminate])
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      onClick={(e) => e.stopPropagation()}
      className="h-4 w-4 cursor-pointer rounded border-slate-300 accent-indigo-600"
    />
  )
}

// ——— Overlays (rendered in a portal so page transforms don't affect them) ———
function useEscape(open, onClose) {
  useEffect(() => {
    if (!open) return
    const h = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
}

export function Modal({ open, onClose, title, subtitle, children, footer, width = 'max-w-lg' }) {
  useEscape(open, onClose)
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto p-4 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.3, ease }}
            className={`relative my-8 w-full ${width} rounded-3xl border border-white bg-white/95 shadow-2xl backdrop-blur-xl`}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-[16px] font-semibold text-slate-900">{title}</h2>
                {subtitle && <p className="mt-0.5 text-[12px] text-slate-500">{subtitle}</p>}
              </div>
              <IconButton icon={X} label="Cerrar" onClick={onClose} />
            </div>
            <div className="px-6 py-5">{children}</div>
            {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-6 py-4">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

export function Drawer({ open, onClose, title, subtitle, children, footer }) {
  useEscape(open, onClose)
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[100]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-slate-900/25 backdrop-blur-sm" onClick={onClose} />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.35, ease }}
            className="absolute bottom-0 right-0 top-0 flex w-full max-w-md flex-col border-l border-white bg-white/95 shadow-2xl backdrop-blur-xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
              <div className="min-w-0">
                <h2 className="truncate text-[16px] font-semibold text-slate-900">{title}</h2>
                {subtitle && <p className="mt-0.5 text-[12px] text-slate-500">{subtitle}</p>}
              </div>
              <IconButton icon={X} label="Cerrar" onClick={onClose} />
            </div>
            <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
            {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-6 py-4">{footer}</div>}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

// ——— Toasts ———
const ToastCtx = createContext(() => {})

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const toast = useCallback((message, type = 'success') => {
    const id = Math.random().toString(36).slice(2)
    setToasts((t) => [...t, { id, message, type }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200)
  }, [])
  const icons = { success: CircleCheck, error: CircleAlert, info: Info }
  const colors = { success: 'text-emerald-500', error: 'text-rose-500', info: 'text-indigo-500' }
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      {createPortal(
        <div className="pointer-events-none fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 z-[200] flex w-max max-w-[92vw] -translate-x-1/2 flex-col items-center gap-2 md:bottom-5">
          <AnimatePresence>
            {toasts.map((t) => {
              const Icon = icons[t.type]
              return (
                <motion.div
                  key={t.id}
                  layout
                  initial={{ opacity: 0, y: 16, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, x: 40 }}
                  className="pointer-events-auto flex items-center gap-2.5 rounded-2xl bg-slate-900 px-4 py-3 text-[12px] font-medium text-white shadow-2xl"
                >
                  <Icon size={16} className={colors[t.type]} />
                  {t.message}
                </motion.div>
              )
            })}
          </AnimatePresence>
        </div>,
        document.body,
      )}
    </ToastCtx.Provider>
  )
}

export const useToast = () => useContext(ToastCtx)

// ——— Confirm dialog (promise based) ———
const ConfirmCtx = createContext(() => Promise.resolve(false))

export function ConfirmProvider({ children }) {
  const [req, setReq] = useState(null)
  const confirm = useCallback((opts) => new Promise((resolve) => setReq({ ...opts, resolve })), [])
  const close = (result) => {
    req?.resolve(result)
    setReq(null)
  }
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Modal
        open={!!req}
        onClose={() => close(false)}
        title={req?.title}
        width="max-w-md"
        footer={
          <>
            <Button onClick={() => close(false)}>Cancelar</Button>
            <Button variant={req?.danger === false ? 'primary' : 'danger'} onClick={() => close(true)}>
              {req?.confirmText || 'Eliminar'}
            </Button>
          </>
        }
      >
        <p className="text-[13px] leading-relaxed text-slate-600">{req?.message}</p>
      </Modal>
    </ConfirmCtx.Provider>
  )
}

export const useConfirm = () => useContext(ConfirmCtx)

// ——— Misc ———
export function ActionsMenu({ items, onOpenChange }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => onOpenChange?.(open), [open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return
    const h = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  return (
    <div ref={ref} className="relative">
      <IconButton icon={MoreHorizontal} label="Acciones" onClick={() => setOpen((o) => !o)} />
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -4 }}
            transition={{ duration: 0.12 }}
            className="absolute right-0 z-40 mt-1 w-44 origin-top-right rounded-2xl border border-white bg-white/95 p-1 shadow-xl backdrop-blur"
          >
            {items.filter(Boolean).map((it) => (
              <button
                key={it.label}
                type="button"
                onClick={() => {
                  setOpen(false)
                  it.onClick()
                }}
                className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[12px] ${it.danger ? 'text-rose-600 hover:bg-rose-50' : 'text-slate-700 hover:bg-indigo-50'}`}
              >
                {it.icon && <it.icon size={14} />}
                {it.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="glass flex flex-col items-center gap-2 px-6 py-14 text-center">
      <span className="mb-1 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-400">
        <Icon size={22} />
      </span>
      <p className="text-[14px] font-semibold text-slate-800">{title}</p>
      {text && <p className="max-w-sm text-[12px] text-slate-500">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </motion.div>
  )
}

export function Pagination({ page, pages, onChange, total, label = 'resultados' }) {
  if (pages <= 1) return <p className="px-1 text-[11px] text-slate-400">{total} {label}</p>
  return (
    <div className="flex items-center justify-between px-1">
      <p className="text-[11px] text-slate-400">{total} {label} · página {page} de {pages}</p>
      <div className="flex items-center gap-1">
        <IconButton icon={ChevronLeft} label="Anterior" onClick={() => onChange(Math.max(1, page - 1))} disabled={page === 1} />
        {Array.from({ length: pages }, (_, i) => i + 1)
          .filter((p) => p === 1 || p === pages || Math.abs(p - page) <= 1)
          .map((p, i, arr) => (
            <span key={p} className="flex items-center">
              {i > 0 && arr[i - 1] !== p - 1 && <span className="px-1 text-slate-300">…</span>}
              <button
                type="button"
                onClick={() => onChange(p)}
                className={`h-8 min-w-8 rounded-lg px-2 text-[12px] font-medium ${p === page ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100'}`}
              >
                {p}
              </button>
            </span>
          ))}
        <IconButton icon={ChevronRight} label="Siguiente" onClick={() => onChange(Math.min(pages, page + 1))} disabled={page === pages} />
      </div>
    </div>
  )
}

/** Shared table look. */
export const th = 'px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-400'
export const td = 'px-4 py-3 text-[12px] text-slate-700'

export function SearchInput({ value, onChange, placeholder, className = '', inputRef }) {
  return (
    <label className={`flex items-center gap-2 rounded-full bg-white/75 px-4 py-2 ring-1 ring-white shadow-sm backdrop-blur ${className}`}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2.2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full min-w-0 bg-transparent text-[12px] text-slate-700 placeholder:text-slate-400 focus:outline-none"
      />
      {value && (
        <button type="button" onClick={() => onChange('')} className="text-slate-400 hover:text-slate-600" aria-label="Limpiar búsqueda">
          <X size={13} />
        </button>
      )}
    </label>
  )
}
