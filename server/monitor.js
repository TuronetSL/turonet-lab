// Service monitor: checks your services every few seconds/minutes (web, port, ping, DNS),
// keeps 30 days of history, records outages and tells Telegram when something goes down or comes back.
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import dns from 'node:dns/promises'
import { db } from './db.js'
import { ping, validHost } from './nettools.js'

const TYPES = ['http', 'tcp', 'ping', 'dns']
const DNS_TYPES = ['A', 'AAAA', 'MX', 'TXT', 'NS', 'CNAME', 'PTR']
const KEEP_DAYS = 30
const bad = (msg) => Object.assign(new Error(msg), { status: 400 })
const nowSec = () => Math.floor(Date.now() / 1000)

// ——— Validation ———
export function cleanMonitor(body, current = {}) {
  const m = { ...current, ...body }
  const out = {}
  out.name = String(m.name || '').trim().slice(0, 80)
  if (!out.name) throw bad('Ponle un nombre')
  out.type = String(m.type || '').toLowerCase()
  if (!TYPES.includes(out.type)) throw bad('Tipo de comprobación no válido')

  const target = String(m.target || '').trim()
  if (out.type === 'http') {
    let url
    try {
      url = new URL(/^https?:\/\//i.test(target) ? target : `http://${target}`)
    } catch {
      throw bad('Escribe una URL válida, p. ej. https://192.168.19.110:8006')
    }
    if (!['http:', 'https:'].includes(url.protocol)) throw bad('La URL tiene que empezar por http:// o https://')
    out.target = url.toString()
    const codes = String(m.status_codes || '200-399').trim()
    if (!/^\d{3}(-\d{3})?(\s*,\s*\d{3}(-\d{3})?)*$/.test(codes)) throw bad('Códigos HTTP: p. ej. 200-399 o 200,301,401')
    out.status_codes = codes.replace(/\s+/g, '')
    out.expected = String(m.expected || '').trim().slice(0, 200) || null
    out.ignore_tls = m.ignore_tls === false || m.ignore_tls === 0 ? 0 : 1
  } else if (out.type === 'dns') {
    if (!net.isIP(target)) throw bad('El servidor DNS tiene que ser una IP, p. ej. 192.168.19.53')
    out.target = target
    out.record_type = DNS_TYPES.includes(String(m.record_type || 'A').toUpperCase()) ? String(m.record_type || 'A').toUpperCase() : 'A'
    const query = String(m.query || '').trim()
    if (out.record_type === 'PTR' ? !net.isIP(query) : !validHost(query)) throw bad(out.record_type === 'PTR' ? 'Para PTR consulta una IP' : 'Escribe el nombre a consultar, p. ej. ns1.ejemplo.local')
    out.query = query
    out.expected = String(m.expected || '').trim().slice(0, 200) || null
  } else {
    const host = validHost(target)
    if (!host) throw bad('Escribe una IP o un nombre de equipo válido')
    out.target = host
    if (out.type === 'tcp') {
      const port = Number(m.port)
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw bad('Puerto entre 1 y 65535')
      out.port = port
    }
  }

  const int = (v, def, min, max, msg) => {
    const n = v === undefined || v === null || v === '' ? def : Number(v)
    if (!Number.isFinite(n) || n < min || n > max) throw bad(msg)
    return Math.round(n)
  }
  out.interval_sec = int(m.interval_sec, 60, 20, 3600, 'Intervalo entre 20 segundos y 1 hora')
  out.timeout_ms = int(m.timeout_ms, 5000, 500, 30000, 'Tiempo de espera entre 0,5 y 30 segundos')
  out.retries = int(m.retries, 2, 1, 10, 'Fallos seguidos entre 1 y 10')
  out.notify = m.notify === false || m.notify === 0 ? 0 : 1
  out.enabled = m.enabled === false || m.enabled === 0 ? 0 : 1
  return out
}

// ——— Checks: each one returns { ok, latency, error, certExpires? } ———
const NET_ERRORS = {
  ECONNREFUSED: 'Conexión rechazada: el servicio no está escuchando en ese puerto',
  ECONNRESET: 'La conexión se cortó',
  EHOSTUNREACH: 'Equipo inalcanzable (¿apagado o en otra red?)',
  ENETUNREACH: 'Red inalcanzable',
  ENOTFOUND: 'No se encuentra ese nombre en el DNS',
  EAI_AGAIN: 'No se pudo resolver el nombre (DNS)',
  CERT_HAS_EXPIRED: 'El certificado HTTPS ha caducado',
  DEPTH_ZERO_SELF_SIGNED_CERT: 'Certificado autofirmado (activa “Aceptar certificados autofirmados”)',
  SELF_SIGNED_CERT_IN_CHAIN: 'Certificado firmado por una CA privada (activa “Aceptar certificados autofirmados”)',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'No se puede verificar el certificado HTTPS',
  ERR_TLS_CERT_ALTNAME_INVALID: 'El certificado no corresponde a ese nombre o IP',
}
const netError = (e, timeoutMs) => (e?.timeout ? `Sin respuesta en ${timeoutMs / 1000} s` : NET_ERRORS[e?.code] || e?.message || 'Error desconocido')

function codeMatches(code, spec) {
  return spec.split(',').some((part) => {
    const [a, b] = part.split('-').map(Number)
    return b ? code >= a && code <= b : code === a
  })
}

function checkHttp(m) {
  return new Promise((resolve) => {
    const url = new URL(m.target)
    const lib = url.protocol === 'https:' ? https : http
    const started = Date.now()
    let finished = false
    const finish = (r) => {
      if (finished) return
      finished = true
      resolve({ latency: Date.now() - started, ...r })
    }
    const req = lib.request(
      url,
      {
        method: 'GET',
        timeout: m.timeout_ms,
        rejectUnauthorized: !m.ignore_tls,
        headers: { 'User-Agent': 'TuronetLab-Monitor/1.0', Accept: '*/*' },
      },
      (res) => {
        let certExpires = null
        if (url.protocol === 'https:') {
          const cert = res.socket?.getPeerCertificate?.()
          if (cert?.valid_to) certExpires = new Date(cert.valid_to).toISOString()
        }
        const codeOk = codeMatches(res.statusCode, m.status_codes || '200-399')
        if (!m.expected) {
          res.resume()
          return finish({ ok: codeOk, certExpires, error: codeOk ? null : `Responde con código HTTP ${res.statusCode}` })
        }
        // Look for the expected text in the first 512 KB of the page
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (c) => {
          body += c
          if (body.length > 512 * 1024) res.destroy()
        })
        const done = () => {
          if (!codeOk) return finish({ ok: false, certExpires, error: `Responde con código HTTP ${res.statusCode}` })
          const found = body.toLowerCase().includes(m.expected.toLowerCase())
          finish({ ok: found, certExpires, error: found ? null : `La página no contiene “${m.expected}”` })
        }
        res.on('end', done)
        res.on('close', done)
      },
    )
    req.on('timeout', () => req.destroy(Object.assign(new Error('timeout'), { timeout: true })))
    req.on('error', (e) => finish({ ok: false, error: netError(e, m.timeout_ms) }))
    req.end()
  })
}

function checkTcp(m) {
  return new Promise((resolve) => {
    const started = Date.now()
    const sock = net.connect({ host: m.target, port: m.port })
    const done = (ok, error) => {
      sock.destroy()
      resolve({ ok, latency: Date.now() - started, error })
    }
    sock.setTimeout(m.timeout_ms, () => done(false, `Sin respuesta en ${m.timeout_ms / 1000} s (¿cortafuegos o equipo apagado?)`))
    sock.once('connect', () => done(true, null))
    sock.once('error', (e) => done(false, netError(e, m.timeout_ms)))
  })
}

async function checkPing(m) {
  try {
    const r = await ping(m.target, 2)
    if (r.received) return { ok: true, latency: Math.round(r.avg ?? 0) }
    return { ok: false, latency: null, error: 'No responde al ping' }
  } catch (e) {
    return { ok: false, latency: null, error: e.message }
  }
}

async function checkDns(m) {
  const resolver = new dns.Resolver({ timeout: m.timeout_ms, tries: 1 })
  resolver.setServers([m.target])
  const started = Date.now()
  try {
    const raw = m.record_type === 'PTR' ? await resolver.reverse(m.query) : await resolver.resolve(m.query, m.record_type)
    const records = raw.map((r) => (typeof r === 'string' ? r : Array.isArray(r) ? r.join('') : r.exchange || JSON.stringify(r)))
    const latency = Date.now() - started
    if (!records.length) return { ok: false, latency, error: 'Sin registros' }
    if (m.expected && !records.some((r) => r.toLowerCase().replace(/\.$/, '') === m.expected.toLowerCase().replace(/\.$/, ''))) {
      return { ok: false, latency, error: `Responde ${records.slice(0, 3).join(', ')} y se esperaba ${m.expected}` }
    }
    return { ok: true, latency }
  } catch (e) {
    const msgs = {
      ENOTFOUND: `${m.query} no existe en ese DNS (NXDOMAIN)`,
      ENODATA: `${m.query} no tiene registros ${m.record_type}`,
      ETIMEOUT: 'El servidor DNS no responde',
      ECONNREFUSED: 'El servidor DNS rechaza la conexión (¿está el servicio en marcha?)',
      ESERVFAIL: 'El servidor DNS devuelve SERVFAIL (revisa la zona)',
      EREFUSED: 'El servidor DNS rechaza la consulta (REFUSED)',
    }
    return { ok: false, latency: Date.now() - started, error: msgs[e.code] || e.message }
  }
}

export function runCheck(m) {
  return { http: checkHttp, tcp: checkTcp, ping: checkPing, dns: checkDns }[m.type](m)
}

// ——— Monitor engine ———
export function createMonitor({ onChange, onCertWarning }) {
  const running = new Set()
  let timer = null
  let lastPrune = 0

  const getOne = (id) => db.prepare('SELECT * FROM monitors WHERE id = ?').get(id)

  async function check(m) {
    if (running.has(m.id)) return
    running.add(m.id)
    try {
      const r = await runCheck(m)
      const now = new Date()
      const iso = now.toISOString()
      const fresh = getOne(m.id)
      if (!fresh) return // deleted meanwhile
      db.prepare('INSERT INTO monitor_checks (monitor_id, ts, ok, latency, error) VALUES (?, ?, ?, ?, ?)').run(m.id, Math.floor(now / 1000), r.ok ? 1 : 0, r.latency ?? null, r.error || null)

      const fails = r.ok ? 0 : fresh.fails + 1
      let status = fresh.status
      if (fresh.status === 'paused') status = 'paused' // manual check of a paused monitor: just record it
      // Down only after N failures in a row (avoids false alarms); back up at the first success
      else if (r.ok) status = 'up'
      else if (fails >= fresh.retries) status = 'down'
      else if (fresh.status === 'pending') status = 'pending'

      const changed = status !== fresh.status && (status === 'down' || (status === 'up' && fresh.status === 'down'))
      db.prepare('UPDATE monitors SET status = ?, fails = ?, latency = ?, last_error = ?, last_check = ?, last_change = CASE WHEN ? THEN ? ELSE COALESCE(last_change, ?) END, cert_expires = COALESCE(?, cert_expires) WHERE id = ?').run(
        status, fails, r.latency ?? null, r.ok ? null : r.error, iso, status !== fresh.status ? 1 : 0, iso, iso, r.certExpires || null, m.id,
      )

      let downFor = null
      if (status === 'down' && fresh.status !== 'down') {
        db.prepare('INSERT INTO monitor_incidents (monitor_id, started_at, error) VALUES (?, ?, ?)').run(m.id, iso, r.error || null)
      } else if (status === 'up' && fresh.status === 'down') {
        const inc = db.prepare('SELECT * FROM monitor_incidents WHERE monitor_id = ? AND ended_at IS NULL ORDER BY id DESC LIMIT 1').get(m.id)
        if (inc) {
          db.prepare('UPDATE monitor_incidents SET ended_at = ? WHERE id = ?').run(iso, inc.id)
          downFor = Math.round((now - new Date(inc.started_at)) / 1000)
        }
      }
      if (changed && fresh.notify && onChange) onChange({ ...fresh, status, last_error: r.error }, { status, error: r.error, downFor }).catch(() => {})

      // Certificate about to expire: warn once a day while it's under 14 days
      if (r.certExpires && fresh.notify && onCertWarning) {
        const days = Math.floor((new Date(r.certExpires) - now) / 86400000)
        const lastWarn = fresh.cert_alerted ? new Date(fresh.cert_alerted) : null
        if (days < 14 && (!lastWarn || now - lastWarn > 86400000)) {
          db.prepare('UPDATE monitors SET cert_alerted = ? WHERE id = ?').run(iso, m.id)
          onCertWarning(fresh, days).catch(() => {})
        }
      }
      return r
    } finally {
      running.delete(m.id)
    }
  }

  function tick() {
    const now = Date.now()
    const due = db
      .prepare("SELECT * FROM monitors WHERE enabled = 1")
      .all()
      .filter((m) => !m.last_check || now - new Date(m.last_check).getTime() >= m.interval_sec * 1000 - 500)
    // At most 10 checks at a time
    for (const m of due.slice(0, Math.max(0, 10 - running.size))) check(m).catch(() => {})
    if (now - lastPrune > 3600000) {
      lastPrune = now
      db.prepare('DELETE FROM monitor_checks WHERE ts < ?').run(nowSec() - KEEP_DAYS * 86400)
      db.prepare("DELETE FROM monitor_incidents WHERE ended_at IS NOT NULL AND ended_at < ?").run(new Date(now - 90 * 86400000).toISOString())
    }
  }

  /** Uptime %, average latency, 24 h of bars and recent latencies for each monitor. */
  function stats(m) {
    const t = nowSec()
    const agg = (since) => db.prepare('SELECT COUNT(*) n, SUM(ok) up, AVG(CASE WHEN ok = 1 THEN latency END) lat FROM monitor_checks WHERE monitor_id = ? AND ts >= ?').get(m.id, since)
    const pct = (a) => (a.n ? Math.round((a.up / a.n) * 10000) / 100 : null)
    const d1 = agg(t - 86400)
    const d7 = agg(t - 7 * 86400)
    const d30 = agg(t - 30 * 86400)
    // 48 bars of 30 minutes (oldest first)
    const start = t + 1 - 48 * 1800
    const rows = db.prepare('SELECT CAST((ts - ?) / 1800 AS INTEGER) b, COUNT(*) n, SUM(ok) up FROM monitor_checks WHERE monitor_id = ? AND ts >= ? GROUP BY b').all(start, m.id, start)
    const bars = Array.from({ length: 48 }, (_, i) => {
      const r = rows.find((x) => x.b === i)
      return r ? { n: r.n, up: r.up } : null
    })
    const recent = db.prepare('SELECT ts, ok, latency FROM monitor_checks WHERE monitor_id = ? ORDER BY ts DESC LIMIT 40').all(m.id).reverse()
    return {
      uptime: { d1: pct(d1), d7: pct(d7), d30: pct(d30) },
      avgLatency: d1.lat != null ? Math.round(d1.lat) : null,
      bars,
      recent,
    }
  }

  return {
    start() {
      // Monitors that were down when the panel stopped keep their open incident
      clearInterval(timer)
      timer = setInterval(tick, 5000)
      timer.unref?.()
      setTimeout(tick, 3000).unref?.()
    },
    list() {
      const monitors = db.prepare('SELECT * FROM monitors ORDER BY name COLLATE NOCASE').all()
      const incidents = db
        .prepare('SELECT i.*, m.name FROM monitor_incidents i JOIN monitors m ON m.id = i.monitor_id ORDER BY i.started_at DESC LIMIT 30')
        .all()
      return {
        monitors: monitors.map((m) => ({ ...m, ignore_tls: !!m.ignore_tls, notify: !!m.notify, enabled: !!m.enabled, checking: running.has(m.id), ...stats(m) })),
        incidents,
      }
    },
    summary() {
      const rows = db.prepare('SELECT id, name, status, enabled, last_error, last_change FROM monitors ORDER BY name COLLATE NOCASE').all()
      return {
        downList: rows.filter((r) => r.enabled && r.status === 'down').map(({ id, name, last_error, last_change }) => ({ id, name, last_error, last_change })),
        total: rows.length,
        up: rows.filter((r) => r.enabled && r.status === 'up').length,
        down: rows.filter((r) => r.enabled && r.status === 'down').length,
        paused: rows.filter((r) => !r.enabled).length,
      }
    },
    create(body) {
      const m = cleanMonitor(body)
      const cols = Object.keys(m)
      const id = Number(db.prepare(`INSERT INTO monitors (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map((c) => m[c] ?? null)).lastInsertRowid)
      check(getOne(id)).catch(() => {})
      return this.list()
    },
    update(id, body) {
      const current = getOne(id)
      if (!current) throw Object.assign(new Error('Monitor no encontrado'), { status: 404 })
      const m = cleanMonitor(body, current)
      const cols = Object.keys(m)
      db.prepare(`UPDATE monitors SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...cols.map((c) => m[c] ?? null), id)
      if (!m.enabled) {
        db.prepare("UPDATE monitors SET status = 'paused', fails = 0 WHERE id = ?").run(id)
        db.prepare('UPDATE monitor_incidents SET ended_at = ? WHERE monitor_id = ? AND ended_at IS NULL').run(new Date().toISOString(), id)
      } else if (current.status === 'paused' || ['type', 'target', 'port', 'query'].some((k) => m[k] !== undefined && m[k] !== current[k])) {
        db.prepare("UPDATE monitors SET status = 'pending', fails = 0, cert_expires = NULL WHERE id = ?").run(id)
        db.prepare('UPDATE monitor_incidents SET ended_at = ? WHERE monitor_id = ? AND ended_at IS NULL').run(new Date().toISOString(), id)
        check(getOne(id)).catch(() => {})
      }
      return this.list()
    },
    remove(id) {
      db.prepare('DELETE FROM monitors WHERE id = ?').run(id)
      return this.list()
    },
    async checkNow(id) {
      const m = getOne(id)
      if (!m) throw Object.assign(new Error('Monitor no encontrado'), { status: 404 })
      const r = await check(m)
      return { result: r, ...this.list() }
    },
    /** Try a configuration without saving it. */
    async test(body) {
      const m = cleanMonitor({ name: 'prueba', ...body })
      return runCheck(m)
    },
  }
}
