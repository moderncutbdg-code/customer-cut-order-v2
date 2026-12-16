const webpush = require('web-push')
const db = require('./db')

const MAX_DEVICES_PER_USER = 10

// Hanya endpoint dari layanan push resmi browser yang boleh dikirimi permintaan
// dari server, supaya endpoint sembarang tidak bisa dipakai untuk SSRF.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
]

function getSetting(key) {
  return db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value
}

function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
}

let cached = null

function ensureVapid() {
  const envPub = process.env.VAPID_PUBLIC_KEY
  const envPriv = process.env.VAPID_PRIVATE_KEY
  if (cached && cached.source === 'env' && envPub === cached.pub && envPriv === cached.priv) return { publicKey: cached.pub }
  if (cached && cached.source === 'db') return { publicKey: cached.pub }

  let pub = envPub
  let priv = envPriv
  let source = 'env'
  if (!pub || !priv) {
    pub = getSetting('vapid_public_key')
    priv = getSetting('vapid_private_key')
    source = 'db'
    if (!pub || !priv) {
      const keys = webpush.generateVAPIDKeys()
      pub = keys.publicKey
      priv = keys.privateKey
      setSetting('vapid_public_key', pub)
      setSetting('vapid_private_key', priv)
    }
  }
  const subject = process.env.VAPID_SUBJECT || `mailto:${getSetting('business_email') || 'admin@lasercut.local'}`
  webpush.setVapidDetails(subject, pub, priv)
  cached = { source, pub, priv }
  return { publicKey: pub }
}

function isEnabled() {
  return getSetting('push_enabled') !== '0'
}

function validateSubscription(sub) {
  if (!sub || typeof sub !== 'object') return 'Data langganan tidak valid.'
  const endpoint = typeof sub.endpoint === 'string' ? sub.endpoint.trim() : ''
  if (!endpoint || endpoint.length > 2048) return 'Endpoint langganan tidak valid.'
  let url
  try {
    url = new URL(endpoint)
  } catch {
    return 'Endpoint langganan tidak valid.'
  }
  if (url.protocol !== 'https:') return 'Endpoint langganan harus memakai HTTPS.'
  if (!PUSH_HOSTS.some((re) => re.test(url.hostname))) return 'Layanan push tidak dikenal.'
  const p256dh = typeof sub.keys?.p256dh === 'string' ? sub.keys.p256dh : ''
  const auth = typeof sub.keys?.auth === 'string' ? sub.keys.auth : ''
  if (!/^[A-Za-z0-9_-]{40,200}$/.test(p256dh)) return 'Kunci publik langganan tidak valid.'
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(auth)) return 'Kunci autentikasi langganan tidak valid.'
  return null
}

function cleanSubscription(sub) {
  return {
    endpoint: sub.endpoint.trim(),
    p256dh: sub.keys.p256dh,
    auth: sub.keys.auth,
  }
}

function saveSubscription(userId, sub, userAgent) {
  const clean = cleanSubscription(sub)
  const existing = db.prepare('SELECT id, user_id FROM push_subscriptions WHERE endpoint = ?').get(clean.endpoint)
  if (!existing) {
    const count = db.prepare('SELECT COUNT(*) AS c FROM push_subscriptions WHERE user_id = ?').get(userId).c
    if (count >= MAX_DEVICES_PER_USER) {
      db.prepare(`DELETE FROM push_subscriptions WHERE id IN (
        SELECT id FROM push_subscriptions WHERE user_id = ? ORDER BY COALESCE(last_used_at, created_at) ASC LIMIT ?
      )`).run(userId, count - MAX_DEVICES_PER_USER + 1)
    }
  }
  db.prepare(`
    INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET
      user_id = excluded.user_id,
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      user_agent = excluded.user_agent
  `).run(userId, clean.endpoint, clean.p256dh, clean.auth, String(userAgent || '').slice(0, 300))
}

function removeSubscription(userId, endpoint) {
  db.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?').run(userId, String(endpoint))
}

function countForUser(userId) {
  return db.prepare('SELECT COUNT(*) AS c FROM push_subscriptions WHERE user_id = ?').get(userId).c
}

function subscriptionsForUser(userId) {
  return db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(userId)
}

async function sendToSubscriptions(rows, payload) {
  if (!rows.length) return { sent: 0, failed: 0, errors: [] }
  ensureVapid()
  const data = JSON.stringify(payload)
  const errors = []
  let sent = 0
  await Promise.all(rows.map(async (row) => {
    try {
      await webpush.sendNotification(
        { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
        data,
        { TTL: 3600, urgency: 'high', timeout: 10000 }
      )
      sent += 1
      db.prepare("UPDATE push_subscriptions SET last_used_at = datetime('now') WHERE id = ?").run(row.id)
    } catch (err) {
      const status = err?.statusCode
      // Balasan 4xx (selain autentikasi dan batas laju) berarti langganan tidak lagi sah.
      const gone = Number.isInteger(status) && status >= 400 && status < 500 && ![401, 403, 429].includes(status)
      if (gone) {
        db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(row.id)
      } else {
        errors.push(status ? `HTTP ${status}` : (err?.message || 'gagal'))
        console.error('Gagal mengirim notifikasi push:', status || err?.message)
      }
    }
  }))
  return { sent, failed: errors.length, errors }
}

function urlFor(entity, entityId) {
  if (entity === 'order' && entityId) return `/orders/${entityId}`
  if (entity === 'customer' && entityId) return `/customers/${entityId}`
  if (entity === 'payment') return '/payments'
  if (entity === 'production') return '/production'
  return '/'
}

// Dipanggil dari helpers.notify(): tidak pernah melempar error ke pemanggil.
async function sendPushNotification(title, body, entity, entityId) {
  try {
    if (!isEnabled()) return
    const rows = db.prepare('SELECT * FROM push_subscriptions').all()
    if (!rows.length) return
    await sendToSubscriptions(rows, {
      title: String(title || 'LaserCut Manager'),
      body: String(body || ''),
      url: urlFor(entity, entityId),
      tag: `lasercut-${entity || 'notif'}-${entityId ?? Date.now()}`,
    })
  } catch (err) {
    console.error('Gagal mengirim notifikasi push:', err.message)
  }
}

async function sendTestToUser(userId, businessName) {
  const rows = subscriptionsForUser(userId)
  return sendToSubscriptions(rows, {
    title: 'Tes notifikasi push',
    body: `Notifikasi push dari ${businessName || 'LaserCut Manager'} berhasil terhubung.`,
    url: '/',
    tag: `lasercut-test-${Date.now()}`,
  })
}

module.exports = {
  ensureVapid,
  isEnabled,
  validateSubscription,
  saveSubscription,
  removeSubscription,
  countForUser,
  subscriptionsForUser,
  sendPushNotification,
  sendTestToUser,
}
