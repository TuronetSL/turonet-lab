import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Copy, Info, Plus, Trash2 } from 'lucide-react'
import { GlassCard, PageTitle, Pill, formatNumber } from '../../components/ui.jsx'
import { Button, IconButton, Input, td, th, useToast } from '../../components/kit.jsx'
import { bits, flsm, maskFromPrefix, parseInput, subnetInfo, toIp, vlsm } from '../../lib/ipv4.js'

const EXAMPLES = ['192.168.1.0/24', '192.168.10.77/26', '172.16.0.0/20', '10.0.0.0 255.255.255.0']

function useCopy() {
  const toast = useToast()
  return (text) =>
    navigator.clipboard?.writeText(text).then(
      () => toast(`${text} copiado`, 'info'),
      () => toast('No se pudo copiar', 'error'),
    )
}

function Value({ label, value, sub, mono = true }) {
  const copy = useCopy()
  return (
    <button onClick={() => copy(String(value))} className="group rounded-2xl bg-slate-50/80 px-4 py-3 text-left transition hover:bg-indigo-50" title="Copiar">
      <span className="flex items-center justify-between text-[11px] text-slate-500">
        {label}
        <Copy size={11} className="text-slate-300 opacity-0 transition group-hover:opacity-100" />
      </span>
      <span className={`mt-0.5 block text-[16px] font-semibold text-slate-900 ${mono ? 'font-mono' : ''}`}>{value}</span>
      {sub && <span className="block text-[11px] text-slate-400">{sub}</span>}
    </button>
  )
}

/** 32 bits split in octets; network part coloured, host part grey. */
function BinaryRow({ label, value, prefix }) {
  const b = bits(value)
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="w-20 text-[12px] font-medium text-slate-500">{label}</span>
      <span className="font-mono text-[13px] tracking-wide">
        {[0, 1, 2, 3].map((o) => (
          <span key={o}>
            {o > 0 && <span className="text-slate-300">.</span>}
            {b.slice(o * 8, o * 8 + 8).split('').map((c, i) => {
              const pos = o * 8 + i
              return <span key={i} className={pos < prefix ? 'font-semibold text-indigo-600' : 'text-slate-400'}>{c}</span>
            })}
          </span>
        ))}
      </span>
      <span className="font-mono text-[12px] text-slate-500">{toIp(value)}</span>
    </div>
  )
}

function SubnetTable({ rows, showName = false }) {
  return (
    <div className="overflow-x-auto rounded-2xl ring-1 ring-slate-100">
      <table className="w-full min-w-[720px]">
        <thead className="bg-slate-50/80">
          <tr>
            <th className={th}>#</th>
            {showName && <th className={th}>Nombre</th>}
            <th className={th}>Red</th>
            <th className={th}>Máscara</th>
            <th className={th}>Primer host</th>
            <th className={th}>Último host</th>
            <th className={th}>Broadcast</th>
            <th className={th}>Hosts</th>
          </tr>
        </thead>
        <tbody className="font-mono">
          {rows.map((s, i) => (
            <tr key={`${s.network}-${i}`} className="border-t border-slate-100">
              <td className={`${td} font-sans text-slate-400`}>{i + 1}</td>
              {showName && <td className={`${td} font-sans font-semibold`}>{s.name || '—'}<span className="block text-[10px] font-normal text-slate-400">pide {s.hosts} · sobran {s.waste}</span></td>}
              <td className={`${td} font-semibold text-slate-900`}>{toIp(s.network)}/{s.prefix}</td>
              <td className={td}>{toIp(s.mask)}</td>
              <td className={td}>{toIp(s.first)}</td>
              <td className={td}>{toIp(s.last)}</td>
              <td className={td}>{toIp(s.broadcast)}</td>
              <td className={`${td} font-sans`}>{formatNumber(s.usable)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Division({ info }) {
  const [mode, setMode] = useState('flsm')
  const [count, setCount] = useState('4')
  const [needs, setNeeds] = useState([
    { name: 'Ventas', hosts: '50' },
    { name: 'Administración', hosts: '20' },
    { name: 'IT', hosts: '10' },
    { name: 'Enlace router', hosts: '2' },
  ])
  const n = Math.max(1, parseInt(count, 10) || 1)
  const f = useMemo(() => flsm(info.network, info.prefix, n), [info.network, info.prefix, n])
  const v = useMemo(() => vlsm(info.network, info.prefix, needs.filter((x) => Number(x.hosts) > 0)), [info.network, info.prefix, needs])
  const setNeed = (i, k, val) => setNeeds((arr) => arr.map((x, j) => (j === i ? { ...x, [k]: val } : x)))

  return (
    <GlassCard hover={false} className="p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-slate-900">Dividir {toIp(info.network)}/{info.prefix} en subredes</h3>
          <p className="text-[12px] text-slate-500">FLSM: todas del mismo tamaño · VLSM: cada una del tamaño justo que necesita</p>
        </div>
        <div className="flex rounded-full bg-slate-100 p-0.5 text-[12px] font-medium">
          {[['flsm', 'Partes iguales (FLSM)'], ['vlsm', 'Por hosts (VLSM)']].map(([id, label]) => (
            <button key={id} onClick={() => setMode(id)} className="relative rounded-full px-3.5 py-1.5">
              {mode === id && <motion.span layoutId="subnet-mode" className="absolute inset-0 rounded-full bg-white shadow-sm" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
              <span className={`relative ${mode === id ? 'text-slate-900' : 'text-slate-500'}`}>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {mode === 'flsm' ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <label className="text-[12px] font-medium text-slate-600">¿Cuántas subredes necesitas?</label>
            <Input type="number" min="1" value={count} onChange={(e) => setCount(e.target.value)} className="!w-28" />
          </div>
          {f.error ? (
            <p className="rounded-xl bg-rose-50 px-4 py-3 text-[12px] text-rose-700">{f.error}</p>
          ) : (
            <>
              <p className="mb-3 flex items-start gap-2 rounded-xl bg-indigo-50/70 px-4 py-3 text-[12px] text-slate-600">
                <Info size={14} className="mt-0.5 shrink-0 text-indigo-500" />
                <span>
                  Para {n} subred{n === 1 ? '' : 'es'} hacen falta <b>{f.extra} bit{f.extra === 1 ? '' : 's'}</b> prestados (2<sup>{f.extra}</sup> = {f.total}): el prefijo pasa de /{info.prefix} a <b>/{f.newPrefix}</b> ({toIp(maskFromPrefix(f.newPrefix))}). Cada subred tiene {formatNumber(f.size)} direcciones y {formatNumber(f.subnets[0]?.usable ?? 0)} hosts útiles.
                </span>
              </p>
              <SubnetTable rows={f.subnets} />
              {f.truncated && <p className="mt-2 text-[11px] text-slate-400">Se muestran las primeras 256 de {formatNumber(f.total)}.</p>}
            </>
          )}
        </>
      ) : (
        <>
          <div className="mb-4 space-y-2">
            {needs.map((x, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input value={x.name} onChange={(e) => setNeed(i, 'name', e.target.value)} placeholder="Nombre (p. ej. Ventas)" className="!w-56" />
                <Input type="number" min="1" value={x.hosts} onChange={(e) => setNeed(i, 'hosts', e.target.value)} placeholder="Hosts" className="!w-28" />
                <span className="text-[11px] text-slate-400">hosts</span>
                <IconButton icon={Trash2} label="Quitar" tone="danger" onClick={() => setNeeds((arr) => arr.filter((_, j) => j !== i))} />
              </div>
            ))}
            <Button size="sm" icon={Plus} onClick={() => setNeeds((arr) => [...arr, { name: '', hosts: '' }])}>Añadir subred</Button>
          </div>
          {v.error && <p className="mb-3 rounded-xl bg-rose-50 px-4 py-3 text-[12px] text-rose-700">{v.error}</p>}
          {v.subnets.length > 0 && (
            <>
              <p className="mb-3 flex items-start gap-2 rounded-xl bg-indigo-50/70 px-4 py-3 text-[12px] text-slate-600">
                <Info size={14} className="mt-0.5 shrink-0 text-indigo-500" />
                <span>
                  Se asignan de mayor a menor. Cada una ocupa la potencia de 2 más pequeña que cabe sus hosts + 2 (red y broadcast): p. ej. {v.subnets[0].hosts} hosts → {v.subnets[0].hosts + 2} direcciones → bloque de {v.subnets[0].size} (/{v.subnets[0].prefix}).
                  {!v.error && <> Quedan libres <b>{formatNumber(v.free)}</b> direcciones{v.nextFree ? ` a partir de ${v.nextFree}` : ''}.</>}
                </span>
              </p>
              <SubnetTable rows={v.subnets} showName />
            </>
          )}
        </>
      )}
    </GlassCard>
  )
}

function ReferenceTable() {
  const rows = Array.from({ length: 17 }, (_, i) => 16 + i)
  return (
    <GlassCard hover={false} className="p-5">
      <h3 className="mb-3 text-[15px] font-semibold text-slate-900">Chuleta de prefijos</h3>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] font-mono text-[12px]">
          <thead>
            <tr><th className={th}>Prefijo</th><th className={th}>Máscara</th><th className={th}>Direcciones</th><th className={th}>Hosts útiles</th></tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const size = 2 ** (32 - p)
              return (
                <tr key={p} className="border-t border-slate-100">
                  <td className={`${td} font-semibold text-indigo-600`}>/{p}</td>
                  <td className={td}>{toIp(maskFromPrefix(p))}</td>
                  <td className={td}>{formatNumber(size)}</td>
                  <td className={td}>{formatNumber(p === 32 ? 1 : p === 31 ? 2 : size - 2)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </GlassCard>
  )
}

export default function Subnets() {
  const [input, setInput] = useState('192.168.10.77/26')
  const parsed = parseInput(input)
  const info = parsed.error ? null : subnetInfo(parsed.ip, parsed.prefix)

  return (
    <div className="space-y-5">
      <PageTitle accent="subredes" subtitle="Escribe una IP con su prefijo o máscara. Pulsa cualquier valor para copiarlo.">Calculadora de</PageTitle>

      <GlassCard hover={false} className="p-5">
        <label className="mb-2 block text-[12px] font-medium text-slate-600">Dirección IP y máscara</label>
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="192.168.1.0/24  ·  192.168.1.10 255.255.255.0"
          className="font-mono !text-[18px] !py-3"
          invalid={parsed.error}
          autoFocus
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {parsed.error ? <span className="text-[12px] text-rose-500">{parsed.error}</span> : parsed.assumed && <span className="text-[12px] text-amber-600">Sin máscara: se usa la de su clase (/{parsed.prefix}).</span>}
          <span className="ml-auto text-[11px] text-slate-400">Ejemplos:</span>
          {EXAMPLES.map((e) => (
            <button key={e} onClick={() => setInput(e)} className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-[11px] text-slate-600 hover:bg-indigo-50 hover:text-indigo-600">{e}</button>
          ))}
        </div>
      </GlassCard>

      {info && (
        <>
          <GlassCard hover={false} className="p-5">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <h3 className="mr-2 text-[15px] font-semibold text-slate-900">{toIp(info.network)}/{info.prefix}</h3>
              <Pill tone={info.type.tone}>{info.type.label}</Pill>
              <Pill>Clase {info.cls}</Pill>
              {info.isNetwork && <Pill tone="amber">La IP es la dirección de red</Pill>}
              {info.isBroadcast && <Pill tone="amber">La IP es la de broadcast</Pill>}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Value label="Dirección de red" value={toIp(info.network)} />
              <Value label="Broadcast" value={toIp(info.broadcast)} />
              <Value label="Máscara" value={toIp(info.mask)} sub={`/${info.prefix}`} />
              <Value label="Wildcard" value={toIp(info.wildcard)} sub="Para ACL y OSPF" />
              <Value label="Primer host" value={toIp(info.first)} />
              <Value label="Último host" value={toIp(info.last)} />
              <Value label="Hosts utilizables" value={formatNumber(info.usable)} mono={false} sub={info.prefix === 31 ? 'Enlace punto a punto (RFC 3021)' : info.prefix === 32 ? 'Un solo equipo' : `2^${32 - info.prefix} − 2`} />
              <Value label="Total de direcciones" value={formatNumber(info.size)} mono={false} sub={`${32 - info.prefix} bits de host`} />
            </div>
          </GlassCard>

          <GlassCard hover={false} className="space-y-2 p-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[15px] font-semibold text-slate-900">En binario</h3>
              <span className="flex items-center gap-3 text-[11px] text-slate-500">
                <span><b className="font-mono text-indigo-600">1</b> parte de red ({info.prefix} bits)</span>
                <span><b className="font-mono text-slate-400">0</b> parte de host ({32 - info.prefix} bits)</span>
              </span>
            </div>
            <BinaryRow label="IP" value={info.ip} prefix={info.prefix} />
            <BinaryRow label="Máscara" value={info.mask} prefix={info.prefix} />
            <BinaryRow label="Red" value={info.network} prefix={info.prefix} />
            <BinaryRow label="Broadcast" value={info.broadcast} prefix={info.prefix} />
            <p className="pt-2 text-[11px] text-slate-500">La red es la IP con los bits de host a 0 (operación AND con la máscara); el broadcast, con los bits de host a 1.</p>
          </GlassCard>

          {info.prefix < 32 && <Division info={info} />}
        </>
      )}

      <ReferenceTable />
    </div>
  )
}
