import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { TimeChart } from './charts.jsx'
import { api, formatBytes } from '../data.jsx'

const RANGES = [
  { id: 'hour', label: '1 h' },
  { id: 'day', label: '24 h' },
  { id: 'week', label: '7 días' },
  { id: 'month', label: '30 días' },
  { id: 'year', label: '1 año' },
]

const TIME_LABEL = {
  hour: (t) => new Date(t * 1000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
  day: (t) => new Date(t * 1000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
  week: (t) => new Date(t * 1000).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }),
  month: (t) => new Date(t * 1000).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }),
  year: (t) => new Date(t * 1000).toLocaleDateString('es-ES', { month: 'short', year: '2-digit' }),
}

const pct = (v, axis) => `${axis ? Math.round(v) : v.toFixed(v < 10 ? 1 : 0).replace('.', ',')}%`
const bytes = (v) => formatBytes(v, 1)
const rate = (v, axis) => (axis && v === 0 ? '0' : `${formatBytes(v, 1)}/s`)

function stats(points, key) {
  const vals = points.map((p) => p[key]).filter((v) => v != null)
  if (!vals.length) return null
  return { avg: vals.reduce((a, b) => a + b, 0) / vals.length, max: Math.max(...vals) }
}

function ChartCard({ title, summary, children }) {
  return (
    <div className="rounded-2xl bg-white/60 p-3 ring-1 ring-slate-100">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="text-[12px] font-semibold text-slate-800">{title}</p>
        {summary && <p className="text-[10px] text-slate-500">{summary}</p>}
      </div>
      {children}
    </div>
  )
}

/**
 * Historical charts from Proxmox (CPU, RAM, network, disk) for one machine (type + vmid) or for the node.
 * wide: two columns of charts (page) instead of one (side panel).
 */
export default function HistoryCharts({ node, type, vmid, wide = false }) {
  const [range, setRange] = useState('day')
  const [points, setPoints] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let alive = true
    const path = type ? `/proxmox/history/${node}/${type}/${vmid}` : `/proxmox/history/${node}`
    const load = (first) => {
      if (first) setLoading(true)
      api('GET', `${path}?timeframe=${range}`)
        .then((p) => {
          if (!alive) return
          setPoints(p.map((x) => ({ ...x, cpuPct: x.cpu == null ? null : x.cpu * 100, iowaitPct: x.iowait == null ? null : x.iowait * 100 })))
          setError(null)
        })
        .catch((e) => alive && setError(e.message))
        .finally(() => alive && setLoading(false))
    }
    load(true)
    // The last hour changes every minute; longer ranges only every few minutes
    const id = setInterval(() => load(false), range === 'hour' ? 60000 : 300000)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [node, type, vmid, range])

  const pts = points || []
  const tl = TIME_LABEL[range]
  const maxmem = Math.max(0, ...pts.map((p) => p.maxmem || 0)) || undefined
  const maxdisk = Math.max(0, ...pts.map((p) => p.maxdisk || 0)) || undefined
  const s = {
    cpu: stats(pts, 'cpuPct'),
    mem: stats(pts, 'mem'),
    netin: stats(pts, 'netin'),
    netout: stats(pts, 'netout'),
    read: stats(pts, 'diskread'),
    write: stats(pts, 'diskwrite'),
    disk: stats(pts, 'disk'),
  }
  const hasDiskIO = pts.some((p) => p.diskread != null || p.diskwrite != null)
  const empty = points && !s.cpu && !s.mem

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-xl bg-slate-100/80 p-1">
          {RANGES.map((r) => (
            <button
              key={r.id}
              onClick={() => setRange(r.id)}
              className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${range === r.id ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              {r.label}
            </button>
          ))}
        </div>
        {loading && <Loader2 size={14} className="animate-spin text-slate-400" />}
      </div>

      {error ? (
        <p className="rounded-xl bg-rose-50 px-3 py-2.5 text-[12px] text-rose-700">No se pudo leer el historial: {error}</p>
      ) : !points ? (
        <p className="flex items-center gap-2 py-8 text-[12px] text-slate-500"><Loader2 size={14} className="animate-spin" /> Cargando historial…</p>
      ) : empty ? (
        <p className="rounded-xl bg-slate-50 px-3 py-6 text-center text-[12px] text-slate-500">Sin datos en este periodo: la máquina estuvo apagada.</p>
      ) : (
        <div className={`grid grid-cols-1 gap-3 ${wide ? 'lg:grid-cols-2' : ''}`}>
          <ChartCard title="CPU" summary={s.cpu && `media ${pct(s.cpu.avg)} · máx. ${pct(s.cpu.max)}`}>
            <TimeChart points={pts} series={[{ key: 'cpuPct', label: 'CPU', color: '#6366f1' }]} yMax={s.cpu && s.cpu.max > 50 ? 100 : undefined} format={pct} timeLabel={tl} />
          </ChartCard>
          <ChartCard title="Memoria RAM" summary={s.mem && `media ${bytes(s.mem.avg)} · máx. ${bytes(s.mem.max)}${maxmem ? ` de ${bytes(maxmem)}` : ''}`}>
            <TimeChart points={pts} series={[{ key: 'mem', label: 'RAM usada', color: '#8b5cf6' }]} yMax={maxmem} format={bytes} timeLabel={tl} />
          </ChartCard>
          <ChartCard title="Red" summary={s.netin && `media ↓ ${rate(s.netin.avg)} · ↑ ${rate(s.netout?.avg || 0)}`}>
            <TimeChart
              points={pts}
              series={[
                { key: 'netin', label: 'Entrada', color: '#0ea5e9' },
                { key: 'netout', label: 'Salida', color: '#f59e0b' },
              ]}
              format={rate}
              timeLabel={tl}
              bytes
            />
          </ChartCard>
          {hasDiskIO ? (
            <ChartCard title="Disco (lectura / escritura)" summary={s.write && `media ↓ ${rate(s.read?.avg || 0)} · ↑ ${rate(s.write.avg)}`}>
              <TimeChart
                points={pts}
                series={[
                  { key: 'diskread', label: 'Lectura', color: '#10b981' },
                  { key: 'diskwrite', label: 'Escritura', color: '#f43f5e' },
                ]}
                format={rate}
                timeLabel={tl}
                bytes
              />
            </ChartCard>
          ) : (
            <ChartCard title="Disco del sistema" summary={s.disk && `${bytes(s.disk.max)}${maxdisk ? ` de ${bytes(maxdisk)}` : ''}`}>
              <TimeChart points={pts} series={[{ key: 'disk', label: 'Usado', color: '#10b981' }]} yMax={maxdisk} format={bytes} timeLabel={tl} />
            </ChartCard>
          )}
        </div>
      )}
    </div>
  )
}
