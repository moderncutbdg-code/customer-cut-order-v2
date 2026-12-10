const express = require('express')
const path = require('path')
const fs = require('fs')
const bcrypt = require('bcryptjs')
const db = require('../db')
const { requirePerm, ROLE_LABELS } = require('../auth')
const { logActivity } = require('../helpers')

const router = express.Router()
const ROLES = ['admin', 'supervisor', 'kasir', 'operator', 'viewer', 'staff']

// ---------- Users ----------
router.get('/users', requirePerm('user.read'), (req, res) => {
  const rows = db
    .prepare('SELECT id, username, name, role, active, created_at, last_login_at FROM users ORDER BY active DESC, name')
    .all()
  res.json(rows.map((r) => ({ ...r, role_label: ROLE_LABELS[r.role] || r.role })))
})

router.post('/users', requirePerm('user.write'), (req, res) => {
  const { username, name, password, role, active } = req.body
  if (!username || !name || !password) return res.status(400).json({ error: 'Username, nama, dan password wajib diisi.' })
  if (String(password).length < 6) return res.status(400).json({ error: 'Password minimal 6 karakter.' })
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'Role tidak valid.' })
  const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(String(username).trim().toLowerCase())
  if (exists) return res.status(400).json({ error: 'Username sudah digunakan.' })
  const info = db
    .prepare('INSERT INTO users (username, name, password_hash, role, active) VALUES (?, ?, ?, ?, ?)')
    .run(String(username).trim().toLowerCase(), String(name).trim(), bcrypt.hashSync(String(password), 10), role, active === 0 ? 0 : 1)
  const row = db.prepare('SELECT id, username, name, role, active, created_at, last_login_at FROM users WHERE id = ?').get(info.lastInsertRowid)
  logActivity(req.user, 'create', 'user', row.id, `Menambah pengguna ${row.name} (${row.role})`, null, { username: row.username, role: row.role })
  res.status(201).json({ ...row, role_label: ROLE_LABELS[row.role] || row.role })
})

router.put('/users/:id', requirePerm('user.write'), (req, res) => {
  const before = db.prepare('SELECT id, username, name, role, active FROM users WHERE id = ?').get(req.params.id)
  if (!before) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' })
  const { name, role, active, password } = req.body
  if (role && !ROLES.includes(role)) return res.status(400).json({ error: 'Role tidak valid.' })
  if (before.id === req.user.id && (role && role !== before.role)) {
    return res.status(400).json({ error: 'Tidak dapat mengubah role akun sendiri.' })
  }
  if (before.id === req.user.id && active === 0) {
    return res.status(400).json({ error: 'Tidak dapat menonaktifkan akun sendiri.' })
  }
  if (before.role === 'admin' && role && role !== 'admin' && db.prepare("SELECT COUNT(*) AS c FROM users WHERE role='admin' AND active=1").get().c <= 1) {
    return res.status(400).json({ error: 'Minimal harus ada satu admin aktif.' })
  }
  db.prepare('UPDATE users SET name = ?, role = ?, active = ? WHERE id = ?').run(
    name || before.name, role || before.role, active === 0 ? 0 : 1, before.id
  )
  if (password) {
    if (String(password).length < 6) return res.status(400).json({ error: 'Password minimal 6 karakter.' })
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(password), 10), before.id)
  }
  const after = db.prepare('SELECT id, username, name, role, active, last_login_at FROM users WHERE id = ?').get(before.id)
  logActivity(req.user, 'update', 'user', after.id, `Mengubah pengguna ${after.name}`, before, {
    name: after.name, role: after.role, active: after.active, password_changed: !!password,
  })
  res.json({ ...after, role_label: ROLE_LABELS[after.role] || after.role })
})

// ---------- Audit ----------
router.get('/audit', requirePerm('audit.read'), (req, res) => {
  const { entity, actor, action, from, to, q, page = 1, limit = 50 } = req.query
  const where = []
  const params = []
  if (entity) { where.push('entity = ?'); params.push(entity) }
  if (actor) { where.push('actor_name LIKE ?'); params.push(`%${actor}%`) }
  if (action) { where.push('action = ?'); params.push(action) }
  if (from) { where.push('date(created_at) >= date(?)'); params.push(from) }
  if (to) { where.push('date(created_at) <= date(?)'); params.push(to) }
  if (q) { where.push('(summary LIKE ? OR actor_name LIKE ?)'); params.push(`%${q}%`, `%${q}%`) }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : ''
  const total = db.prepare(`SELECT COUNT(*) AS c FROM activity_logs ${whereSql}`).get(...params).c
  const lim = Math.min(Math.max(Number(limit) || 50, 1), 200)
  const off = (Math.max(Number(page) || 1, 1) - 1) * lim
  const rows = db
    .prepare(`SELECT * FROM activity_logs ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`)
    .all(...params, lim, off)
  const entities = db.prepare('SELECT DISTINCT entity FROM activity_logs ORDER BY entity').all().map((r) => r.entity)
  const actions = db.prepare('SELECT DISTINCT action FROM activity_logs ORDER BY action').all().map((r) => r.action)
  res.json({ data: rows, total, page: Number(page) || 1, limit: lim, entities, actions })
})

// ---------- Settings ----------
router.get('/settings', (req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all()
  res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])))
})

router.put('/settings', requirePerm('settings.write'), (req, res) => {
  const allowed = ['business_name', 'business_address', 'business_phone', 'business_email', 'receipt_footer', 'logo', 'monthly_target']
  const before = Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, r.value]))
  const tx = db.transaction(() => {
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        if (key === 'logo' && String(req.body[key]).length > 900000) throw new Error('Ukuran logo terlalu besar.')
        db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
          key, String(req.body[key] ?? '')
        )
      }
    }
  })
  try {
    tx()
  } catch (err) {
    return res.status(400).json({ error: err.message })
  }
  const after = Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, r.value]))
  logActivity(req.user, 'update', 'settings', null, 'Mengubah pengaturan usaha', { ...before, logo: before.logo ? '[ada]' : '' }, { ...after, logo: after.logo ? '[ada]' : '' })
  res.json(after)
})

// ---------- Backup ----------
const BACKUP_DIR = path.join(__dirname, '..', 'backups')
fs.mkdirSync(BACKUP_DIR, { recursive: true })

function backupList() {
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => /^backup-.*\.db$/.test(f))
    .map((f) => {
      const stat = fs.statSync(path.join(BACKUP_DIR, f))
      return { file: f, size: stat.size, created_at: stat.mtime.toISOString() }
    })
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
}

function createBackup() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const file = `backup-${stamp}.db`
  db.prepare('VACUUM INTO ?').run(path.join(BACKUP_DIR, file))
  return file
}

// Auto backup harian saat server mulai
function ensureDailyBackup() {
  try {
    const list = backupList()
    const today = new Date().toISOString().slice(0, 10)
    if (!list.some((b) => b.created_at.slice(0, 10) === today)) {
      const file = createBackup()
      logActivity(null, 'backup_auto', 'backup', null, `Backup harian otomatis dibuat: ${file}`)
    }
  } catch (err) {
    console.error('Backup otomatis gagal:', err.message)
  }
}

router.get('/backup', requirePerm('user.read'), (req, res) => {
  res.json(backupList())
})

router.post('/backup', requirePerm('backup.write'), (req, res) => {
  const file = createBackup()
  logActivity(req.user, 'backup', 'backup', null, `Membuat backup database: ${file}`)
  res.status(201).json({ file })
})

router.get('/backup/:file/download', requirePerm('user.read'), (req, res) => {
  const file = String(req.params.file)
  if (!/^backup-[\w.-]+\.db$/.test(file)) return res.status(400).json({ error: 'Nama file tidak valid.' })
  const full = path.join(BACKUP_DIR, file)
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'Backup tidak ditemukan.' })
  res.download(full)
})

router.delete('/backup/:file', requirePerm('backup.write'), (req, res) => {
  const file = String(req.params.file)
  if (!/^backup-[\w.-]+\.db$/.test(file)) return res.status(400).json({ error: 'Nama file tidak valid.' })
  const full = path.join(BACKUP_DIR, file)
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'Backup tidak ditemukan.' })
  fs.unlinkSync(full)
  logActivity(req.user, 'backup_delete', 'backup', null, `Menghapus backup ${file}`)
  res.json({ ok: true })
})

module.exports = { router, ensureDailyBackup }
