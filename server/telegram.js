const https = require('node:https')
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

async function sendTelegramMessage({ token, chatId, text }) {
  const tokenError = validateTelegramToken(token)
  if (tokenError) return { ok: false, error: tokenError }
  const chatError = validateTelegramChatId(chatId)
  if (chatError) return { ok: false, error: chatError }
  const payload = JSON.stringify({ chat_id: String(chatId).trim(), text, disable_web_page_preview: true })
  const path = `/bot${token}/sendMessage`
  const attempts = [4, undefined]
  const codes = []
  for (const family of attempts) {
    const result = await postDirect(path, payload, family)
    if (result.ok || !result.networkError) return result
    codes.push(...errorCodes(result.networkError))
  }
  const uniq = [...new Set(codes)]
  const reason = uniq.includes('ETIMEDOUT')
    ? 'permintaan habis waktu'
    : uniq.length ? uniq.join(', ') : 'tidak dapat terhubung'
  return { ok: false, error: `Tidak dapat menghubungi Telegram (${reason}). Periksa akses internet server ke api.telegram.org.` }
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
