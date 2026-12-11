const express = require('express')
const bcrypt = require('bcryptjs')
const db = require('../db')
const { signToken, authRequired, permsForUser, ROLE_LABELS } = require('../auth')
const { logActivity } = require('../helpers')

const router = express.Router()

const attempts = new Map()

function clientInfo(req) {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || '-'
  const ua = String(req.headers['user-agent'] || '')
  const device = /android/i.test(ua) ? 'Android'
    : /iphone|ipad|ipod/i.test(ua) ? 'iPhone/iPad'
      : /windows/i.test(ua) ? 'Windows'
        : /macintosh|mac os/i.test(ua) ? 'Mac'
          : /linux/i.test(ua) ? 'Linux'
            : 'Perangkat lain'
  const browser = /edg\//i.test(ua) ? 'Edge'
    : /chrome|crios/i.test(ua) ? 'Chrome'
      : /firefox|fxios/i.test(ua) ? 'Firefox'
        : /safari/i.test(ua) ? 'Safari'
          : 'Browser lain'
  return { ip, device, browser, label: `${device} · ${browser} · ${ip}` }
}

function tooMany(username) {
  const now = Date.now()
  const rec = attempts.get(username) || { count: 0, reset: now + 5 * 60 * 1000 }
  if (now > rec.reset) {
    rec.count = 0
    rec.reset = now + 5 * 60 * 1000
  }
  return rec.count >= 8
}

function recordFail(username) {
  const rec = attempts.get(username) || { count: 0, reset: Date.now() + 5 * 60 * 1000 }
  rec.count += 1
  attempts.set(username, rec)
}

router.post('/login', (req, res) => {
  const username = String(req.body.username || '').trim().toLowerCase()
  const password = String(req.body.password || '')
  if (!username || !password) return res.status(400).json({ error: 'Username dan password wajib diisi.' })
  if (tooMany(username)) {
    return res.status(429).json({ error: 'Terlalu banyak percobaan login. Coba lagi dalam 5 menit.' })
  }
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username)
  if (!user || !user.active || !bcrypt.compareSync(password, user.password_hash)) {
    recordFail(username)
    logActivity(null, 'login_failed', 'user', user ? user.id : null, `Login gagal untuk "${username}" · ${clientInfo(req).label}`)
    return res.status(401).json({ error: 'Username atau password salah.' })
  }
  attempts.delete(username)
  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(user.id)
  logActivity(user, 'login', 'user', user.id, `${user.name} login · ${clientInfo(req).label}`)
  res.json({
    token: signToken(user),
    user: {
      id: user.id, username: user.username, name: user.name, role: user.role,
      role_label: ROLE_LABELS[user.role] || user.role, permissions: permsForUser(user),
    },
  })
})

router.get('/me', authRequired, (req, res) => {
  const user = db.prepare('SELECT id, username, name, role, last_login_at, permissions FROM users WHERE id = ?').get(req.user.id)
  res.json({
    ...user,
    role_label: ROLE_LABELS[user.role] || user.role,
    permissions: permsForUser(user),
  })
})

router.post('/password', authRequired, (req, res) => {
  const { current, next } = req.body
  if (!next || String(next).length < 6) {
    return res.status(400).json({ error: 'Password baru minimal 6 karakter.' })
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)
  if (!bcrypt.compareSync(String(current || ''), user.password_hash)) {
    return res.status(400).json({ error: 'Password lama tidak sesuai.' })
  }
  db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?')
    .run(bcrypt.hashSync(String(next), 10), user.id)
  logActivity(user, 'password_change', 'user', user.id, 'Mengganti password sendiri')
  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id)
  res.json({ ok: true, token: signToken(fresh) })
})

router.post('/logout', authRequired, (req, res) => {
  logActivity(req.user, 'logout', 'user', req.user.id, `${req.user.name} logout · ${clientInfo(req).label}`)
  res.json({ ok: true })
})

// Akhiri semua sesi di semua perangkat: token lama langsung tidak berlaku.
router.post('/logout-all', authRequired, (req, res) => {
  db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(req.user.id)
  logActivity(req.user, 'logout_all', 'user', req.user.id, `${req.user.name} mengakhiri semua sesi di semua perangkat`)
  res.json({ ok: true })
})

module.exports = router
