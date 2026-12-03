// Telegram bot: daily digest, Moodle and machine alerts, and a few commands.
// Only talks to the chat linked with a one-time code from the panel.
import { randomInt } from 'node:crypto'
import { db, getSettings } from './db.js'

const KEY = { chat: 'telegramChatId', prefs: 'telegramPrefs', lastDaily: 'telegramLastDaily' }
// vmAlertsPanel: also tell about machines you shut down yourself from the panel
const DEFAULT_PREFS = { daily: true, dailyTime: '08:00', moodle: true, vmAlerts: true, vmAlertsPanel: true, netNew: true, monitors: true,
  // Homelab health (health.js): resources, reboots and the panel's certificate · failed Proxmox tasks · thresholds
  health: true, tasks: true, diskPct: 90, memPct: 90, cpuPct: 90, hotMinutes: 10 }
const OPEN = "status IN ('pendiente', 'en_curso')"

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const getKey = (k) => db.prepare('SELECT value FROM settings WHERE key = ?').get(k)?.value ?? null
const setKey = (k, v) =>
  v === null
    ? db.prepare('DELETE FROM settings WHERE key = ?').run(k)
    : db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, String(v))

export function createTelegram({ env = process.env, pve, isSelf, recentActions, syncMoodle, healthStatus }) {
  const token = (env.TELEGRAM_BOT_TOKEN || '').trim()
  const timeZone = (env.PANEL_TZ || env.MOODLE_TZ || 'Europe/Madrid').trim()
  const configured = /^\d+:[\w-]{20,}$/.test(token)
  let bot = null // { username, first_name }
  let pairing = null // { code, until }
  let offset = 0
  let stopped = false

  const prefs = () => {
    try {
      return { ...DEFAULT_PREFS, ...JSON.parse(getKey(KEY.prefs) || '{}') }
    } catch {
      return { ...DEFAULT_PREFS }
    }
  }
  const chatId = () => getKey(KEY.chat) || (env.TELEGRAM_CHAT_ID || '').trim() || null

  async function callApi(method, body = {}, timeoutMs = 15000) {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
    const data = await res.json().catch(() => ({}))
    if (!data.ok) {
      const msg = res.status === 401 ? 'Telegram rechaza el token del bot. Revisa TELEGRAM_BOT_TOKEN.' : `Telegram: ${data.description || res.status}`
      throw Object.assign(new Error(msg), { status: res.status === 401 ? 401 : 502 })
    }
    return data.result
  }

  /** text can be a string or { text, keyboard } (keyboard = rows of inline buttons). */
  async function send(msg, to = chatId()) {
    if (!configured || !to) return false
    const { text, keyboard } = typeof msg === 'string' ? { text: msg } : msg
    await callApi('sendMessage', {
      chat_id: to, text, parse_mode: 'HTML', disable_web_page_preview: true,
      ...(keyboard?.length ? { reply_markup: { inline_keyboard: keyboard } } : {}),
    })
    return true
  }
  const safeSend = (msg) => send(msg).catch((e) => console.log(`  Telegram: ${e.message}`))

  // ——— Dates in the student's time zone ———
  const ymd = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  const addDays = (s, n) => {
    const d = new Date(`${s}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() + n)
    return d.toISOString().slice(0, 10)
  }
  const nice = (s) => new Date(`${s}T12:00:00Z`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
  const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 86400000)

  // ——— Message builders (read straight from SQLite) ———
  /** Tasks due between two dates; includes the ones already done (they're shown crossed out). */
  const tasksBetween = (from, to) =>
    db.prepare(
      `SELECT t.id, t.title, t.type, t.status, t.due_date, t.source, s.code FROM tasks t LEFT JOIN subjects s ON s.id = t.subject_id
       WHERE t.due_date BETWEEN ? AND ? ORDER BY t.due_date, (t.status IN ('entregada', 'calificada')), (t.type = 'examen') DESC`,
    ).all(from, to)
  const isOpenTask = (t) => t.status === 'pendiente' || t.status === 'en_curso'
  const line = (t, withDate = false) => {
    const body = `${t.code ? `<b>${esc(t.code)}</b> · ` : ''}${esc(t.title)}`
    const date = withDate ? ` <i>(${nice(t.due_date)})</i>` : ''
    return isOpenTask(t) ? `${t.type === 'examen' ? '🎓' : '•'} ${body}${date}` : `✅ <s>${body}</s>${date}`
  }
  /** One "✅ Hecha" button per pending task (max 8). view: 'd' = /hoy, 'w' = /semana (to refresh the right message). */
  const doneButtons = (list, view) =>
    list
      .filter(isOpenTask)
      .slice(0, 8)
      .map((t) => [{ text: `✅ Hecha: ${t.title.length > 34 ? `${t.title.slice(0, 33)}…` : t.title}`, callback_data: `done:${t.id}:${view}` }])

  function digest({ greeting = true } = {}) {
    const today = ymd()
    const name = (getSettings().userName || '').split(' ')[0]
    const todayList = tasksBetween(today, today)
    const tomorrow = tasksBetween(addDays(today, 1), addDays(today, 1))
    const exams = tasksBetween(addDays(today, 2), addDays(today, 7)).filter((t) => t.type === 'examen' && isOpenTask(t))
    const overdue = db.prepare(`SELECT count(*) n FROM tasks WHERE ${OPEN} AND due_date < ?`).get(today).n
    const parts = []
    if (greeting) parts.push(`☀️ <b>Buenos días${name ? `, ${esc(name)}` : ''}</b> — ${nice(today)}`)
    if (!todayList.length) parts.push('\n✅ Hoy no tienes entregas.')
    else {
      const allDone = todayList.every((t) => !isOpenTask(t))
      parts.push(`\n<b>Para hoy</b>${allDone ? ' — ¡todo hecho! 🎉' : ''}\n${todayList.map((t) => line(t)).join('\n')}`)
    }
    if (tomorrow.length) parts.push(`\n<b>Para mañana</b>\n${tomorrow.map((t) => line(t)).join('\n')}`)
    if (exams.length) parts.push(`\n<b>Exámenes esta semana</b>\n${exams.map((t) => `🎓 <b>${esc(t.code || '')}</b> ${esc(t.title)} — en ${daysBetween(today, t.due_date)} días (${nice(t.due_date)})`).join('\n')}`)
    if (overdue) parts.push(`\n⚠️ Tienes <b>${overdue}</b> entrega${overdue === 1 ? '' : 's'} fuera de plazo.`)
    return { text: parts.join('\n'), keyboard: doneButtons([...todayList, ...tomorrow], 'd') }
  }

  function week() {
    const today = ymd()
    const list = tasksBetween(today, addDays(today, 6))
    if (!list.length) return { text: '📅 <b>Próximos 7 días</b>\n\nNada pendiente. 🎉' }
    const pending = list.filter(isOpenTask).length
    return {
      text: `📅 <b>Próximos 7 días</b> — ${pending ? `${pending} por hacer` : 'todo hecho 🎉'}\n\n${list.map((t) => line(t, true)).join('\n')}`,
      keyboard: doneButtons(list, 'w'),
    }
  }

  /** "✅ Hecha" button pressed: mark the task as done and refresh the message it came from. */
  async function handleCallback(q) {
    const from = String(q.message?.chat?.id ?? '')
    const answer = (text) => callApi('answerCallbackQuery', { callback_query_id: q.id, text }).catch(() => {})
    if (from !== chatId()) return answer('Este bot es privado')
    const [action, idStr, view] = String(q.data || '').split(':')
    if (action !== 'done') return answer('')
    const task = db.prepare('SELECT id, title, status FROM tasks WHERE id = ?').get(Number(idStr))
    if (!task) return answer('Esa tarea ya no existe')
    if (isOpenTask(task)) db.prepare("UPDATE tasks SET status = 'entregada' WHERE id = ?").run(task.id)
    await answer(`✅ ${task.title.slice(0, 60)} — hecha`)
    const fresh = view === 'w' ? week() : digest({ greeting: false })
    await callApi('editMessageText', {
      chat_id: from, message_id: q.message.message_id, text: fresh.text, parse_mode: 'HTML', disable_web_page_preview: true,
      reply_markup: { inline_keyboard: fresh.keyboard || [] },
    }).catch(() => {}) // "message is not modified" and similar are harmless
  }

  function examsMsg() {
    const today = ymd()
    const list = db.prepare(
      `SELECT t.title, t.due_date, s.code FROM tasks t LEFT JOIN subjects s ON s.id = t.subject_id
       WHERE t.type = 'examen' AND t.status <> 'calificada' AND t.due_date >= ? ORDER BY t.due_date LIMIT 15`,
    ).all(today)
    if (!list.length) return '🎓 No tienes exámenes apuntados.'
    return `🎓 <b>Próximos exámenes</b>\n\n${list.map((t) => `<b>${esc(t.code || '—')}</b> ${esc(t.title)}\n    ${nice(t.due_date)} · ${daysBetween(today, t.due_date) === 0 ? '¡hoy!' : `en ${daysBetween(today, t.due_date)} días`}`).join('\n')}`
  }

  async function machinesMsg() {
    try {
      const list = (await pve.resources()).filter((v) => !v.template).sort((a, b) => a.vmid - b.vmid)
      const on = list.filter((v) => v.status === 'running')
      return `🖥️ <b>Máquinas</b> — ${on.length} de ${list.length} encendidas\n\n${list
        .map((v) => `${v.status === 'running' ? '🟢' : '⚪'} <code>${v.vmid}</code> ${esc(v.name)}${v.status === 'running' ? ` · CPU ${Math.round(v.cpu * 100)}%` : ''}`)
        .join('\n')}`
    } catch (e) {
      return `❌ No puedo leer Proxmox: ${esc(e.message)}`
    }
  }

  function alertsMsg() {
    const st = healthStatus?.()
    if (!st) return 'Las alertas no están disponibles.'
    const active = st.active.length ? st.active.map((a) => `⚠️ ${esc(a.title)}`).join('\n') : '✅ Todo en orden: discos, RAM, CPU y certificado.'
    const recent = st.log.slice(0, 5).map((l) => `${l.level === 'ok' ? '🟢' : l.level === 'error' ? '🔴' : '🟠'} ${new Date(l.at).toLocaleString('es-ES', { timeZone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${esc(l.text)}`)
    return `🩺 <b>Estado del homelab</b>\n\n${active}${recent.length ? `\n\n<b>Últimos avisos</b>\n${recent.join('\n')}` : ''}`
  }

  const HELP = [
    '🤖 <b>Turonet Lab</b>',
    '',
    '/hoy — resumen de hoy',
    '/semana — entregas de los próximos 7 días',
    '/examenes — próximos exámenes',
    '/maquinas — estado de tus máquinas',
    '/alertas — problemas activos del homelab',
    '/moodle — sincronizar Moodle ahora',
    '/ayuda — esta ayuda',
  ].join('\n')

  // ——— Incoming messages (long polling) ———
  async function handle(msg) {
    const from = String(msg.chat?.id ?? '')
    const text = (msg.text || '').trim()
    const [cmdRaw, arg] = text.split(/\s+/)
    const cmd = (cmdRaw || '').split('@')[0].toLowerCase()

    if (cmd === '/vincular' || (cmd === '/start' && arg)) {
      const code = arg || ''
      if (pairing && Date.now() < pairing.until && code === pairing.code) {
        setKey(KEY.chat, from)
        pairing = null
        await send(`✅ <b>Vinculado</b>. A partir de ahora recibirás aquí los avisos de Turonet Lab.\n\n${HELP}`, from)
      } else {
        await send('❌ Código no válido o caducado. Genera uno nuevo en <b>Ajustes → Telegram</b> del panel.', from)
      }
      return
    }
    if (from !== chatId()) {
      // Not the owner: don't reveal anything
      if (cmd === '/start') await send('Este bot es privado. Para vincularlo, usa el código que aparece en Ajustes → Telegram del panel.', from)
      return
    }
    if (cmd === '/hoy' || cmd === '/resumen') return send(digest({ greeting: false }))
    if (cmd === '/semana') return send(week())
    if (cmd === '/examenes' || cmd === '/exámenes') return send(examsMsg())
    if (cmd === '/maquinas' || cmd === '/máquinas') return send(await machinesMsg())
    if (cmd === '/alertas' || cmd === '/estado') return send(alertsMsg())
    if (cmd === '/moodle') {
      if (!syncMoodle) return send('Moodle no está configurado en el panel.')
      try {
        const r = await syncMoodle({ notify: false })
        return send(`🔄 Moodle sincronizado: <b>${r.added}</b> nuevas, ${r.updated} actualizadas.`)
      } catch (e) {
        return send(`❌ Moodle: ${esc(e.message)}`)
      }
    }
    return send(HELP)
  }

  async function poll() {
    while (!stopped) {
      try {
        const updates = await callApi('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] }, 35000)
        for (const u of updates) {
          offset = u.update_id + 1
          if (u.message) await handle(u.message).catch((e) => console.log(`  Telegram: ${e.message}`))
          if (u.callback_query) await handleCallback(u.callback_query).catch((e) => console.log(`  Telegram: ${e.message}`))
        }
      } catch (e) {
        if (e.status === 401) {
          console.log(`  ${e.message}`)
          return
        }
        await new Promise((r) => setTimeout(r, 10000))
      }
    }
  }

  // ——— Machine watcher: alert when something goes down without you doing it ———
  const lastState = new Map()
  const downAlerted = new Set()
  let proxmoxDown = 0
  async function watchMachines() {
    if (!prefs().vmAlerts || !chatId()) return
    let list
    try {
      list = await pve.resources()
      if (proxmoxDown >= 3) await safeSend('✅ La conexión con Proxmox ha vuelto.')
      proxmoxDown = 0
    } catch (e) {
      proxmoxDown++
      if (proxmoxDown === 3) await safeSend(`🚨 <b>No puedo conectar con Proxmox</b> desde hace 3 minutos.\n${esc(e.message)}`)
      return
    }
    for (const v of list) {
      if (v.template || isSelf(v)) continue
      const prev = lastState.get(v.vmid)
      lastState.set(v.vmid, v.status)
      if (!prev || prev === v.status) continue
      const byPanel = Date.now() - (recentActions.get(v.vmid) || 0) < 5 * 60000
      const time = new Intl.DateTimeFormat('es-ES', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date())
      if (prev === 'running' && v.status !== 'running') {
        if (byPanel && !prefs().vmAlertsPanel) continue
        downAlerted.add(v.vmid)
        await safeSend(
          byPanel
            ? `🔌 <b>${esc(v.name)}</b> (<code>${v.vmid}</code>) se ha apagado a las ${time}.\nApagada desde el panel.`
            : `⚠️ <b>${esc(v.name)}</b> (<code>${v.vmid}</code>) se ha apagado a las ${time}.\nNo ha sido desde el panel: puede que se haya colgado, o que la hayan apagado desde Proxmox o desde dentro de la máquina.`,
        )
      } else if (v.status === 'running' && downAlerted.has(v.vmid)) {
        downAlerted.delete(v.vmid)
        await safeSend(`✅ <b>${esc(v.name)}</b> (<code>${v.vmid}</code>) vuelve a estar encendida.`)
      }
    }
  }

  // ——— Daily digest ———
  async function dailyTick() {
    const p = prefs()
    if (!p.daily || !chatId()) return
    const today = ymd()
    if (getKey(KEY.lastDaily) === today) return
    const [h, m] = (p.dailyTime || '08:00').split(':').map(Number)
    const nowStr = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date())
    const [nh, nm] = nowStr.split(':').map(Number)
    const minutes = nh * 60 + nm - (h * 60 + m)
    if (minutes < 0 || minutes > 180) return // only within 3 h after the chosen time (e.g. after a restart)
    setKey(KEY.lastDaily, today)
    await safeSend(digest())
  }

  return {
    configured,
    async start() {
      if (!configured) return
      try {
        bot = await callApi('getMe')
        console.log(`→ Telegram: bot @${bot.username}${chatId() ? ' (vinculado)' : ' (sin vincular: Ajustes → Telegram)'}`)
      } catch (e) {
        console.log(`→ Telegram: ${e.message}`)
        return
      }
      poll()
      setInterval(() => dailyTick().catch(() => {}), 30000)
      setTimeout(() => watchMachines().catch(() => {}), 20000)
      setInterval(() => watchMachines().catch(() => {}), 60000)
    },
    stop() {
      stopped = true
    },
    checkMachines: () => watchMachines(),
    getPrefs: () => prefs(),
    /** For other modules: send if Telegram is set up and linked, never throws. */
    async notify(html) {
      if (configured && chatId()) await safeSend(html)
    },
    status() {
      return {
        configured,
        bot: bot ? { username: bot.username, name: bot.first_name } : null,
        linked: !!chatId(),
        prefs: prefs(),
        timeZone,
        pairing: pairing && Date.now() < pairing.until ? { code: pairing.code, expiresAt: new Date(pairing.until).toISOString() } : null,
        lastDaily: getKey(KEY.lastDaily),
      }
    },
    startPairing() {
      if (!configured) throw Object.assign(new Error('Falta TELEGRAM_BOT_TOKEN en el archivo .env'), { status: 400 })
      pairing = { code: String(randomInt(100000, 1000000)), until: Date.now() + 10 * 60000 }
      return this.status()
    },
    unlink() {
      setKey(KEY.chat, null)
      return this.status()
    },
    setPrefs(patch) {
      const next = { ...prefs() }
      if (typeof patch.daily === 'boolean') next.daily = patch.daily
      if (typeof patch.moodle === 'boolean') next.moodle = patch.moodle
      if (typeof patch.vmAlerts === 'boolean') next.vmAlerts = patch.vmAlerts
      if (typeof patch.vmAlertsPanel === 'boolean') next.vmAlertsPanel = patch.vmAlertsPanel
      if (typeof patch.netNew === 'boolean') next.netNew = patch.netNew
      if (typeof patch.monitors === 'boolean') next.monitors = patch.monitors
      if (typeof patch.health === 'boolean') next.health = patch.health
      if (typeof patch.tasks === 'boolean') next.tasks = patch.tasks
      for (const [k, min, max] of [['diskPct', 50, 99], ['memPct', 50, 99], ['cpuPct', 50, 100], ['hotMinutes', 2, 120]]) {
        const v = Number(patch[k])
        if (patch[k] != null && Number.isInteger(v) && v >= min && v <= max) next[k] = v
      }
      if (typeof patch.dailyTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(patch.dailyTime)) {
        if (patch.dailyTime !== next.dailyTime) setKey(KEY.lastDaily, null) // allow today's digest at the new time
        next.dailyTime = patch.dailyTime
      }
      setKey(KEY.prefs, JSON.stringify(next))
      return this.status()
    },
    async sendTest() {
      if (!chatId()) throw Object.assign(new Error('Primero vincula tu chat'), { status: 400 })
      await send('👋 Mensaje de prueba de <b>Turonet Lab</b>. ¡Funciona!')
    },
    async sendDigest() {
      if (!chatId()) throw Object.assign(new Error('Primero vincula tu chat'), { status: 400 })
      await send(digest())
    },
    /** Service monitor: a service went down or came back. */
    async onMonitorChange(m, { status, error, downFor }) {
      if (!prefs().monitors || !chatId()) return
      const what = m.type === 'http' ? m.target : m.type === 'tcp' ? `${m.target}:${m.port}` : m.type === 'dns' ? `DNS ${m.target} (${m.query})` : `ping ${m.target}`
      const time = new Intl.DateTimeFormat('es-ES', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date())
      if (status === 'down') {
        await safeSend(`🔴 <b>${esc(m.name)}</b> está caído (${time})\n<code>${esc(what)}</code>\n${esc(error || '')}`)
      } else {
        const dur = downFor == null ? '' : downFor < 60 ? ` tras ${downFor} s caído` : downFor < 3600 ? ` tras ${Math.round(downFor / 60)} min caído` : ` tras ${(downFor / 3600).toFixed(1)} h caído`
        await safeSend(`🟢 <b>${esc(m.name)}</b> vuelve a funcionar${dur}.`)
      }
    },
    /** Service monitor: an HTTPS certificate is about to expire. */
    async onCertWarning(m, days) {
      if (!prefs().monitors || !chatId()) return
      await safeSend(days < 0 ? `🔒 El certificado HTTPS de <b>${esc(m.name)}</b> ha caducado.` : `🔒 El certificado HTTPS de <b>${esc(m.name)}</b> caduca en ${days} días.`)
    },
    /** Called by the network inventory when unknown devices show up on the LAN. */
    async onNewDevices(list) {
      if (!prefs().netNew || !chatId() || !list.length) return
      const shown = list.slice(0, 10)
      const lines = shown.map((d) => `• <code>${esc(d.ip)}</code> ${d.hostname ? `<b>${esc(d.hostname)}</b> · ` : ''}${esc(d.vendor || 'fabricante desconocido')}\n    <code>${esc(d.mac)}</code>`)
      const more = list.length > shown.length ? `\n… y ${list.length - shown.length} más` : ''
      const title = list.length === 1 ? 'Equipo nuevo' : `${list.length} equipos nuevos`
      await safeSend(`🆕 <b>${title} en tu red</b>\n\n${lines.join('\n')}${more}\n\nSi es tuyo, márcalo como conocido en Herramientas → Inventario de red.`)
    },
    /** Called after each Moodle sync: tell about new, still-pending tasks. */
    async onMoodleSync(result) {
      if (!prefs().moodle || !chatId()) return
      const items = (result?.newItems || []).filter((i) => !i.past)
      if (items.length) {
        const shown = items.slice(0, 10)
        const text = `📚 <b>Moodle: ${items.length} entrega${items.length === 1 ? ' nueva' : 's nuevas'}</b>\n\n${shown
          .map((i) => `${i.type === 'examen' ? '🎓' : '•'} ${i.code ? `<b>${esc(i.code)}</b> · ` : ''}${esc(i.title)} <i>(${nice(i.due)})</i>`)
          .join('\n')}${items.length > shown.length ? `\n… y ${items.length - shown.length} más` : ''}`
        await safeSend(text)
      }
      const done = result?.submittedItems || []
      if (done.length) {
        await safeSend(`✅ <b>Moodle: ${done.length === 1 ? 'tarea entregada' : `${done.length} tareas entregadas`}</b>\n\n${done.slice(0, 10).map((t) => `✅ <s>${esc(t)}</s>`).join('\n')}\n\nYa no aparecen como pendientes.`)
      }
    },
  }
}
