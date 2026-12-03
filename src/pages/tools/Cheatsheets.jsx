import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Copy, Pencil, Plus, Search, Trash2, User } from 'lucide-react'
import { GlassCard, PageTitle, Pill } from '../../components/ui.jsx'
import { Button, Field, IconButton, Input, Modal, SearchInput, Select, Textarea, useConfirm, useToast } from '../../components/kit.jsx'
import { useData } from '../../data.jsx'
import { BUILTIN, CATEGORIES } from '../../lib/cheatsheets.js'
import { getColor } from '../../icons.js'

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Shows the command with <placeholders> highlighted. */
function CommandText({ text }) {
  const parts = text.split(/(<[^>]+>)/g)
  return (
    <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-xl bg-[#141b4a] px-3.5 py-2.5 font-mono text-[12px] leading-relaxed text-indigo-50">
      {parts.map((p, i) => (p.startsWith('<') && p.endsWith('>') ? <span key={i} className="rounded bg-amber-400/20 px-0.5 text-amber-200">{p}</span> : p))}
    </pre>
  )
}

function SnippetForm({ open, onClose, snippet, defaultCategory }) {
  const { create, update } = useData()
  const toast = useToast()
  const [f, setF] = useState({ category: 'linux', title: '', command: '', description: '' })
  useEffect(() => {
    if (open) setF(snippet ? { ...snippet, description: snippet.description || '' } : { category: defaultCategory || 'linux', title: '', command: '', description: '' })
  }, [open, snippet, defaultCategory])
  const save = async () => {
    if (!f.title.trim() || !f.command.trim()) return toast('Pon un título y el comando', 'error')
    const body = { category: f.category, title: f.title.trim(), command: f.command.replace(/\s+$/, ''), description: f.description.trim() }
    try {
      if (snippet) await update('snippets', snippet.id, body)
      else await create('snippets', body)
      toast(snippet ? 'Comando actualizado' : 'Comando guardado')
      onClose()
    } catch (e) {
      toast(e.message, 'error')
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={snippet ? 'Editar comando' : 'Nuevo comando'} subtitle="Usa <así> para lo que haya que cambiar (IP, usuario…)" footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save}>Guardar</Button></>}>
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Categoría"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select></Field>
          <Field label="Título *" className="col-span-2"><Input autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Ej. Reiniciar BIND" /></Field>
        </div>
        <Field label="Comando *"><Textarea value={f.command} onChange={(e) => setF({ ...f, command: e.target.value })} className="font-mono !text-[12px]" placeholder="sudo systemctl restart bind9" /></Field>
        <Field label="Explicación"><Input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Opcional" /></Field>
      </div>
    </Modal>
  )
}

export default function Cheatsheets() {
  const { data, remove } = useData()
  const toast = useToast()
  const confirm = useConfirm()
  const [cat, setCat] = useState('linux')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(null)

  const mine = (data.snippets || []).map((s) => ({ ...s, group: 'Mis comandos', mine: true }))
  const all = useMemo(() => [...mine, ...BUILTIN], [data.snippets]) // eslint-disable-line react-hooks/exhaustive-deps

  const q = norm(query)
  const list = all.filter((c) => (q ? true : c.category === cat) && (!q || norm(`${c.title} ${c.command} ${c.description} ${c.group}`).includes(q)))
  const groups = list.reduce((acc, c) => {
    const key = q ? `${CATEGORIES.find((x) => x.id === c.category)?.label} · ${c.group}` : c.group
    ;(acc[key] ||= []).push(c)
    return acc
  }, {})

  const copy = (text) => navigator.clipboard?.writeText(text).then(() => toast('Comando copiado', 'info'), () => toast('No se pudo copiar', 'error'))
  const del = async (s) => {
    if (!(await confirm({ title: '¿Eliminar comando?', message: `Se eliminará “${s.title}” de tus chuletas.` }))) return
    await remove('snippets', s.id)
    toast('Comando eliminado')
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle accent="comandos" subtitle="Linux, PowerShell y Cisco IOS listos para copiar. Lo que va entre <> es lo que tienes que cambiar.">Chuletas de</PageTitle>
        <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Añadir comando</Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput value={query} onChange={setQuery} placeholder="Buscar en todas: vlan, dns, usuario…" className="w-full sm:w-72" />
        {!q && CATEGORIES.map((c) => {
          const n = all.filter((x) => x.category === c.id).length
          if (!n && c.id === 'otros') return null
          return (
            <button key={c.id} onClick={() => setCat(c.id)} className={`relative rounded-full px-3.5 py-1.5 text-[12px] font-medium ${cat === c.id ? 'text-white' : 'bg-white/70 text-slate-600 ring-1 ring-white hover:text-slate-900'}`}>
              {cat === c.id && <motion.span layoutId="cheat-cat" className="absolute inset-0 rounded-full bg-slate-900" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
              <span className="relative">{c.label} <span className="text-slate-400">{n}</span></span>
            </button>
          )
        })}
      </div>

      {list.length === 0 ? (
        <GlassCard hover={false} className="p-10 text-center text-[13px] text-slate-500">
          <Search size={22} className="mx-auto mb-2 text-slate-300" />
          No hay comandos que coincidan. <button onClick={() => setEditing('new')} className="font-semibold text-indigo-600">Añade el tuyo</button>.
        </GlassCard>
      ) : (
        Object.entries(groups).map(([group, items]) => (
          <section key={group}>
            <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-slate-700">
              {group === 'Mis comandos' && <User size={13} className="text-indigo-500" />} {group} <span className="text-[11px] font-normal text-slate-400">{items.length}</span>
            </h3>
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {items.map((c, i) => (
                <GlassCard key={`${c.mine ? 'm' : 'b'}${c.id ?? i}-${c.title}`} hover={false} className="p-4">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-slate-900">
                        {c.title}
                        {q && <Pill tone={getColor(CATEGORIES.find((x) => x.id === c.category)?.color).tone}>{CATEGORIES.find((x) => x.id === c.category)?.label}</Pill>}
                      </p>
                      {c.description && <p className="text-[11px] text-slate-500">{c.description}</p>}
                    </div>
                    <div className="flex shrink-0">
                      {c.mine && <IconButton icon={Pencil} label="Editar" tone="primary" onClick={() => setEditing(c)} />}
                      {c.mine && <IconButton icon={Trash2} label="Eliminar" tone="danger" onClick={() => del(c)} />}
                      <IconButton icon={Copy} label="Copiar" tone="primary" onClick={() => copy(c.command)} />
                    </div>
                  </div>
                  <button onClick={() => copy(c.command)} className="block w-full text-left" title="Copiar"><CommandText text={c.command} /></button>
                </GlassCard>
              ))}
            </div>
          </section>
        ))
      )}

      <SnippetForm open={!!editing} snippet={editing !== 'new' ? editing : null} defaultCategory={cat} onClose={() => setEditing(null)} />
    </div>
  )
}
