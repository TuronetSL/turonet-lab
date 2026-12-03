import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'

// ——— HTTP ———
export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

export async function api(method, path, body) {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  let data = null
  try {
    data = await res.json()
  } catch {
    /* empty body */
  }
  if (res.status === 401 && path !== '/login') window.dispatchEvent(new Event('tl:unauthorized'))
  if (!res.ok) throw new ApiError(data?.error || `Error ${res.status}`, res.status)
  return data
}

// ——— Constants & formatters ———
export const TASK_STATUSES = [
  { id: 'pendiente', label: 'Pendiente', tone: 'amber' },
  { id: 'en_curso', label: 'En curso', tone: 'blue' },
  { id: 'entregada', label: 'Entregada', tone: 'violet' },
  { id: 'calificada', label: 'Calificada', tone: 'green' },
]
export const TASK_TYPES = [
  { id: 'practica', label: 'Práctica' },
  { id: 'examen', label: 'Examen' },
  { id: 'tarea', label: 'Tarea' },
  { id: 'proyecto', label: 'Proyecto' },
]
export const PRIORITIES = [
  { id: 'alta', label: 'Alta', tone: 'red' },
  { id: 'media', label: 'Media', tone: 'amber' },
  { id: 'baja', label: 'Baja', tone: 'slate' },
]
export const statusOf = (id) => TASK_STATUSES.find((s) => s.id === id) || TASK_STATUSES[0]
export const typeOf = (id) => TASK_TYPES.find((s) => s.id === id) || TASK_TYPES[0]
export const priorityOf = (id) => PRIORITIES.find((s) => s.id === id) || PRIORITIES[1]

export function formatBytes(b, decimals = 1) {
  if (!b) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(b) / Math.log(1024)))
  return `${(b / 1024 ** i).toFixed(i < 2 ? 0 : decimals).replace('.', ',')} ${units[i]}`
}

export function formatUptime(s) {
  if (!s) return '—'
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (d) return `${d} d ${h} h`
  if (h) return `${h} h ${m} min`
  return `${m} min`
}

export function formatMinutes(min) {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`
}

export function formatDate(d, opts = { day: 'numeric', month: 'short' }) {
  if (!d) return '—'
  const date = d.length === 10 ? new Date(`${d}T12:00:00`) : new Date(d)
  return date.toLocaleDateString('es-ES', opts)
}

/** Days from today to a YYYY-MM-DD date (negative = overdue). */
export function daysUntil(date) {
  if (!date) return null
  const a = new Date()
  a.setHours(0, 0, 0, 0)
  const b = new Date(`${date}T00:00:00`)
  return Math.round((b - a) / 86400000)
}

export function dueLabel(date) {
  const d = daysUntil(date)
  if (d === null) return 'Sin fecha'
  if (d < 0) return `Venció hace ${-d} día${d === -1 ? '' : 's'}`
  if (d === 0) return 'Hoy'
  if (d === 1) return 'Mañana'
  return `En ${d} días`
}

export const isOpen = (t) => t.status === 'pendiente' || t.status === 'en_curso'

// ——— Study data (SQLite through the API) ———
const DataCtx = createContext(null)

export function DataProvider({ children }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    try {
      setData(await api('GET', '/all'))
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  // When you come back to the tab, pick up changes made in the background (e.g. the hourly Moodle sync)
  useEffect(() => {
    let last = Date.now()
    const onFocus = () => {
      if (document.visibilityState === 'visible' && Date.now() - last > 60000) {
        last = Date.now()
        reload()
      }
    }
    document.addEventListener('visibilitychange', onFocus)
    return () => document.removeEventListener('visibilitychange', onFocus)
  }, [reload])

  const actions = useMemo(
    () => ({
      reload,
      async create(table, body) {
        const row = await api('POST', `/data/${table}`, body)
        setData((d) => ({ ...d, [table]: [row, ...d[table]] }))
        return row
      },
      async update(table, id, patch) {
        const row = await api('PUT', `/data/${table}/${id}`, patch)
        setData((d) => ({ ...d, [table]: d[table].map((x) => (x.id === id ? row : x)) }))
        return row
      },
      async remove(table, id) {
        await api('DELETE', `/data/${table}/${id}`)
        // The database cascades / nulls related rows, so reload to stay in sync
        if (table === 'subjects' || table === 'topics' || table === 'map_nodes') await reload()
        else setData((d) => ({ ...d, [table]: d[table].filter((x) => x.id !== id) }))
      },
      async saveVmMeta(vmid, patch) {
        const row = await api('PUT', `/vm_meta/${vmid}`, patch)
        setData((d) => ({ ...d, vm_meta: [...d.vm_meta.filter((m) => m.vmid !== vmid), row] }))
        return row
      },
      async saveSettings(patch) {
        const settings = await api('PUT', '/settings', patch)
        setData((d) => ({ ...d, settings }))
      },
      async importBackup(json) {
        setData(await api('POST', '/import', json))
      },
      async clearExamples() {
        setData(await api('POST', '/clear-examples'))
      },
      moodleStatus: () => api('GET', '/moodle'),
      async moodleSync() {
        const r = await api('POST', '/moodle/sync')
        setData(r.data)
        return r
      },
      async moodleSetCourse(course, subjectId) {
        const r = await api('PUT', '/moodle/course', { course, subject_id: subjectId })
        setData(r.data)
        return r.status
      },
    }),
    [reload],
  )

  const value = useMemo(() => ({ data, error, ...actions }), [data, error, actions])
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>
}

export const useData = () => useContext(DataCtx)

/** Handy lookups derived from the data. */
export function useLookups() {
  const { data } = useData()
  return useMemo(() => {
    const subjects = [...(data?.subjects || [])].sort((a, b) => a.id - b.id)
    return {
      subjects,
      subjectById: new Map(subjects.map((s) => [s.id, s])),
      vmMeta: new Map((data?.vm_meta || []).map((m) => [m.vmid, m])),
    }
  }, [data])
}

// ——— Proxmox (polled while the tab is visible) ———
const PveCtx = createContext(null)

export function ProxmoxProvider({ children }) {
  const [status, setStatus] = useState(null)
  const [nodes, setNodes] = useState([])
  const [vms, setVms] = useState([])
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState({}) // vmid -> action in progress
  const ipCache = useRef(new Map())

  const refresh = useCallback(async () => {
    try {
      const [n, r] = await Promise.all([api('GET', '/proxmox/nodes'), api('GET', '/proxmox/resources')])
      setNodes(n)
      setVms(r.sort((a, b) => a.vmid - b.vmid))
      setError('')
    } catch (e) {
      setError(e.message)
    } finally {
      setLoaded(true)
    }
  }, [])

  const checkStatus = useCallback(async () => {
    try {
      setStatus(await api('GET', '/status'))
    } catch (e) {
      setStatus({ connected: false, error: e.message })
    }
  }, [])

  useEffect(() => {
    checkStatus()
    refresh()
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') refresh()
    }, 5000)
    return () => clearInterval(id)
  }, [refresh, checkStatus])

  const power = useCallback(
    async (vm, action) => {
      setBusy((b) => ({ ...b, [vm.vmid]: action }))
      try {
        await api('POST', `/proxmox/power/${vm.node}/${vm.type}/${vm.vmid}/${action}`)
        ipCache.current.delete(vm.vmid)
        // Poll a few times so the new state shows up quickly
        for (let i = 0; i < 6; i++) {
          await new Promise((r) => setTimeout(r, 1500))
          await refresh()
        }
      } finally {
        setBusy((b) => {
          const n = { ...b }
          delete n[vm.vmid]
          return n
        })
      }
    },
    [refresh],
  )

  const getIps = useCallback(async (vm) => {
    const cached = ipCache.current.get(vm.vmid)
    if (cached && Date.now() - cached.at < 60000) return cached.value
    const value = await api('GET', `/proxmox/ips/${vm.node}/${vm.type}/${vm.vmid}`)
    ipCache.current.set(vm.vmid, { at: Date.now(), value })
    return value
  }, [])

  const rrd = useCallback((node, timeframe = 'hour') => api('GET', `/proxmox/rrd/${node}?timeframe=${timeframe}`), [])

  const snapshots = useMemo(() => {
    const base = (vm) => `/proxmox/snapshots/${vm.node}/${vm.type}/${vm.vmid}`
    return {
      list: (vm) => api('GET', base(vm)),
      create: (vm, body) => api('POST', base(vm), body),
      rollback: async (vm, name) => {
        const r = await api('POST', `${base(vm)}/${encodeURIComponent(name)}/rollback`)
        await refresh()
        return r
      },
      remove: (vm, name) => api('DELETE', `${base(vm)}/${encodeURIComponent(name)}`),
    }
  }, [refresh])

  const value = useMemo(
    () => ({ status, nodes, vms, error, loaded, busy, refresh, power, getIps, rrd, checkStatus, snapshots }),
    [status, nodes, vms, error, loaded, busy, refresh, power, getIps, rrd, checkStatus, snapshots],
  )
  return <PveCtx.Provider value={value}>{children}</PveCtx.Provider>
}

export const useProxmox = () => useContext(PveCtx)
