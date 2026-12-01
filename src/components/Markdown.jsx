import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

// Small, safe Markdown renderer (builds React elements; never injects HTML).
// Supports: # headings, paragraphs, - / 1. lists, > quotes, ```code blocks```, `inline code`, **bold**, *italic*, [links](https://…), ---

function inline(text, keyBase) {
  const out = []
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*)|(\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g
  let last = 0
  let m
  let i = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const k = `${keyBase}-${i++}`
    if (m[1]) out.push(<code key={k} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[0.85em] text-indigo-700">{m[1].slice(1, -1)}</code>)
    else if (m[2]) out.push(<strong key={k} className="font-semibold text-slate-900">{m[2].slice(2, -2)}</strong>)
    else if (m[3]) out.push(<em key={k}>{m[3].slice(1, -1)}</em>)
    else if (m[4]) {
      const label = m[4].slice(1, m[4].indexOf(']'))
      out.push(<a key={k} href={m[5]} target="_blank" rel="noopener noreferrer" className="font-medium text-indigo-600 underline decoration-indigo-200 underline-offset-2 hover:decoration-indigo-500">{label}</a>)
    }
    last = re.lastIndex
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function CodeBlock({ code, lang }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="group relative my-3 overflow-hidden rounded-xl bg-[#141b4a] text-[12px] text-indigo-50 shadow-inner">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5 text-[10px] uppercase tracking-wider text-indigo-200/60">
        <span>{lang || 'código'}</span>
        <button
          type="button"
          onClick={() => navigator.clipboard?.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }, () => {})}
          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-indigo-200/80 hover:bg-white/10 hover:text-white"
        >
          {copied ? <Check size={11} /> : <Copy size={11} />} {copied ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <pre className="overflow-x-auto px-4 py-3 leading-relaxed"><code>{code}</code></pre>
    </div>
  )
}

export default function Markdown({ source }) {
  const lines = (source || '').replace(/\r\n/g, '\n').split('\n')
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const fence = line.match(/^```\s*([\w+-]*)/)
    if (fence) {
      const buf = []
      i++
      while (i < lines.length && !lines[i].startsWith('```')) buf.push(lines[i++])
      i++
      blocks.push(<CodeBlock key={blocks.length} code={buf.join('\n')} lang={fence[1]} />)
      continue
    }
    const h = line.match(/^(#{1,3})\s+(.*)/)
    if (h) {
      const cls = ['mt-5 mb-3 text-[20px] font-semibold text-slate-900', 'mt-5 mb-2 text-[16px] font-semibold text-slate-900', 'mt-4 mb-2 text-[14px] font-semibold text-slate-800'][h[1].length - 1]
      const Tag = `h${h[1].length + 1}`
      blocks.push(<Tag key={blocks.length} className={cls}>{inline(h[2], blocks.length)}</Tag>)
      i++
      continue
    }
    if (/^---+\s*$/.test(line)) {
      blocks.push(<hr key={blocks.length} className="my-4 border-slate-200" />)
      i++
      continue
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line)
      const items = []
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ''))
      const Tag = ordered ? 'ol' : 'ul'
      blocks.push(
        <Tag key={blocks.length} className={`my-2 space-y-1 pl-5 ${ordered ? 'list-decimal' : 'list-disc'} marker:text-indigo-400`}>
          {items.map((it, j) => <li key={j}>{inline(it, `${blocks.length}-${j}`)}</li>)}
        </Tag>,
      )
      continue
    }
    if (line.startsWith('>')) {
      const buf = []
      while (i < lines.length && lines[i].startsWith('>')) buf.push(lines[i++].replace(/^>\s?/, ''))
      blocks.push(<blockquote key={blocks.length} className="my-3 rounded-r-xl border-l-4 border-indigo-300 bg-indigo-50/60 px-4 py-2 text-slate-600">{inline(buf.join(' '), blocks.length)}</blockquote>)
      continue
    }
    if (!line.trim()) {
      i++
      continue
    }
    const buf = []
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|```|>|\s*([-*]|\d+\.)\s|---+\s*$)/.test(lines[i])) buf.push(lines[i++])
    blocks.push(<p key={blocks.length} className="my-2 leading-relaxed">{inline(buf.join(' '), blocks.length)}</p>)
  }
  return <div className="text-[13px] text-slate-700">{blocks.length ? blocks : <p className="text-slate-400">Este apunte está vacío.</p>}</div>
}
