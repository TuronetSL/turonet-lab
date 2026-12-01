import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Eye, NotebookPen, Pencil, Pin, PinOff, Plus, Save, Server, Trash2 } from 'lucide-react'
import { GlassCard, PageTitle, Pill } from '../components/ui.jsx'
import { Button, EmptyState, IconButton, Input, SearchInput, Select, Textarea, useConfirm, useToast } from '../components/kit.jsx'
import { SubjectBadge, SubjectSelect } from '../components/common.jsx'
import Markdown from '../components/Markdown.jsx'
import { formatDate, useData, useLookups, useProxmox } from '../data.jsx'
import { useNav } from '../nav.jsx'

const BLANK = { title: '', content: '', tags: '', subject_id: null, vmid: '', pinned: 0 }
const TEMPLATE = '# Título\n\nQué hace este procedimiento.\n\n## Pasos\n1. Primer paso\n2. Segundo paso\n\n```bash\nsudo apt update\n```\n'

function Editor({ note, onSaved, onDeleted }) {
  const { create, update, remove } = useData()
  const { vms } = useProxmox()
  const { vmMeta } = useLookups()
  const { navigate } = useNav()
  const toast = useToast()
  const confirm = useConfirm()
  const isNew = !note.id
  const [f, setF] = useState(BLANK)
  const [mode, setMode] = useState(isNew ? 'edit' : 'view')

  useEffect(() => {
    setF({ ...BLANK, ...note, vmid: note.vmid ?? '', tags: note.tags || '' })
    setMode(note.id ? 'view' : 'edit')
  }, [note.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = isNew || ['title', 'content', 'tags', 'subject_id', 'pinned'].some((k) => (f[k] ?? '') !== (note[k] ?? '')) || String(f.vmid) !== String(note.vmid ?? '')

  const save = async () => {
    if (!f.title.trim()) return toast('Ponle un título al apunte', 'error')
    const body = { title: f.title.trim(), content: f.content, tags: f.tags.trim(), subject_id: f.subject_id, vmid: f.vmid === '' ? null : Number(f.vmid), pinned: f.pinned ? 1 : 0 }
    try {
      const row = isNew ? await create('notes', body) : await update('notes', note.id, body)
      toast(isNew ? 'Apunte creado' : 'Apunte guardado')
      onSaved(row)
      setMode('view')
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  useEffect(() => {
    const h = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        save()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const del = async () => {
    if (!(await confirm({ title: '¿Eliminar apunte?', message: `Se eliminará “${note.title}”. No se puede deshacer.` }))) return
    await remove('notes', note.id)
    toast('Apunte eliminado')
    onDeleted()
  }
  const vm = vms.find((v) => v.vmid === Number(f.vmid))

  return (
    <GlassCard hover={false} className="flex min-h-[560px] flex-col p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-full bg-slate-100 p-0.5 text-[11px] font-medium">
          {[['view', Eye, 'Ver'], ['edit', Pencil, 'Editar']].map(([id, Icon, label]) => (
            <button key={id} onClick={() => setMode(id)} className={`flex items-center gap-1 rounded-full px-3 py-1 ${mode === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}><Icon size={12} /> {label}</button>
          ))}
        </div>
        <IconButton icon={f.pinned ? PinOff : Pin} label={f.pinned ? 'Desfijar' : 'Fijar arriba'} tone="primary" onClick={() => setF({ ...f, pinned: f.pinned ? 0 : 1 })} />
        <div className="ml-auto flex gap-2">
          {!isNew && <Button variant="ghost" size="sm" icon={Trash2} className="!text-rose-600 hover:!bg-rose-50" onClick={del}>Eliminar</Button>}
          <Button variant="primary" size="sm" icon={Save} onClick={save} disabled={!dirty}>{dirty ? 'Guardar' : 'Guardado'}</Button>
        </div>
      </div>

      {mode === 'edit' ? (
        <div className="flex flex-1 flex-col gap-3">
          <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Título del apunte" className="!text-[16px] font-semibold" autoFocus={isNew} />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <SubjectSelect value={f.subject_id} onChange={(v) => setF({ ...f, subject_id: v })} />
            <Select value={f.vmid} onChange={(e) => setF({ ...f, vmid: e.target.value })}>
              <option value="">Sin máquina vinculada</option>
              {vms.filter((v) => !v.template).map((v) => <option key={v.vmid} value={v.vmid}>{v.vmid} · {vmMeta.get(v.vmid)?.alias || v.name}</option>)}
            </Select>
            <Input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="Etiquetas: dns, debian" />
          </div>
          <Textarea value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} placeholder={TEMPLATE} className="flex-1 !min-h-[340px] font-mono !text-[12px] leading-relaxed" />
          <p className="text-[11px] text-slate-400">Formato: <code># Título</code>, <code>**negrita**</code>, <code>`comando`</code>, listas con <code>-</code>, bloques de código con <code>```bash</code>. Guarda con Ctrl+S.</p>
        </div>
      ) : (
        <div className="flex-1">
          <h2 className="text-[22px] font-semibold tracking-tight text-slate-900">{f.title || 'Sin título'}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {f.subject_id && <SubjectBadge subjectId={f.subject_id} />}
            {vm && (
              <button onClick={() => navigate('maquinas', { openId: vm.vmid })} className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-indigo-50 hover:text-indigo-600">
                <span className={`h-1.5 w-1.5 rounded-full ${vm.status === 'running' ? 'bg-emerald-500' : 'bg-slate-400'}`} /><Server size={11} /> {vmMeta.get(vm.vmid)?.alias || vm.name}
              </button>
            )}
            {f.tags.split(',').map((t) => t.trim()).filter(Boolean).map((t) => <Pill key={t}>#{t}</Pill>)}
            {note.updated_at && <span className="ml-auto text-[11px] text-slate-400">Editado {formatDate(note.updated_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>}
          </div>
          <div className="mt-4 border-t border-slate-100 pt-2"><Markdown source={f.content} /></div>
        </div>
      )}
    </GlassCard>
  )
}

export default function Notes({ params = {} }) {
  const { data } = useData()
  const [query, setQuery] = useState('')
  const [subject, setSubject] = useState(null)
  const [current, setCurrent] = useState(() => (params.create ? 'new' : params.openId ?? null))

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return data.notes
      .filter((n) => (!subject || n.subject_id === subject) && (!q || `${n.title} ${n.tags} ${n.content}`.toLowerCase().includes(q)))
      .sort((a, b) => b.pinned - a.pinned || b.updated_at.localeCompare(a.updated_at))
  }, [data.notes, query, subject])

  useEffect(() => {
    if (current === null && list.length) setCurrent(list[0].id)
  }, [current, list])

  const note = current === 'new' ? { ...BLANK, subject_id: subject } : data.notes.find((n) => n.id === current)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle accent="procedimientos" subtitle="Comandos, configuraciones y pasos que no quieres volver a buscar">Apuntes y</PageTitle>
        <Button variant="primary" icon={Plus} onClick={() => setCurrent('new')}>Nuevo apunte</Button>
      </div>

      {data.notes.length === 0 && current !== 'new' ? (
        <EmptyState icon={NotebookPen} title="Aún no tienes apuntes" text="Documenta cómo montas cada servicio: te servirá para estudiar y para las memorias de prácticas." action={<Button variant="primary" icon={Plus} onClick={() => setCurrent('new')}>Nuevo apunte</Button>} />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4 xl:col-span-3">
            <SearchInput value={query} onChange={setQuery} placeholder="Buscar en apuntes" />
            <SubjectSelect value={subject} onChange={setSubject} emptyLabel="Todas las asignaturas" />
            <div className="space-y-1.5">
              {list.map((n, i) => (
                <motion.button
                  key={n.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: Math.min(i, 8) * 0.03 }}
                  onClick={() => setCurrent(n.id)}
                  className={`w-full rounded-2xl p-3 text-left transition ${current === n.id ? 'bg-white shadow-md ring-2 ring-indigo-200' : 'bg-white/55 ring-1 ring-white hover:bg-white/80'}`}
                >
                  <p className="flex items-center gap-1.5 truncate text-[13px] font-semibold text-slate-800">{n.pinned ? <Pin size={11} className="shrink-0 text-indigo-500" /> : null}{n.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">{n.content.replace(/[#`*>]/g, '').slice(0, 100) || 'Vacío'}</p>
                  <div className="mt-2 flex items-center justify-between">
                    <SubjectBadge subjectId={n.subject_id} short />
                    <span className="text-[10px] text-slate-400">{formatDate(n.updated_at)}</span>
                  </div>
                </motion.button>
              ))}
              {list.length === 0 && <p className="px-2 py-4 text-center text-[12px] text-slate-500">Sin resultados</p>}
            </div>
          </div>
          <div className="lg:col-span-8 xl:col-span-9">
            {note ? (
              <Editor key={current} note={note} onSaved={(row) => setCurrent(row.id)} onDeleted={() => setCurrent(null)} />
            ) : (
              <GlassCard hover={false} className="p-10 text-center text-[13px] text-slate-500">Elige un apunte de la lista</GlassCard>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
