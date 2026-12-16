const http = require('node:http')
const https = require('node:https')
const tls = require('node:tls')
const db = require('./db')

const TOKEN_PATTERN = /^\d{6,}:[A-Za-z0-9_-]{20,}$/
const CHAT_PATTERN = /^-?\d+$|^@[A-Za-z0-9_]{5,}$/

function getTelegramConfig() {
  const rows = db.prepare("SELECT key, value FROM settings WHERE key IN ('telegram_enabled', 'telegram_bot_token', 'telegram_chat_id')").all()
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value || '']))
  return {
    enabled: map.telegram_enabled === '1',
    token: (map.telegram_bot_token || '').trim(),
    chatId: (map.telegram_chat_id || '').trim(),
  }
}

function validateTelegramToken(token) {
  const value = String(token ?? '').trim()
  if (!value) return 'Token bot Telegram wajib diisi.'
  if (!TOKEN_PATTERN.test(value)) return 'Format token bot tidak valid (contoh: 123456789:AAF...).'
  return null
}

function validateTelegramChatId(chatId) {
  const value = String(chatId ?? '').trim()
  if (!value) return 'Chat ID Telegram wajib diisi.'
  if (!CHAT_PATTERN.test(value)) return 'Chat ID tidak valid. Gunakan angka (mis. -1001234567890) atau @namachannel.'
  return null
}

function maskToken(token) {
  if (!token) return ''
  const str = String(token)
  return str.length <= 8 ? '••••' : `${str.slice(0, 4)}••••${str.slice(-3)}`
}

function errorCodes(err) {
  if (!err) return []
  const codes = new Set()
  const visit = (e, depth) => {
    if (!e || depth > 3) return
    if (e.code) codes.add(e.code)
    if (Array.isArray(e.errors)) e.errors.forEach((x) => visit(x, depth + 1))
    if (e.cause) visit(e.cause, depth + 1)
  }
  visit(err, 0)
  return [...codes]
}

function parseTelegramResponse(status, raw) {
  let data = null
  try { data = JSON.parse(raw) } catch {}
  if (status >= 200 && status < 300 && data?.ok) return { ok: true }
  return { ok: false, error: data?.description || `Telegram membalas HTTP ${status}.` }
}

function postDirect(path, payload, family) {
  return new Promise((resolve) => {
    const options = {
      hostname: 'api.telegram.org',
      path,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
      timeout: 10000,
      agent: false,
    }
    if (family) options.family = family
    const req = https.request(options, (res) => {
      let raw = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => { raw += chunk })
      res.on('end', () => resolve(parseTelegramResponse(res.statusCode, raw)))
    })
    req.on('timeout', () => req.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })))
    req.on('error', (err) => resolve({ ok: false, networkError: err }))
    req.end(payload)
  })
}

function proxyUrlFromEnv() {
  const raw = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy
  if (!raw) return null
  try {
    const u = new URL(raw)
    if (!u.hostname) return null
    return u
  } catch {
    return null
  }
}

function postViaProxy(proxy, path, payload) {
  return new Promise((resolve) => {
    const proxyPort = Number(proxy.port) || (proxy.protocol === 'https:' ? 443 : 80)
    const auth = proxy.username
      ? 'Basic ' + Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password || '')}`).toString('base64')
      : null
    const connectHeaders = { Host: 'api.telegram.org:443' }
    if (auth) connectHeaders['Proxy-Authorization'] = auth
    const transport = proxy.protocol === 'https:' ? https : http
    let done = false
    const finish = (value) => { if (!done) { done = true; resolve(value) } }
    const connectReq = transport.request({
      host: proxy.hostname,
      port: proxyPort,
      method: 'CONNECT',
      path: 'api.telegram.org:443',
      headers: connectHeaders,
      timeout: 10000,
    })
    connectReq.on('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy()
        return finish({ ok: false, networkError: Object.assign(new Error('proxy tunnel ditolak'), { code: `PROXY_HTTP_${res.statusCode}` }) })
      }
      const tlsSocket = tls.connect({ socket, servername: 'api.telegram.org' }, () => {
        const req = https.request({
          hostname: 'api.telegram.org',
          path,
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
          createConnection: () => tlsSocket,
          timeout: 10000,
        }, (resp) => {
          let raw = ''
          resp.setEncoding('utf8')
          resp.on('data', (chunk) => { raw += chunk })
          resp.on('end', () => finish(parseTelegramResponse(resp.statusCode, raw)))
        })
        req.on('timeout', () => req.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })))
        req.on('error', (err) => finish({ ok: false, networkError: err }))
        req.end(payload)
      })
      tlsSocket.on('error', (err) => finish({ ok: false, networkError: err }))
    })
    connectReq.on('timeout', () => connectReq.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })))
    connectReq.on('error', (err) => finish({ ok: false, networkError: err }))
    connectReq.end()
  })
}

async function sendTelegramMessage({ token, chatId, text }) {
  const tokenError = validateTelegramToken(token)
  if (tokenError) return { ok: false, error: tokenError }
  const chatError = validateTelegramChatId(chatId)
  if (chatError) return { ok: false, error: chatError }
  const payload = JSON.stringify({ chat_id: String(chatId).trim(), text, disable_web_page_preview: true })
  const path = `/bot${token}/sendMessage`
  const proxy = proxyUrlFromEnv()
  const attempts = [
    { label: 'IPv4', run: () => postDirect(path, payload, 4) },
    { label: 'langsung', run: () => postDirect(path, payload, undefined) },
  ]
  if (proxy) attempts.push({ label: 'proxy', run: () => postViaProxy(proxy, path, payload) })
  const failures = []
  for (const attempt of attempts) {
    const result = await attempt.run()
    if (result.ok || !result.networkError) return result
    const codes = errorCodes(result.networkError)
    failures.push(`${attempt.label}: ${codes.length ? codes.join('/') : (result.networkError.message || 'gagal')}`)
  }
  const reason = failures.some((f) => f.includes('ETIMEDOUT')) ? 'habis waktu' : failures.join('; ')
  return { ok: false, error: `Tidak dapat menghubungi Telegram (${reason}).` }
}

function sendTelegramNotification(title, body) {
  const config = getTelegramConfig()
  if (!config.enabled || !config.token || !config.chatId) return
  const text = body ? `${title}\n${body}` : title
  sendTelegramMessage({ token: config.token, chatId: config.chatId, text }).then((result) => {
    if (!result.ok) console.error('Gagal mengirim notifikasi Telegram:', result.error)
  })
}

module.exports = {
  getTelegramConfig, validateTelegramToken, validateTelegramChatId, maskToken,
  sendTelegramMessage, sendTelegramNotification,
}
