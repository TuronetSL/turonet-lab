import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { BellRing, Coffee, Pause, Play, Plus, RotateCcw, Square, Timer, Trash2 } from 'lucide-react'
import { GlassCard, PageTitle, ease, formatNumber } from '../components/ui.jsx'
import { Button, Field, IconButton, Input, Modal, useConfirm, useToast } from '../components/kit.jsx'
import { Ring } from '../components/charts.jsx'
import { Bar, SubjectBadge, SubjectSelect } from '../components/common.jsx'
import { formatDate, formatMinutes, useData, useLookups } from '../data.jsx'
import { useTimer, clock } from '../timer.jsx'
import { getColor } from '../icons.js'
import { minutesPerDay, weekStart } from './Dashboard.jsx'

function TimerCard() {
  const t = useTimer()
  const { subjectById } = useLookups()
  const toast = useToast()
  const [note, setNote] = useState('')
  const focus = t.mode === 'focus'
  const color = focus ? getColor(subjectById.get(t.subjectId)?.color).color : '#10b981'

  const finish = async () => {
    const saved = await t.finish(note)
    setNote('')
    if (saved) toast(`Sesión guardada: ${formatMinutes(saved.minutes)}`)
    else toast(focus ? 'Menos de 1 minuto: no se guarda la sesión' : 'Descanso terminado', 'info')
  }
  const askNotify = async () => {
    if (!('Notification' in window)) return toast('Este navegador no admite avisos', 'error')
    const p = await Notification.requestPermission()
    toast(p === 'granted' ? 'Te avisaré al terminar cada pomodoro' : 'Avisos bloqueados por el navegador', p === 'granted' ? 'success' : 'error')
  }

  return (
    <GlassCard delay={0.05} hover={false} className="flex flex-col items-center p-6">
      <div className="mb-5 flex w-full items-center justify-between">
        <div className="flex rounded-full bg-slate-100 p-0.5 text-[12px] font-medium">
          {[['focus', Timer, 'Concentración'], ['break', Coffee, 'Descanso']].map(([id, Icon, label]) => (
            <button key={id} onClick={() => t.status === 'idle' ? t.switchMode(id) : toast('Termina o reinicia el temporizador antes de cambiar', 'info')} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 ${t.mode === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}><Icon size={13} /> {label}</button>
          ))}
        </div>
        {'Notification' in window && Notification.permission !== 'granted' && <IconButton icon={BellRing} label="Activar avisos" tone="primary" onClick={askNotify} />}
      </div>

      <Ring value={t.target ? 1 - t.remaining / t.target : 0} color={color} size={230} stroke={14}>
        <span className="font-mono text-[46px] font-medium leading-none tracking-tight text-slate-900">{clock(t.remaining)}</span>
        <span className="mt-2 text-[12px] text-slate-500">{t.status === 'running' ? (focus ? 'Concentrado…' : 'Descansando…') : t.status === 'paused' ? 'En pausa' : focus ? 'Listo para empezar' : 'Descanso'}</span>
        {t.elapsed > 0 && <span className="mt-1 text-[11px] text-slate-400">llevas {formatMinutes(Math.floor(t.elapsed / 60))}</span>}
      </Ring>

      {focus && (
        <div className="mt-5 w-full max-w-xs space-y-2">
          <SubjectSelect value={t.subjectId} onChange={t.setSubject} emptyLabel="¿Qué vas a estudiar?" />
          {t.status !== 'idle' && <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nota de la sesión (opcional)" />}
        </div>
      )}

      <div className="mt-5 flex items-center gap-2">
        {t.status === 'running' ? (
          <Button variant="dark" icon={Pause} onClick={t.pause}>Pausar</Button>
        ) : (
          <Button variant="primary" icon={Play} onClick={() => t.start()}>{t.status === 'paused' ? 'Reanudar' : 'Empezar'}</Button>
        )}
        {t.status !== 'idle' && (
          <>
            <Button icon={Square} onClick={finish}>{focus ? 'Terminar y guardar' : 'Terminar'}</Button>
            <IconButton icon={RotateCcw} label="Reiniciar sin guardar" onClick={t.reset} />
          </>
        )}
      </div>
      <p className="mt-4 text-center text-[11px] text-slate-400">El temporizador sigue aunque cambies de página. Ajusta la duración en Ajustes.</p>
    </GlassCard>
  )
}

function ManualSession({ open, onClose }) {
  const { create } = useData()
  const toast = useToast()
  const [f, setF] = useState({ subject_id: null, date: new Date().toISOString().slice(0, 10), minutes: '60', note: '' })
  const save = async () => {
    const minutes = parseInt(f.minutes, 10)
    if (!(minutes > 0 && minutes < 1440)) return toast('Indica los minutos (1-1439)', 'error')
    await create('sessions', { subject_id: f.subject_id, started_at: new Date(`${f.date}T18:00:00`).toISOString(), minutes, note: f.note })
    toast('Sesión añadida')
    onClose()
  }
  return (
    <Modal open={open} onClose={onClose} width="max-w-sm" title="Añadir sesión a mano" subtitle="Para cuando estudiaste sin el temporizador" footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={save}>Añadir</Button></>}>
      <div className="space-y-3">
        <Field label="Asignatura"><SubjectSelect value={f.subject_id} onChange={(v) => setF({ ...f, subject_id: v })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Día"><Input type="date" value={f.date} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Minutos"><Input type="number" min="1" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></Field>
        </div>
        <Field label="Nota"><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Opcional" /></Field>
      </div>
    </Modal>
  )
}

export default function Study() {
  const { data, remove } = useData()
  const { subjects, subjectById } = useLookups()
  const toast = useToast()
  const confirm = useConfirm()
  const [manual, setManual] = useState(false)
  const goal = Number(data.settings.weeklyGoalHours) || 10

  const stats = useMemo(() => {
    const ws = weekStart()
    const week = data.sessions.filter((s) => new Date(s.started_at).getTime() >= ws)
    const monthAgo = Date.now() - 30 * 86400000
    const month = data.sessions.filter((s) => new Date(s.started_at).getTime() >= monthAgo)
    const bySubject = subjects.map((s) => ({ s, mins: month.filter((x) => x.subject_id === s.id).reduce((a, x) => a + x.minutes, 0) })).sort((a, b) => b.mins - a.mins)
    const other = month.filter((x) => !x.subject_id).reduce((a, x) => a + x.minutes, 0)
    return { weekMins: week.reduce((a, x) => a + x.minutes, 0), monthMins: month.reduce((a, x) => a + x.minutes, 0), per14: minutesPerDay(data.sessions, 14), bySubject, other, count: month.length }
  }, [data.sessions, subjects])

  const maxDay = Math.max(60, ...stats.per14)
  const maxSubject = Math.max(1, ...stats.bySubject.map((x) => x.mins))
  const del = async (s) => {
    if (!(await confirm({ title: '¿Eliminar sesión?', message: `Se borrará la sesión de ${formatMinutes(s.minutes)} del ${formatDate(s.started_at)}.` }))) return
    await remove('sessions', s.id)
    toast('Sesión eliminada')
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle accent="estudio" subtitle={`${formatMinutes(stats.weekMins)} esta semana de ${goal} h de objetivo · ${formatMinutes(stats.monthMins)} en 30 días`}>Sesiones de</PageTitle>
        <Button icon={Plus} onClick={() => setManual(true)}>Añadir sesión a mano</Button>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-4"><TimerCard /></div>

        <div className="space-y-5 xl:col-span-8">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <GlassCard delay={0.1} className="flex items-center gap-4 p-5 md:col-span-1">
              <Ring value={Math.min(1, stats.weekMins / 60 / goal)} color="#6366f1" size={78} stroke={8}>
                <span className="text-[14px] font-semibold text-slate-900">{Math.round((stats.weekMins / 60 / goal) * 100)}%</span>
              </Ring>
              <div className="leading-tight">
                <p className="text-[12px] text-slate-500">Objetivo semanal</p>
                <p className="text-[18px] font-semibold text-slate-900">{formatNumber(stats.weekMins / 60, 1)} / {goal} h</p>
              </div>
            </GlassCard>
            <GlassCard delay={0.15} className="p-5 md:col-span-2">
              <p className="mb-3 text-[13px] font-semibold text-slate-900">Últimos 14 días</p>
              <div className="flex h-24 items-end gap-1.5">
                {stats.per14.map((m, i) => {
                  const d = new Date(Date.now() - (13 - i) * 86400000)
                  return (
                    <div key={i} className="group flex flex-1 flex-col items-center gap-1" title={`${formatDate(d.toISOString())}: ${formatMinutes(m)}`}>
                      <motion.div initial={{ height: 0 }} animate={{ height: `${(m / maxDay) * 80}px` }} transition={{ duration: 0.6, delay: i * 0.03, ease }} className={`w-full min-h-[3px] rounded-md ${i === 13 ? 'bg-indigo-600' : 'bg-indigo-300 group-hover:bg-indigo-400'}`} />
                      <span className="text-[9px] text-slate-400">{d.toLocaleDateString('es-ES', { weekday: 'narrow' })}</span>
                    </div>
                  )
                })}
              </div>
            </GlassCard>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <GlassCard delay={0.2} hover={false} className="p-5">
              <p className="mb-3 text-[13px] font-semibold text-slate-900">Por asignatura · 30 días</p>
              <ul className="space-y-3">
                {stats.bySubject.map(({ s, mins }) => (
                  <li key={s.id}>
                    <div className="mb-1 flex justify-between text-[12px]"><span className="font-medium text-slate-700">{s.code || s.name}</span><span className="text-slate-500">{formatMinutes(mins)}</span></div>
                    <Bar value={mins / maxSubject} color={getColor(s.color).color} />
                  </li>
                ))}
                {stats.other > 0 && <li className="text-[11px] text-slate-400">Sin asignatura: {formatMinutes(stats.other)}</li>}
              </ul>
            </GlassCard>
            <GlassCard delay={0.25} hover={false} className="p-5">
              <p className="mb-3 text-[13px] font-semibold text-slate-900">Historial</p>
              {data.sessions.length === 0 && <p className="text-[12px] text-slate-500">Aún no hay sesiones. ¡Empieza un pomodoro!</p>}
              <ul className="max-h-72 space-y-1 overflow-y-auto pr-1">
                {data.sessions.slice(0, 40).map((s) => (
                  <li key={s.id} className="group flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-white/70">
                    <span className="h-8 w-1 rounded-full" style={{ background: getColor(subjectById.get(s.subject_id)?.color).color }} />
                    <div className="min-w-0 flex-1 leading-tight">
                      <p className="text-[12px] font-semibold text-slate-800">{formatMinutes(s.minutes)} <span className="font-normal text-slate-500">· {subjectById.get(s.subject_id)?.code || 'General'}</span></p>
                      <p className="truncate text-[11px] text-slate-400">{formatDate(s.started_at, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{s.note ? ` · ${s.note}` : ''}</p>
                    </div>
                    <IconButton icon={Trash2} label="Eliminar sesión" tone="danger" onClick={() => del(s)} className="opacity-0 group-hover:opacity-100" />
                  </li>
                ))}
              </ul>
            </GlassCard>
          </div>
        </div>
      </div>
      <ManualSession open={manual} onClose={() => setManual(false)} />
    </div>
  )
}
