import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Activity, ChevronDown, Globe, Loader2, Play, Radar, Route, Server } from 'lucide-react'
import { GlassCard, PageTitle, Pill } from '../../components/ui.jsx'
import { Button, Input, Select, td, th, useToast } from '../../components/kit.jsx'
import { useNav } from '../../nav.jsx'
import { api, useLookups, useProxmox } from '../../data.jsx'

const TABS = [
  { id: 'ping', label: 'Ping', icon: Activity },
  { id: 'ports', label: 'Puertos', icon: Radar },
  { id: 'dns', label: 'DNS', icon: Globe },
  { id: 'trace', label: 'Traceroute', icon: Route },
]
const PORT_PRESETS = [
  ['comunes', 'Puertos comunes (33)'],
  ['22,80,443', 'SSH y web (22, 80, 443)'],
  ['80,443,8080,8443,3000,5000', 'Webs (80, 443, 8080, 8443…)'],
  ['135,139,445,3389,5985', 'Windows (SMB, RDP, WinRM)'],
  ['53,67,123,161', 'Servicios de red (DNS, DHCP, NTP, SNMP)'],
  ['1-1024', 'Todos los "conocidos" (1-1024)'],
  ['custom', 'Personalizado…'],
]
const RECENT_KEY = 'turonet-lab-netdiag-recent'

function readRecent() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
  } catch {
    return []
  }
}

/** Running machines with their IP, to test them with one click. */
function useTargets() {
  const { vms, getIps, status } = useProxmox()
  const { vmMeta } = useLookups()
  const [targets, setTargets] = useState([])
  useEffect(() => {
    let alive = true
    const running = vms.filter((v) => v.status === 'running' && !v.template).slice(0, 14)
    Promise.all(running.map((v) => getIps(v).then((r) => ({ name: vmMeta.get(v.vmid)?.alias || v.name, ip: r.ips?.[0] })).catch(() => null))).then((list) => {
      if (!alive) return
      const out = list.filter((x) => x?.ip)
      if (status?.url) {
        try {
          out.unshift({ name: 'Proxmox', ip: new URL(status.url).hostname })
        } catch {
          /* ignore */
        }
      }
      setTargets(out)
    })
    return () => {
      alive = false
    }
  }, [vms.map((v) => `${v.vmid}${v.status}`).join(), status?.url]) // eslint-disable-line react-hooks/exhaustive-deps
  return targets
}

function RawOutput({ text }) {
  const [open, setOpen] = useState(false)
  if (!text) return null
  return (
    <div className="mt-3">
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-indigo-600">
        <ChevronDown size={12} className={`transition ${open ? 'rotate-180' : ''}`} /> {open ? 'Ocultar' : 'Ver'} la salida del comando
      </button>
      {open && <pre className="mt-2 max-h-72 overflow-auto rounded-xl bg-[#141b4a] px-4 py-3 font-mono text-[11px] leading-relaxed text-indigo-50">{text}</pre>}
    </div>
  )
}

function PingResult({ r }) {
  const ok = r.received > 0
  const max = Math.max(1, ...r.times)
  return (
    <div>
      <div className={`mb-4 flex items-center gap-3 rounded-2xl px-4 py-3 ${ok ? (r.loss ? 'bg-amber-50' : 'bg-emerald-50') : 'bg-rose-50'}`}>
        <span className="text-[22px]">{ok ? (r.loss ? '⚠️' : '✅') : '❌'}</span>
        <div className="text-[13px]">
          <p className="font-semibold text-slate-900">{ok ? `${r.host} responde` : `${r.host} no responde`}</p>
          <p className="text-slate-600">
            {ok
              ? `${r.received} de ${r.sent} respuestas · ${r.loss}% de pérdida`
              : 'Está apagado, la IP no existe, o un cortafuegos bloquea el ping (ICMP). Prueba también con Puertos.'}
          </p>
        </div>
      </div>
      {ok && (
        <>
          <div className="mb-4 grid grid-cols-3 gap-2 text-center">
            {[['Mínimo', r.min], ['Media', r.avg], ['Máximo', r.max]].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-slate-50 px-3 py-2">
                <p className="text-[11px] text-slate-500">{k}</p>
                <p className="font-mono text-[18px] font-semibold text-slate-900">{v} <span className="text-[11px] text-slate-400">ms</span></p>
              </div>
            ))}
          </div>
          <div className="flex h-20 items-end gap-1.5">
            {r.times.map((t, i) => (
              <motion.div key={i} initial={{ height: 0 }} animate={{ height: `${Math.max(6, (t / max) * 100)}%` }} className="flex-1 rounded-md bg-indigo-400" title={`${t} ms`} />
            ))}
          </div>
        </>
      )}
      <RawOutput text={r.output} />
    </div>
  )
}

function PortsResult({ r }) {
  return (
    <div>
      <p className="mb-3 text-[12px] text-slate-500">
        {r.scanned} puertos en {r.seconds} s · <b className="text-emerald-600">{r.open.length} abiertos</b> · {r.closed} cerrados · {r.filtered} filtrados
      </p>
      {r.open.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-4 py-3 text-[12px] text-slate-600">Ningún puerto abierto. {r.filtered === r.scanned ? 'Todos “filtrados”: el equipo está apagado o un cortafuegos descarta las conexiones.' : ''}</p>
      ) : (
        <div className="mb-3 flex flex-wrap gap-2">
          {r.open.map((p) => (
            <span key={p.port} className="rounded-xl bg-emerald-50 px-3 py-2 text-[12px] ring-1 ring-emerald-100">
              <b className="font-mono text-emerald-700">{p.port}</b> <span className="text-slate-600">{p.service || 'desconocido'}</span>
            </span>
          ))}
        </div>
      )}
      {r.all && (
        <div className="overflow-x-auto rounded-2xl ring-1 ring-slate-100">
          <table className="w-full min-w-[420px]">
            <thead className="bg-slate-50/80"><tr><th className={th}>Puerto</th><th className={th}>Servicio habitual</th><th className={th}>Estado</th><th className={th}>Tiempo</th></tr></thead>
            <tbody>
              {r.all.map((p) => (
                <tr key={p.port} className="border-t border-slate-100">
                  <td className={`${td} font-mono font-semibold`}>{p.port}</td>
                  <td className={td}>{p.service || '—'}</td>
                  <td className={td}><Pill tone={p.state === 'abierto' ? 'green' : p.state === 'cerrado' ? 'slate' : 'amber'}>{p.state}</Pill></td>
                  <td className={`${td} font-mono text-slate-500`}>{p.ms} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-[11px] text-slate-500"><b>Abierto</b>: hay un servicio escuchando. <b>Cerrado</b>: el equipo responde pero no hay nada en ese puerto. <b>Filtrado</b>: no hay respuesta (cortafuegos o equipo apagado).</p>
    </div>
  )
}

function DnsResult({ r }) {
  const toast = useToast()
  return (
    <div>
      <p className="mb-3 text-[12px] text-slate-500">
        <b className="font-mono text-slate-700">{r.name}</b> · tipo <b>{r.type}</b> · servidor {r.server} · {r.ms} ms
      </p>
      {r.error ? (
        <p className="rounded-xl bg-rose-50 px-4 py-3 text-[12px] text-rose-700">{r.error}</p>
      ) : (
        <ul className="space-y-1.5">
          {r.records.map((rec, i) => (
            <li key={i}>
              <button onClick={() => navigator.clipboard?.writeText(rec).then(() => toast('Copiado', 'info'), () => {})} className="w-full rounded-xl bg-slate-50 px-4 py-2.5 text-left font-mono text-[13px] text-slate-800 hover:bg-indigo-50" title="Copiar">
                {rec}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function TraceResult({ r }) {
  return (
    <div>
      <ol className="space-y-1.5">
        {r.hops.map((h) => (
          <li key={h.hop} className="flex items-center gap-3 rounded-xl bg-slate-50 px-4 py-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-semibold text-indigo-700">{h.hop}</span>
            <span className={`flex-1 font-mono text-[13px] ${h.timeout ? 'text-slate-400' : 'text-slate-800'}`}>{h.ip || '* * * (no responde)'}</span>
            {h.ms != null && <span className="font-mono text-[12px] text-slate-500">{h.ms} ms</span>}
          </li>
        ))}
      </ol>
      {r.hops.length === 0 && <p className="text-[12px] text-slate-500">No se pudo interpretar la ruta.</p>}
      <RawOutput text={r.output} />
    </div>
  )
}

export default function NetDiag() {
  const toast = useToast()
  const targets = useTargets()
  const { params } = useNav()
  // Other pages (e.g. Inventario de red) can open this one with a host and tab already chosen
  const [tab, setTab] = useState(params?.tab || 'ping')
  const [host, setHost] = useState(params?.host || '')
  const [count, setCount] = useState('4')
  const [preset, setPreset] = useState('comunes')
  const [customPorts, setCustomPorts] = useState('22,80,443')
  const [dnsType, setDnsType] = useState('A')
  const [dnsServer, setDnsServer] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null) // { tab, data }
  const [recent, setRecent] = useState(readRecent)

  const remember = (h) => {
    const next = [h, ...recent.filter((x) => x !== h)].slice(0, 8)
    setRecent(next)
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next))
    } catch {
      /* ignore */
    }
  }

  const runTest = async (e) => {
    e?.preventDefault()
    const h = host.trim()
    if (!h) return toast('Escribe una IP o un nombre', 'error')
    setLoading(true)
    setResult(null)
    try {
      let data
      if (tab === 'ping') data = await api('POST', '/tools/ping', { host: h, count })
      if (tab === 'ports') data = await api('POST', '/tools/ports', { host: h, ports: preset === 'custom' ? customPorts : preset })
      if (tab === 'dns') data = await api('POST', '/tools/dns', { name: h, type: dnsType, server: dnsServer })
      if (tab === 'trace') data = await api('POST', '/tools/traceroute', { host: h })
      setResult({ tab, data })
      remember(h)
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  const chips = [...targets.map((t) => ({ label: t.name, value: t.ip, machine: true })), ...recent.filter((r) => !targets.some((t) => t.ip === r)).map((r) => ({ label: r, value: r }))]

  return (
    <div className="space-y-5">
      <PageTitle accent="red" subtitle="Las pruebas se lanzan desde el servidor del panel, dentro de tu red (no desde tu navegador).">Diagnóstico de</PageTitle>

      <GlassCard hover={false} className="p-5">
        <div className="mb-4 flex flex-wrap gap-1 rounded-2xl bg-slate-100 p-1">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => { setTab(id); setResult(null) }} className="relative flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-semibold">
              {tab === id && <motion.span layoutId="netdiag-tab" className="absolute inset-0 rounded-xl bg-white shadow-sm" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
              <Icon size={14} className={`relative ${tab === id ? 'text-indigo-600' : 'text-slate-400'}`} />
              <span className={`relative ${tab === id ? 'text-slate-900' : 'text-slate-500'}`}>{label}</span>
            </button>
          ))}
        </div>

        <form onSubmit={runTest} className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder={tab === 'dns' ? (dnsType === 'PTR' ? 'IP para la búsqueda inversa (p. ej. 8.8.8.8)' : 'Nombre (p. ej. turonet.local o google.com)') : 'IP o nombre (p. ej. 192.168.1.100)'}
              className="flex-1 font-mono !text-[15px]"
            />
            <Button type="submit" variant="primary" icon={loading ? Loader2 : Play} disabled={loading} className="sm:w-40">{loading ? 'Probando…' : 'Lanzar prueba'}</Button>
          </div>

          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {chips.map((c) => (
                <button key={c.label + c.value} type="button" onClick={() => setHost(c.value)} className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-indigo-50 hover:text-indigo-600">
                  {c.machine && <Server size={10} />} {c.machine ? `${c.label} · ${c.value}` : c.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 text-[12px] text-slate-600">
            {tab === 'ping' && (
              <label className="flex items-center gap-2">Paquetes
                <Select value={count} onChange={(e) => setCount(e.target.value)} className="w-20">{[1, 2, 4, 6, 10].map((n) => <option key={n}>{n}</option>)}</Select>
              </label>
            )}
            {tab === 'ports' && (
              <>
                <Select value={preset} onChange={(e) => setPreset(e.target.value)} className="w-72">{PORT_PRESETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
                {preset === 'custom' && <Input value={customPorts} onChange={(e) => setCustomPorts(e.target.value)} placeholder="22,80,443 o 8000-8100" className="!w-56 font-mono" />}
              </>
            )}
            {tab === 'dns' && (
              <>
                <label className="flex items-center gap-2">Tipo
                  <Select value={dnsType} onChange={(e) => setDnsType(e.target.value)} className="w-28">{['A', 'AAAA', 'MX', 'NS', 'TXT', 'CNAME', 'SOA', 'SRV', 'PTR'].map((t) => <option key={t}>{t}</option>)}</Select>
                </label>
                <Input value={dnsServer} onChange={(e) => setDnsServer(e.target.value)} placeholder="Servidor DNS (opcional, p. ej. tu BIND)" className="!w-64 font-mono" />
              </>
            )}
            {tab === 'trace' && <span className="text-slate-500">Muestra cada router por el que pasan los paquetes (máx. 20 saltos). Puede tardar hasta un minuto.</span>}
          </div>
        </form>
      </GlassCard>

      {(loading || result) && (
        <GlassCard hover={false} className="p-5">
          {loading ? (
            <p className="flex items-center gap-2 text-[13px] text-slate-500"><Loader2 size={16} className="animate-spin text-indigo-500" /> Lanzando la prueba desde el servidor…</p>
          ) : result.tab === 'ping' ? (
            <PingResult r={result.data} />
          ) : result.tab === 'ports' ? (
            <PortsResult r={result.data} />
          ) : result.tab === 'dns' ? (
            <DnsResult r={result.data} />
          ) : (
            <TraceResult r={result.data} />
          )}
        </GlassCard>
      )}
    </div>
  )
}
