import { useId, useState } from 'react'
import { motion } from 'framer-motion'
import { ease, formatNumber, useMeasure } from './ui.jsx'

/** Smooth curve through points (Catmull-Rom converted to cubic Bézier). */
export function smoothPath(points, bottom = Infinity) {
  if (points.length < 2) return ''
  // Control points may not go below the baseline, so the curve never dips under zero.
  const cy = (y) => Math.min(y, bottom)
  let d = `M ${points[0][0]},${points[0][1]}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[i + 2] || p2
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = cy(p1[1] + (p2[1] - p0[1]) / 6)
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = cy(p2[1] - (p3[1] - p1[1]) / 6)
    d += ` C ${c1x},${c1y} ${c2x},${c2y} ${p2[0]},${p2[1]}`
  }
  return d
}

function toPoints(data, w, h, pad = 4, min, max) {
  const lo = min ?? Math.min(...data)
  const hi = max ?? Math.max(...data)
  const range = hi - lo || 1
  return data.map((v, i) => [
    (i / (data.length - 1)) * w,
    pad + (1 - (v - lo) / range) * (h - pad * 2),
  ])
}

/** Small line with soft area under it (stat cards). */
export function Sparkline({ data, color = '#6366f1', height = 40 }) {
  const id = useId()
  const w = 120
  const pts = toPoints(data, w, height)
  const line = smoothPath(pts)
  const area = `${line} L ${w},${height} L 0,${height} Z`
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="h-10 w-full overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <motion.path d={area} fill={`url(#${id})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6, duration: 0.8 }} />
      <motion.path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.4, ease }}
      />
    </svg>
  )
}

/** Row of thin bars that grow in one after another. */
export function MiniBars({ data, color = '#6366f1', highlightLast = true }) {
  const max = Math.max(...data)
  return (
    <div className="flex h-10 items-end gap-[3px]">
      {data.map((v, i) => (
        <motion.span
          key={i}
          className="w-[5px] rounded-full"
          style={{ background: color, opacity: highlightLast && i < data.length - 4 ? 0.35 : 1 }}
          initial={{ height: 0 }}
          animate={{ height: `${(v / max) * 100}%` }}
          transition={{ duration: 0.7, delay: 0.3 + i * 0.035, ease }}
        />
      ))}
    </div>
  )
}

/** Main chart: one or more smooth series, gradient area, hover tooltip. */
export function LineChart({ series, labels, height = 220, valueSuffix = '' }) {
  const [ref, width] = useMeasure()
  const [hover, setHover] = useState(null)
  const gid = useId()
  const padL = 40
  const padB = 26
  const padT = 10
  const w = Math.max(width - padL, 10)
  const h = height - padB - padT
  const all = series.flatMap((s) => s.data)
  const max = Math.ceil(Math.max(...all) / 10) * 10 * 1.1
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(max * t))
  const key = labels.join('|')

  const pointsFor = (data) => data.map((v, i) => [padL + (i / (data.length - 1)) * w, padT + (1 - v / max) * h])

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left - padL
    const i = Math.round((x / w) * (labels.length - 1))
    setHover(i >= 0 && i < labels.length ? i : null)
  }

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} onMouseMove={onMove} onMouseLeave={() => setHover(null)} className="overflow-visible">
          <defs>
            {series.map((s, si) => (
              <linearGradient key={si} id={`${gid}-${si}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={si === 0 ? 0.22 : 0.08} />
                <stop offset="100%" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {ticks.map((t) => {
            const y = padT + (1 - t / max) * h
            return (
              <g key={t}>
                <line x1={padL} x2={padL + w} y1={y} y2={y} style={{ stroke: "var(--chart-grid)" }} strokeDasharray="3 4" />
                <text x={padL - 10} y={y + 4} textAnchor="end" className="fill-slate-400 text-[10px]">
                  {t >= 1000 ? `${Math.round(t / 1000)}k` : t}
                </text>
              </g>
            )
          })}
          {labels.map((l, i) => (
            <text key={l + i} x={padL + (i / (labels.length - 1)) * w} y={height - 6} textAnchor="middle" className="fill-slate-400 text-[10px]">
              {l}
            </text>
          ))}
          {series.map((s, si) => {
            const pts = pointsFor(s.data)
            const line = smoothPath(pts, padT + h)
            const area = `${line} L ${padL + w},${padT + h} L ${padL},${padT + h} Z`
            return (
              <g key={`${key}-${si}`}>
                <motion.path d={area} fill={`url(#${gid}-${si})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.5 }} />
                <motion.path
                  d={line}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={si === 0 ? 2.5 : 2}
                  strokeDasharray={s.dashed ? '5 5' : undefined}
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 1.3, ease, delay: si * 0.15 }}
                />
              </g>
            )
          })}
          {hover !== null && (
            <g>
              <line x1={padL + (hover / (labels.length - 1)) * w} x2={padL + (hover / (labels.length - 1)) * w} y1={padT} y2={padT + h} stroke="#c7d2fe" />
              {series.map((s, si) => {
                const [x, y] = pointsFor(s.data)[hover]
                return <circle key={si} cx={x} cy={y} r="4.5" fill="white" stroke={s.color} strokeWidth="2.5" />
              })}
            </g>
          )}
        </svg>
      )}
      {hover !== null && width > 0 && (
        <div
          className="pointer-events-none absolute -translate-x-1/2 rounded-xl bg-slate-900 px-3 py-2 text-[11px] text-white shadow-xl"
          style={{ left: padL + (hover / (labels.length - 1)) * w, top: -8 }}
        >
          <div className="mb-1 font-medium text-slate-300">{labels[hover]}</div>
          {series.map((s) => (
            <div key={s.label} className="flex items-center gap-2 whitespace-nowrap">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
              {s.label}: <b>{formatNumber(s.data[hover])}{valueSuffix}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Arc made of ticks that light up in sequence (like a speedometer). */
export function RadialGauge({ value, size = 200, children }) {
  const n = 46
  const c = size / 2
  const r1 = size * 0.36
  const r2 = size * 0.46
  const start = -130
  const sweep = 260
  return (
    <div className="relative mx-auto" style={{ width: size, height: size * 0.82 }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} className="absolute inset-0">
        {Array.from({ length: n }).map((_, i) => {
          const t = i / (n - 1)
          const a = ((start + t * sweep - 90) * Math.PI) / 180
          const on = t <= value
          const hue = 245 - t * 55
          return (
            <motion.line
              key={i}
              x1={c + r1 * Math.cos(a)}
              y1={c + r1 * Math.sin(a)}
              x2={c + r2 * Math.cos(a)}
              y2={c + r2 * Math.sin(a)}
              strokeWidth="4"
              strokeLinecap="round"
              initial={{ stroke: '#e2e8f0' }}
              animate={{ stroke: on ? `hsl(${hue} 85% 62%)` : '#e2e8f0' }}
              transition={{ delay: 0.3 + i * 0.02, duration: 0.3 }}
            />
          )
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pt-4">{children}</div>
    </div>
  )
}

/** Donut split into colored segments with small gaps. */
export function Donut({ segments, size = 150, thickness = 16, children }) {
  const r = (size - thickness) / 2
  const C = 2 * Math.PI * r
  const total = segments.reduce((a, s) => a + s.value, 0)
  const gap = 4
  let offset = 0
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: "var(--chart-track)" }} strokeWidth={thickness} />
        {segments.map((s, i) => {
          const len = Math.max((s.value / total) * C - gap, 0)
          const el = (
            <motion.circle
              key={s.label}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth={thickness}
              strokeLinecap="round"
              strokeDashoffset={-offset}
              initial={{ strokeDasharray: `0 ${C}` }}
              animate={{ strokeDasharray: `${len} ${C}` }}
              transition={{ duration: 1, delay: 0.3 + i * 0.15, ease }}
            />
          )
          offset += (s.value / total) * C
          return el
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  )
}

/** Single progress ring with the percentage in the middle. */
export function Ring({ value, color = '#6366f1', size = 84, stroke = 8, children }) {
  const r = (size - stroke) / 2
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: "var(--chart-track)" }} strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: value }}
          transition={{ duration: 1.2, delay: 0.3, ease }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  )
}

/** Live line for dark panels; the path morphs smoothly as new points arrive. */
export function LiveLine({ data, color = '#5eead4', height = 90, min, max }) {
  const [ref, width] = useMeasure()
  const gid = useId()
  const pts = width ? toPoints(data, width, height, 8, min, max) : []
  const line = pts.length ? smoothPath(pts, height - 8) : ''
  const area = line ? `${line} L ${width},${height} L 0,${height} Z` : ''
  return (
    <div ref={ref} className="w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} className="overflow-visible">
          <defs>
            <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.35" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
            <filter id={`${gid}-glow`} x="-20%" y="-50%" width="140%" height="200%">
              <feGaussianBlur stdDeviation="3" result="b" />
              <feMerge>
                <feMergeNode in="b" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {[0.25, 0.5, 0.75].map((t) => (
            <line key={t} x1="0" x2={width} y1={height * t} y2={height * t} stroke="rgba(148,163,255,0.12)" />
          ))}
          <motion.path animate={{ d: area }} transition={{ duration: 0.8, ease: 'easeInOut' }} fill={`url(#${gid})`} />
          <motion.path
            animate={{ d: line }}
            transition={{ duration: 0.8, ease: 'easeInOut' }}
            fill="none"
            stroke={color}
            strokeWidth="2"
            filter={`url(#${gid}-glow)`}
          />
          {pts.length > 0 && (
            <motion.circle
              animate={{ cx: pts[pts.length - 1][0], cy: pts[pts.length - 1][1] }}
              transition={{ duration: 0.8, ease: 'easeInOut' }}
              r="4"
              fill={color}
              stroke="#141c4d"
              strokeWidth="2"
            />
          )}
        </svg>
      )}
    </div>
  )
}

/**
 * Line chart over time for historical data. points: [{ time (s), ...values }],
 * series: [{ key, label, color }]. Missing values (null) leave a gap, e.g. while a machine was off.
 * format(v) formats values (axis + tooltip); timeLabel(t) formats the time axis.
 */
export function TimeChart({ points, series, height = 150, format = (v) => formatNumber(v), timeLabel, yMax, area = true, bytes = false }) {
  const [ref, width] = useMeasure()
  const [hover, setHover] = useState(null)
  const gid = useId()
  const padL = 46
  const padR = 8
  const padT = 8
  const padB = 22
  const w = Math.max(width - padL - padR, 10)
  const h = height - padT - padB
  const n = points.length

  const values = points.flatMap((p) => series.map((s) => p[s.key])).filter((v) => v != null)
  const dataMax = values.length ? Math.max(...values) : 0
  // Bytes: round the axis in 1024 steps (1 MB/s, not 977 KB/s)
  const unit = bytes && dataMax > 0 ? Math.pow(1024, Math.floor(Math.log(dataMax) / Math.log(1024))) : 1
  const top = yMax ?? niceMax(dataMax / unit) * unit
  const x = (i) => padL + (n > 1 ? (i / (n - 1)) * w : w / 2)
  const y = (v) => padT + (1 - Math.min(v, top) / (top || 1)) * h

  // One path per run of consecutive values (a gap where data is missing)
  const segments = (key) => {
    const out = []
    let cur = []
    points.forEach((p, i) => {
      if (p[key] == null) {
        if (cur.length) out.push(cur)
        cur = []
      } else cur.push([x(i), y(p[key]), i])
    })
    if (cur.length) out.push(cur)
    return out
  }
  const lineOf = (seg) => seg.map(([px, py], i) => `${i ? 'L' : 'M'} ${px},${py}`).join(' ')

  const tickCount = Math.max(2, Math.min(6, Math.floor(w / 90)))
  const xTicks = n > 1 ? Array.from({ length: tickCount }, (_, k) => Math.round((k / (tickCount - 1)) * (n - 1))) : []

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const i = Math.round(((e.clientX - rect.left - padL) / w) * (n - 1))
    setHover(i >= 0 && i < n ? i : null)
  }

  if (!n) return <div className="flex items-center justify-center text-[12px] text-slate-400" style={{ height }}>Sin datos</div>
  const hp = hover != null ? points[hover] : null

  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} onMouseMove={onMove} onMouseLeave={() => setHover(null)} onTouchStart={(e) => onMove(e.touches[0] ? { currentTarget: e.currentTarget, clientX: e.touches[0].clientX } : e)} className="overflow-visible">
          <defs>
            {series.map((s, si) => (
              <linearGradient key={si} id={`${gid}-${si}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.25" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {[0, 0.5, 1].map((t) => (
            <g key={t}>
              <line x1={padL} x2={padL + w} y1={padT + (1 - t) * h} y2={padT + (1 - t) * h} style={{ stroke: 'var(--chart-grid)' }} strokeDasharray="3 4" />
              <text x={padL - 6} y={padT + (1 - t) * h + 3} textAnchor="end" className="fill-slate-400 text-[9px]">{format(top * t, true)}</text>
            </g>
          ))}
          {xTicks.map((i, k) => (
            <text key={k} x={x(i)} y={height - 6} textAnchor={k === 0 ? 'start' : k === xTicks.length - 1 ? 'end' : 'middle'} className="fill-slate-400 text-[9px]">
              {timeLabel ? timeLabel(points[i].time) : ''}
            </text>
          ))}
          {series.map((s, si) =>
            segments(s.key).map((seg, gi) => (
              <g key={`${si}-${gi}`}>
                {area && si === 0 && seg.length > 1 && (
                  <path d={`${lineOf(seg)} L ${seg[seg.length - 1][0]},${padT + h} L ${seg[0][0]},${padT + h} Z`} fill={`url(#${gid}-${si})`} />
                )}
                {seg.length === 1 ? (
                  <circle cx={seg[0][0]} cy={seg[0][1]} r="1.5" fill={s.color} />
                ) : (
                  <path d={lineOf(seg)} fill="none" stroke={s.color} strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
                )}
              </g>
            )),
          )}
          {hp && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + h} stroke="#a5b4fc" strokeDasharray="2 3" />
              {series.map((s, si) => (hp[s.key] == null ? null : <circle key={si} cx={x(hover)} cy={y(hp[s.key])} r="3.5" fill="white" stroke={s.color} strokeWidth="2" />))}
            </g>
          )}
        </svg>
      )}
      {hp && width > 0 && (
        <div
          className="pointer-events-none absolute z-10 rounded-xl bg-slate-900 px-3 py-2 text-[11px] text-white shadow-xl"
          style={{ left: Math.min(Math.max(x(hover) - 70, 0), width - 150), top: -4, minWidth: 140 }}
        >
          <div className="mb-1 font-medium text-slate-300">{new Date(hp.time * 1000).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
          {series.map((s) => (
            <div key={s.key} className="flex items-center gap-2 whitespace-nowrap">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
              {s.label}: <b>{hp[s.key] == null ? 'sin datos' : format(hp[s.key])}</b>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Round axis maximum (1, 2, 2.5, 5 × 10^n) above the data. */
function niceMax(v) {
  if (!v || v <= 0) return 1
  const exp = Math.pow(10, Math.floor(Math.log10(v)))
  const f = v / exp
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10
  return nice * exp
}
