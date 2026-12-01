import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Clock, ExternalLink, GraduationCap, ListTodo, Pencil, Plus, Server, Trash2, X } from 'lucide-react'
import { CountUp, GlassCard, PageTitle, formatNumber } from '../components/ui.jsx'
import { ActionsMenu, Button, EmptyState, Field, IconButton, Input, Modal, Textarea, useConfirm, useToast } from '../components/kit.jsx'
import { Ring } from '../components/charts.jsx'
import { SubjectIcon } from '../components/common.jsx'
import { COLORS, getColor, ICONS } from '../icons.js'
import { formatMinutes, isOpen, useData, useLookups, useProxmox } from '../data.jsx'
import { useNav } from '../nav.jsx'

function SubjectForm({ open, onClose, subject }) {
  const { create, update, data } = useData()
  const toast = useToast()
  const [f, setF] = useState({})
  const [error, setError] = useState('')
  useEffect(() => {
    if (!open) return
    setF(subject ? { name: subject.name, code: subject.code || '', teacher: subject.teacher || '', color: subject.color, icon: subject.icon, topics: '' } : { name: '', code: '', teacher: '', color: 'indigo', icon: 'book', topics: '' })
    setError('')
  }, [open, subject])

  const save = async () => {
    if (!f.name.trim()) return setError('Escribe el nombre de la asignatura')
    const body = { name: f.name.trim(), code: f.code.trim().toUpperCase(), teacher: f.teacher.trim(), color: f.color, icon: f.icon }
    try {
      if (subject) {
        await update('subjects', subject.id, body)
        toast('Asignatura actualizada')
      } else {
        const row = await create('subjects', body)
        const topics = f.topics.split('\n').map((t) => t.trim()).filter(Boolean)
        for (let i = 0; i < topics.length; i++) await create('topics', { subject_id: row.id, name: topics[i], position: i })
        toast('Asignatura creada')
      }
      onClose()
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={subject ? 'Editar asignatura' : 'Nueva asignatura'} footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save}>{subject ? 'Guardar' : 'Crear'}</Button></>}>
      <form onSubmit={(e) => { e.preventDefault(); save() }} className="grid grid-cols-3 gap-4">
        <Field label="Nombre *" error={error} className="col-span-2"><Input autoFocus value={f.name || ''} onChange={(e) => setF({ ...f, name: e.target.value })} invalid={error} placeholder="Ej. Servicios de Red" /></Field>
        <Field label="Siglas"><Input value={f.code || ''} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="SRI" /></Field>
        <Field label="Profesor/a" className="col-span-3"><Input value={f.teacher || ''} onChange={(e) => setF({ ...f, teacher: e.target.value })} placeholder="Opcional" /></Field>
        <Field label="Color" className="col-span-3">
          <div className="flex gap-2">
            {Object.entries(COLORS).map(([k, c]) => (
              <button key={k} type="button" aria-label={k} onClick={() => setF({ ...f, color: k })} className={`h-8 w-8 rounded-full bg-gradient-to-br ${c.gradient} ${f.color === k ? 'scale-110 ring-2 ring-slate-900 ring-offset-2' : 'opacity-80'}`} />
            ))}
          </div>
        </Field>
        <Field label="Icono" className="col-span-3">
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(ICONS).map(([k, Icon]) => (
              <button key={k} type="button" aria-label={k} onClick={() => setF({ ...f, icon: k })} className={`flex h-9 w-9 items-center justify-center rounded-xl ${f.icon === k ? 'bg-indigo-600 text-white' : 'bg-slate-50 text-slate-500 hover:bg-indigo-50'}`}><Icon size={16} /></button>
            ))}
          </div>
        </Field>
        {!subject && (
          <Field label="Temas" hint="Uno por línea. Puedes añadirlos después." className="col-span-3">
            <Textarea value={f.topics || ''} onChange={(e) => setF({ ...f, topics: e.target.value })} placeholder={'DHCP\nDNS\nServidor web'} />
          </Field>
        )}
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  )
}

function InlineInput({ initial = '', onSave, onCancel, placeholder }) {
  const [v, setV] = useState(initial)
  const ref = useRef(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <form onSubmit={(e) => { e.preventDefault(); v.trim() ? onSave(v.trim()) : onCancel() }} className="flex flex-1 items-center gap-1">
      <input ref={ref} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && onCancel()} placeholder={placeholder} className="min-w-0 flex-1 rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[12px] focus:outline-none focus:ring-2 focus:ring-indigo-100" />
      <IconButton icon={Check} label="Guardar" tone="primary" type="submit" className="!h-7 !w-7" />
      <IconButton icon={X} label="Cancelar" onClick={onCancel} className="!h-7 !w-7" />
    </form>
  )
}

function SubjectCard({ subject, index, highlighted, onEdit }) {
  const { data, create, update, remove } = useData()
  const { vmMeta } = useLookups()
  const { vms } = useProxmox()
  const { navigate } = useNav()
  const toast = useToast()
  const confirm = useConfirm()
  const [editing, setEditing] = useState(null)
  const [adding, setAdding] = useState(false)
  const c = getColor(subject.color)
  const topics = data.topics.filter((t) => t.subject_id === subject.id).sort((a, b) => a.position - b.position || a.id - b.id)
  const done = topics.filter((t) => t.done).length
  const tasks = data.tasks.filter((t) => t.subject_id === subject.id)
  const pending = tasks.filter(isOpen).length
  const graded = tasks.filter((t) => t.grade !== null && t.grade !== undefined)
  const avg = graded.length ? graded.reduce((a, t) => a + t.grade, 0) / graded.length : null
  const mins = data.sessions.filter((s) => s.subject_id === subject.id).reduce((a, s) => a + s.minutes, 0)
  const machines = vms.filter((v) => vmMeta.get(v.vmid)?.subject_id === subject.id)

  const safe = (fn) => async (...a) => {
    try {
      await fn(...a)
    } catch (e) {
      toast(e.message, 'error')
    }
  }
  const toggle = safe((t) => update('topics', t.id, { done: t.done ? 0 : 1 }))
  const addTopic = safe(async (name) => {
    await create('topics', { subject_id: subject.id, name, position: topics.length })
    setAdding(false)
  })
  const rename = safe(async (t, name) => {
    await update('topics', t.id, { name })
    setEditing(null)
  })
  const delTopic = safe(async (t) => {
    if (await confirm({ title: '¿Eliminar tema?', message: `Se eliminará “${t.name}”. Las tareas vinculadas a este tema se quedan sin tema.` })) {
      await remove('topics', t.id)
      toast('Tema eliminado')
    }
  })
  const delSubject = safe(async () => {
    if (await confirm({ title: `¿Eliminar ${subject.name}?`, message: `Se borrarán sus ${topics.length} temas. Sus ${tasks.length} tareas, apuntes y sesiones de estudio se conservan pero quedan sin asignatura.` })) {
      await remove('subjects', subject.id)
      toast('Asignatura eliminada')
    }
  })

  return (
    <GlassCard delay={0.1 + index * 0.05} hover={false} className={`flex flex-col p-5 ${highlighted ? 'ring-2 ring-indigo-300' : ''}`}>
      <div className="mb-4 flex items-start gap-3">
        <SubjectIcon subject={subject} />
        <div className="min-w-0 flex-1 leading-tight">
          <h4 className="text-[14px] font-semibold text-slate-900">{subject.name}</h4>
          <p className="text-[11px] text-slate-500">{[subject.code, subject.teacher].filter(Boolean).join(' · ') || 'Sin siglas'}</p>
        </div>
        <ActionsMenu items={[
          { label: 'Editar', icon: Pencil, onClick: () => onEdit(subject) },
          { label: 'Ver tareas', icon: ListTodo, onClick: () => navigate('tareas', { subject: subject.id }) },
          { label: 'Eliminar', icon: Trash2, danger: true, onClick: delSubject },
        ]} />
      </div>

      <div className="flex items-center gap-4">
        <Ring value={topics.length ? done / topics.length : 0} color={c.color} size={80} stroke={8}>
          <span className="text-[16px] font-semibold text-slate-900"><CountUp value={topics.length ? Math.round((done / topics.length) * 100) : 0} suffix="%" /></span>
          <span className="text-[9px] text-slate-400">temario</span>
        </Ring>
        <div className="grid flex-1 grid-cols-2 gap-2 text-[11px]">
          {[
            ['Pendientes', pending],
            ['Nota media', avg !== null ? formatNumber(avg, 1) : '—'],
            ['Estudiado', formatMinutes(mins)],
            ['Máquinas', machines.length],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-slate-50/80 px-2.5 py-1.5">
              <p className="text-[10px] text-slate-400">{k}</p>
              <p className="text-[13px] font-semibold text-slate-800">{v}</p>
            </div>
          ))}
        </div>
      </div>

      {machines.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {machines.map((v) => (
            <button key={v.vmid} onClick={() => navigate('maquinas', { openId: v.vmid })} className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-indigo-50 hover:text-indigo-600">
              <span className={`h-1.5 w-1.5 rounded-full ${v.status === 'running' ? 'bg-emerald-500' : 'bg-slate-400'}`} />
              <Server size={10} /> {vmMeta.get(v.vmid)?.alias || v.name}
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 border-t border-slate-100 pt-3">
        <p className="mb-2 flex justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-400">Temas <span>{done}/{topics.length}</span></p>
        <ul className="space-y-0.5">
          <AnimatePresence initial={false}>
            {topics.map((t) => (
              <motion.li key={t.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="group flex min-h-8 items-center gap-2 rounded-lg px-1.5 hover:bg-white/70">
                {editing === t.id ? (
                  <InlineInput initial={t.name} onSave={(n) => rename(t, n)} onCancel={() => setEditing(null)} />
                ) : (
                  <>
                    <button onClick={() => toggle(t)} aria-label={t.done ? 'Marcar como pendiente' : 'Marcar como estudiado'} className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md border transition ${t.done ? 'border-transparent text-white' : 'border-slate-300 bg-white hover:border-indigo-400'}`} style={t.done ? { background: c.color } : undefined}>
                      {t.done ? <Check size={12} strokeWidth={3} /> : null}
                    </button>
                    <span className={`flex-1 text-[12px] ${t.done ? 'text-slate-400 line-through' : 'text-slate-700'}`}>{t.name}</span>
                    <span className="flex opacity-0 transition group-hover:opacity-100">
                      <IconButton icon={Pencil} label={`Renombrar ${t.name}`} tone="primary" onClick={() => setEditing(t.id)} className="!h-7 !w-7" />
                      <IconButton icon={Trash2} label={`Eliminar ${t.name}`} tone="danger" onClick={() => delTopic(t)} className="!h-7 !w-7" />
                    </span>
                  </>
                )}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        {adding ? (
          <div className="mt-1 px-1.5"><InlineInput placeholder="Nombre del tema" onSave={addTopic} onCancel={() => setAdding(false)} /></div>
        ) : (
          <button onClick={() => setAdding(true)} className="mt-1 flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 text-[12px] font-medium text-indigo-600 hover:bg-indigo-50"><Plus size={13} /> Añadir tema</button>
        )}
      </div>
    </GlassCard>
  )
}

export default function Subjects({ params = {} }) {
  const { data } = useData()
  const { subjects } = useLookups()
  const [editing, setEditing] = useState(null)
  const totalTopics = data.topics.length
  const doneTopics = data.topics.filter((t) => t.done).length

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle accent="asignaturas" subtitle={`${subjects.length} módulos · ${doneTopics} de ${totalTopics} temas estudiados. Marca cada tema cuando lo domines.`}>Tus</PageTitle>
        <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Nueva asignatura</Button>
      </div>
      {subjects.length === 0 ? (
        <EmptyState icon={GraduationCap} title="No hay asignaturas" text="Añade los módulos que estás cursando." action={<Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Nueva asignatura</Button>} />
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2 2xl:grid-cols-3">
          {subjects.map((s, i) => <SubjectCard key={s.id} subject={s} index={i} highlighted={params.openId === s.id} onEdit={setEditing} />)}
        </div>
      )}
      <SubjectForm open={!!editing} subject={editing !== 'new' ? editing : null} onClose={() => setEditing(null)} />
    </div>
  )
}
