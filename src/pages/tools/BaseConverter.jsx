import { useState } from 'react'
import { Copy } from 'lucide-react'
import { GlassCard, PageTitle } from '../../components/ui.jsx'
import { Input, useToast } from '../../components/kit.jsx'
import { bits, parseIp, toIp } from '../../lib/ipv4.js'

const BASES = [
  { id: 'dec', label: 'Decimal', base: 10n, re: /^[0-9]+$/, prefix: '' },
  { id: 'bin', label: 'Binario', base: 2n, re: /^[01]+$/, prefix: '0b' },
  { id: 'hex', label: 'Hexadecimal', base: 16n, re: /^[0-9a-f]+$/i, prefix: '0x' },
  { id: 'oct', label: 'Octal', base: 8n, re: /^[0-7]+$/, prefix: '0o' },
]

/** Parses a non-negative integer in any base with BigInt (no size limit). */
function parseIn(text, b) {
  const clean = text.trim().replace(/[\s_]/g, '').replace(new RegExp(`^${b.prefix}`, 'i'), '')
  if (!clean) return { empty: true }
  if (!b.re.test(clean)) return { error: `No es un número ${b.label.toLowerCase()} válido` }
  let n = 0n
  for (const c of clean.toLowerCase()) n = n * b.base + BigInt(parseInt(c, 36))
  return { n }
}

const group = (s, size) => s.replace(new RegExp(`\\B(?=(.{${size}})+(?!.))`, 'g'), ' ')

function NumberConverter() {
  const toast = useToast()
  const [value, setValue] = useState(200n)
  const [editing, setEditing] = useState({ id: null, text: '' })
  const [error, setError] = useState('')

  const display = (b) => {
    if (editing.id === b.id) return editing.text
    if (value === null) return ''
    const s = value.toString(Number(b.base))
    return b.id === 'bin' ? group(s, 4) : b.id === 'hex' ? group(s.toUpperCase(), 2) : b.id === 'dec' ? group(s, 3) : s
  }
  const onChange = (b, text) => {
    setEditing({ id: b.id, text })
    const r = parseIn(text, b)
    if (r.empty) {
      setValue(null)
      setError('')
    } else if (r.error) setError(r.error)
    else {
      setValue(r.n)
      setError('')
    }
  }
  const bitLen = value === null ? 0 : value === 0n ? 1 : value.toString(2).length

  return (
    <GlassCard hover={false} className="p-5">
      <h3 className="mb-1 text-[15px] font-semibold text-slate-900">Conversor de números</h3>
      <p className="mb-4 text-[12px] text-slate-500">Escribe en cualquier campo y se convierten los demás.</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {BASES.map((b) => (
          <label key={b.id} className="block">
            <span className="mb-1.5 flex items-center justify-between text-[12px] font-medium text-slate-600">
              {b.label} <span className="font-mono text-[11px] text-slate-400">base {String(b.base)}</span>
            </span>
            <div className="relative">
              <Input
                value={display(b)}
                onChange={(e) => onChange(b, e.target.value)}
                onBlur={() => setEditing({ id: null, text: '' })}
                className="pr-9 font-mono !text-[15px]"
                invalid={editing.id === b.id && error}
              />
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(value === null ? '' : value.toString(Number(b.base))).then(() => toast('Copiado', 'info'), () => {})}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-300 hover:text-indigo-500"
                aria-label={`Copiar ${b.label}`}
              >
                <Copy size={14} />
              </button>
            </div>
          </label>
        ))}
      </div>
      <p className={`mt-3 text-[12px] ${error ? 'text-rose-500' : 'text-slate-500'}`}>{error || (value !== null && `${bitLen} bit${bitLen === 1 ? '' : 's'} · ${Math.ceil(bitLen / 8)} byte${Math.ceil(bitLen / 8) === 1 ? '' : 's'}`)}</p>
    </GlassCard>
  )
}

const WEIGHTS = [128, 64, 32, 16, 8, 4, 2, 1]

function IpBinary() {
  const [ip, setIp] = useState('192.168.1.10')
  const [bin, setBin] = useState('')
  const n = parseIp(ip)
  const b = n === null ? null : bits(n)

  const fromBinary = (text) => {
    setBin(text)
    const clean = text.replace(/[^01]/g, '')
    if (clean.length === 32) setIp(toIp(parseInt(clean, 2) >>> 0))
  }

  return (
    <GlassCard hover={false} className="p-5">
      <h3 className="mb-1 text-[15px] font-semibold text-slate-900">IP en binario</h3>
      <p className="mb-4 text-[12px] text-slate-500">Cada octeto es la suma de los pesos de sus bits a 1.</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-[12px] font-medium text-slate-600">Dirección IP</span>
          <Input value={ip} onChange={(e) => { setIp(e.target.value); setBin('') }} className="font-mono !text-[15px]" invalid={n === null && ip.trim() !== ''} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[12px] font-medium text-slate-600">O pégala en binario (32 bits)</span>
          <Input value={bin} onChange={(e) => fromBinary(e.target.value)} placeholder="11000000.10101000.00000001.00001010" className="font-mono !text-[13px]" />
        </label>
      </div>

      {b && (
        <div className="mt-4 overflow-x-auto">
          <div className="grid min-w-[640px] grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((o) => {
              const octet = b.slice(o * 8, o * 8 + 8)
              return (
                <div key={o} className="rounded-2xl bg-slate-50/80 p-3">
                  <p className="mb-2 text-center font-mono text-[18px] font-semibold text-slate-900">{parseInt(octet, 2)}</p>
                  <div className="grid grid-cols-8 gap-0.5 text-center">
                    {octet.split('').map((c, i) => (
                      <div key={i} className="flex flex-col items-center">
                        <span className="text-[9px] text-slate-400">{WEIGHTS[i]}</span>
                        <span className={`mt-0.5 flex h-6 w-full items-center justify-center rounded font-mono text-[13px] font-semibold ${c === '1' ? 'bg-indigo-600 text-white' : 'bg-white text-slate-300 ring-1 ring-slate-100'}`}>{c}</span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-center text-[10px] text-slate-500">
                    {octet.split('').map((c, i) => (c === '1' ? WEIGHTS[i] : null)).filter(Boolean).join(' + ') || '0'}
                  </p>
                </div>
              )
            })}
          </div>
          <p className="mt-3 text-center font-mono text-[13px] text-slate-600">{[0, 1, 2, 3].map((o) => b.slice(o * 8, o * 8 + 8)).join('.')}</p>
        </div>
      )}
    </GlassCard>
  )
}

export default function BaseConverter() {
  return (
    <div className="space-y-5">
      <PageTitle accent="bases" subtitle="Binario, decimal, hexadecimal y octal. Muy útil para máscaras, MAC y permisos de Linux (chmod 755 = octal).">Conversor de</PageTitle>
      <NumberConverter />
      <IpBinary />
    </div>
  )
}
