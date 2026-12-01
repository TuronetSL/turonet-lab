import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useData } from './data.jsx'

/** Study timer that keeps running while you move between pages (and survives a reload). */
const TimerCtx = createContext(null)
const KEY = 'turonet-lab-timer'

const EMPTY = { status: 'idle', subjectId: null, mode: 'focus', startedAt: null, accumulated: 0, sessionStart: null }

function load() {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY)) }
  } catch {
    return EMPTY
  }
}

export function TimerProvider({ children }) {
  const { data, create } = useData()
  const [t, setT] = useState(load)
  const [now, setNow] = useState(Date.now())

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(t))
    } catch {
      /* ignore */
    }
  }, [t])

  useEffect(() => {
    if (t.status !== 'running') return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [t.status])

  const elapsed = Math.floor((t.accumulated + (t.status === 'running' ? now - t.startedAt : 0)) / 1000) // seconds
  const focusMin = Number(data?.settings?.pomodoroMinutes) || 25
  const breakMin = Number(data?.settings?.breakMinutes) || 5
  const target = (t.mode === 'focus' ? focusMin : breakMin) * 60
  const remaining = Math.max(0, target - elapsed)

  const start = useCallback((subjectId) => {
    setNow(Date.now())
    setT((x) => ({
      ...x,
      status: 'running',
      subjectId: subjectId ?? x.subjectId,
      startedAt: Date.now(),
      sessionStart: x.sessionStart || new Date().toISOString(),
    }))
  }, [])
  const pause = useCallback(() => setT((x) => (x.status === 'running' ? { ...x, status: 'paused', accumulated: x.accumulated + (Date.now() - x.startedAt), startedAt: null } : x)), [])
  const reset = useCallback(() => setT((x) => ({ ...EMPTY, subjectId: x.subjectId })), [])
  const setSubject = useCallback((subjectId) => setT((x) => ({ ...x, subjectId })), [])

  /** Saves the focus time as a study session (if at least 1 minute) and resets. */
  const finish = useCallback(async (note = '') => {
    const secs = Math.floor((t.accumulated + (t.status === 'running' ? Date.now() - t.startedAt : 0)) / 1000)
    const minutes = Math.round(secs / 60)
    let saved = null
    if (t.mode === 'focus' && minutes >= 1) {
      saved = await create('sessions', { subject_id: t.subjectId, started_at: t.sessionStart || new Date().toISOString(), minutes, note })
    }
    setT((x) => ({ ...EMPTY, subjectId: x.subjectId }))
    return saved
  }, [t, create])

  const switchMode = useCallback((mode) => setT((x) => ({ ...EMPTY, subjectId: x.subjectId, mode })), [])

  // Pomodoro finished: notify and stop
  useEffect(() => {
    if (t.status === 'running' && remaining === 0) {
      pause()
      try {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(t.mode === 'focus' ? '¡Pomodoro terminado! Toca descanso.' : 'Descanso terminado. ¡A por otro!')
        }
      } catch {
        /* ignore */
      }
      try {
        const ctx = new AudioContext()
        const o = ctx.createOscillator()
        o.frequency.value = 880
        o.connect(ctx.destination)
        o.start()
        o.stop(ctx.currentTime + 0.25)
      } catch {
        /* ignore */
      }
    }
  }, [remaining, t.status, t.mode, pause])

  const value = useMemo(
    () => ({ ...t, elapsed, remaining, target, start, pause, reset, finish, setSubject, switchMode }),
    [t, elapsed, remaining, target, start, pause, reset, finish, setSubject, switchMode],
  )
  return <TimerCtx.Provider value={value}>{children}</TimerCtx.Provider>
}

export const useTimer = () => useContext(TimerCtx)

export const clock = (secs) => `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`
