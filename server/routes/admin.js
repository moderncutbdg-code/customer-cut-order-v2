const express = require('express')
const path = require('path')
const fs = require('fs')
const os = require('os')
const crypto = require('crypto')
const multer = require('multer')
const bcrypt = require('bcryptjs')
const Database = require('better-sqlite3')
const db = require('../db')
const { requirePerm, ROLE_LABELS, ALL_PERMS, PERM_LABELS } = require('../auth')
const { logActivity } = require('../helpers')
const telegram = require('../telegram')
const push = require('../push')

const router = express.Router()
const ROLES = ['admin', 'supervisor', 'kasir', 'operator', 'viewer', 'staff']

// Izin tersimpan sebagai JSON; null berarti mengikuti role.
function cleanPerms(input) {
  if (input === null || input === undefined) return null
  if (!Array.isArray(input)) return undefined
  return JSON.stringify(Array.from(new Set(input.filter((p) => ALL_PERMS.includes(p)))))
}

function parsePerms(row) {
  if (!row) return row
  let permissions = null
  if (row.permissions) {
    try {
      const list = JSON.parse(row.permissions)
      if (Array.isArray(list)) permissions = list
    } catch { permissions = null }
  }
  return { ...row, permissions }
}

// ---------- Users ----------
router.get('/permissions', requirePerm('user.read'), (req, res) => {
  res.json(ALL_PERMS.map((key) => ({ key, label: PERM_LABELS[key] || key })))
})

router.get('/users', requirePerm('user.read'), (req, res) => {
  const rows = db
    .prepare('SELECT id, username, name, role, active, permissions, created_at, last_login_at FROM users ORDER BY active DESC, name')
    .all()
  res.json(rows.map((r) => ({ ...parsePerms(r), role_label: ROLE_LABELS[r.role] || r.role })))
})

router.post('/users', requirePerm('user.write'), (req, res) => {
  const { username, name, password, role, active } = req.body
  if (!username || !name || !password) return res.status(400).json({ error: 'Username, nama, dan password wajib diisi.' })
  if (String(password).length < 6) return res.status(400).json({ error: 'Password minimal 6 karakter.' })
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'Role tidak valid.' })
  const permissions = cleanPerms(req.body.permissions)
  if (permissions === undefined) return res.status(400).json({ error: 'Daftar izin tidak valid.' })
  const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(String(username).trim().toLowerCase())
  if (exists) return res.status(400).json({ error: 'Username sudah digunakan.' })
  const info = db
    .prepare('INSERT INTO users (username, name, password_hash, role, active, permissions) VALUES (?, ?, ?, ?, ?, ?)')
    .run(String(username).trim().toLowerCase(), String(name).trim(), bcrypt.hashSync(String(password), 10), role, active === 0 ? 0 : 1, permissions)
  const row = parsePerms(db.prepare('SELECT id, username, name, role, active, permissions, created_at, last_login_at FROM users WHERE id = ?').get(info.lastInsertRowid))
  logActivity(req.user, 'create', 'user', row.id, `Menambah pengguna ${row.name} (${row.role})`, null, { username: row.username, role: row.role })
  res.status(201).json({ ...row, role_label: ROLE_LABELS[row.role] || row.role })
})

router.put('/users/:id', requirePerm('user.write'), (req, res) => {
  const before = db.prepare('SELECT id, username, name, role, active, permissions FROM users WHERE id = ?').get(req.params.id)
  if (!before) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' })
  const { name, role, active, password } = req.body
  const permissions = cleanPerms(req.body.permissions)
  if (permissions === undefined) return res.status(400).json({ error: 'Daftar izin tidak valid.' })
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
  db.prepare('UPDATE users SET name = ?, role = ?, active = ?, permissions = ? WHERE id = ?').run(
    name || before.name, role || before.role, active === 0 ? 0 : 1,
    permissions === null && req.body.permissions === undefined ? before.permissions : permissions,
    before.id
  )
  if (password) {
    if (String(password).length < 6) return res.status(400).json({ error: 'Password minimal 6 karakter.' })
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(password), 10), before.id)
  }
  const after = parsePerms(db.prepare('SELECT id, username, name, role, active, permissions, last_login_at FROM users WHERE id = ?').get(before.id))
  logActivity(req.user, 'update', 'user', after.id, `Mengubah pengguna ${after.name}`, before, {
    name: after.name, role: after.role, active: after.active, password_changed: !!password, permissions: after.permissions,
  })
  res.json({ ...after, role_label: ROLE_LABELS[after.role] || after.role })
})

// Akhiri semua sesi milik pengguna tertentu (mis. perangkat hilang).
router.post('/users/:id/logout-all', requirePerm('user.write'), (req, res) => {
  const user = db.prepare('SELECT id, name FROM users WHERE id = ?').get(req.params.id)
  if (!user) return res.status(404).json({ error: 'Pengguna tidak ditemukan.' })
  db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(user.id)
  logActivity(req.user, 'logout_all', 'user', user.id, `Mengakhiri semua sesi ${user.name}`)
  res.json({ ok: true })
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
  res.json({ data: rows, total, page: Number(page) || 1, limit: lim, entities, actions, read_only: true })
})

// Tidak ada endpoint ubah/hapus untuk audit; metode lain ditolak eksplisit.
router.all('/audit', (req, res) => res.status(405).json({ error: 'Audit aktivitas bersifat hanya-baca.' }))

// ---------- Settings ----------
const SETTINGS_KEYS = [
  'business_name', 'business_address', 'business_phone', 'business_email', 'receipt_footer',
  'logo', 'monthly_target', 'wa_template_reminder', 'wa_template_ready', 'wa_template_general', 'about_content',
  'telegram_enabled', 'telegram_bot_token', 'telegram_chat_id', 'push_enabled',
]

router.get('/settings', (req, res) => {
  const rows = db.prepare('SELECT key, value FROM settings').all()
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]))
  const perms = req.perms || require('../auth').permsFor(req.user.role)
  delete map.vapid_public_key
  delete map.vapid_private_key
  map.push_enabled = map.push_enabled === '0' ? '0' : '1'
  map.push_devices = db.prepare('SELECT COUNT(*) AS c FROM push_subscriptions').get().c
  if (!(perms.includes('*') || perms.includes('settings.write'))) {
    map.telegram_bot_token = ''
    map.telegram_token_set = Boolean(rows.find((r) => r.key === 'telegram_bot_token')?.value)
  }
  res.json(map)
})

// Versi publik untuk halaman login: hanya nama dan logo usaha.
const publicRouter = express.Router()
publicRouter.get('/settings', (req, res) => {
  const rows = db.prepare("SELECT key, value FROM settings WHERE key IN ('business_name', 'logo')").all()
  res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])))
})
router.put('/settings', requirePerm('settings.write'), (req, res) => {
  const allowed = SETTINGS_KEYS
  const before = Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, r.value]))
  const tx = db.transaction(() => {
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        if (key === 'logo' && String(req.body[key]).length > 900000) throw new Error('Ukuran logo terlalu besar.')
        let value = String(req.body[key] ?? '')
        if (key === 'telegram_bot_token') {
          value = value.trim()
          if (value) {
            const err = telegram.validateTelegramToken(value)
            if (err) throw new Error(err)
          }
        }
        if (key === 'telegram_chat_id') {
          value = value.trim()
          if (value) {
            const err = telegram.validateTelegramChatId(value)
            if (err) throw new Error(err)
          }
        }
        if (key === 'telegram_enabled' || key === 'push_enabled') value = value === 'true' || value === '1' ? '1' : '0'
        db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
      }
    }
  })
  try {
    tx()
  } catch (err) {
    return res.status(400).json({ error: err.message })
  }
  const after = Object.fromEntries(db.prepare('SELECT key, value FROM settings').all().map((r) => [r.key, r.value]))
  const redact = (obj) => ({
    ...obj,
    logo: obj.logo ? '[ada]' : '',
    telegram_bot_token: obj.telegram_bot_token ? telegram.maskToken(obj.telegram_bot_token) : '',
    vapid_private_key: obj.vapid_private_key ? '[rahasia]' : '',
    vapid_public_key: obj.vapid_public_key ? '[ada]' : '',
  })
  logActivity(req.user, 'update', 'settings', null, 'Mengubah pengaturan usaha', redact(before), redact(after))
  delete after.vapid_private_key
  delete after.vapid_public_key
  after.push_enabled = after.push_enabled === '0' ? '0' : '1'
  res.json(after)
})

router.post('/settings/telegram/test', requirePerm('settings.write'), async (req, res) => {
  const saved = telegram.getTelegramConfig()
  const token = req.body?.token !== undefined ? String(req.body.token).trim() : saved.token
  const chatId = req.body?.chat_id !== undefined ? String(req.body.chat_id).trim() : saved.chatId
  const tokenError = telegram.validateTelegramToken(token)
  if (tokenError) return res.status(400).json({ error: tokenError })
  const chatError = telegram.validateTelegramChatId(chatId)
  if (chatError) return res.status(400).json({ error: chatError })
  const business = db.prepare("SELECT value FROM settings WHERE key = 'business_name'").get()?.value || 'LaserCut Manager'
  const result = await telegram.sendTelegramMessage({
    token, chatId,
    text: `Tes notifikasi Telegram dari ${business}. Konfigurasi berhasil terhubung.`,
  })
  if (!result.ok) {
    console.error('Tes Telegram gagal untuk chat', chatId, ':', result.error)
    return res.status(502).json({ error: result.error })
  }
  logActivity(req.user, 'update', 'settings', null, 'Mengirim tes notifikasi Telegram', null, { chat_id: chatId })
  res.json({ ok: true })
})

// ---------- Backup ----------
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups')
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
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  let file = `backup-${stamp}.db`
  let n = 1
  while (fs.existsSync(path.join(BACKUP_DIR, file))) {
    file = `backup-${stamp}-${n}.db`
    n += 1
  }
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

const RESTORE_TABLES = [
  'users', 'customers', 'services', 'orders', 'order_items', 'payments', 'expenses',
  'attachments', 'balance_transactions', 'notifications', 'settings', 'activity_logs',
]

const AUDIT_TRIGGERS = `
CREATE TRIGGER IF NOT EXISTS activity_logs_no_update
BEFORE UPDATE ON activity_logs
BEGIN
  SELECT RAISE(ABORT, 'Catatan audit tidak boleh diubah.');
END;

CREATE TRIGGER IF NOT EXISTS activity_logs_no_delete
BEFORE DELETE ON activity_logs
BEGIN
  SELECT RAISE(ABORT, 'Catatan audit tidak boleh dihapus.');
END;
`

// Pulihkan isi database dari file SQLite. Admin saja, harus mengetik PULIHKAN,
// dan kondisi sekarang selalu diamankan dulu sebagai backup darurat.
// keepAccountData: tabel users & settings tidak disentuh, jadi password dan pengaturan tetap.
function restoreDatabase(full, label, { keepAccountData = false, actor = null } = {}) {
  let src
  try {
    src = new Database(full, { readonly: true, fileMustExist: true })
    const integrity = src.pragma('integrity_check', { simple: true })
    if (integrity !== 'ok') throw new Error(`pemeriksaan integritas: ${integrity}`)
    const tables = new Set(src.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name))
    if (!tables.has('users') || !tables.has('orders')) throw new Error('file ini bukan backup aplikasi')
    const admins = src.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND active = 1").get().c
    if (!admins) throw new Error('backup tidak memiliki admin aktif')
  } catch (err) {
    if (src) src.close()
    throw Object.assign(new Error(`Backup tidak valid: ${err.message}.`), { status: 400 })
  }

  const safety = createBackup()
  const skip = keepAccountData ? new Set(['users', 'settings']) : new Set()
  let attached = false
  try {
    db.exec('DROP TRIGGER IF EXISTS activity_logs_no_update')
    db.exec('DROP TRIGGER IF EXISTS activity_logs_no_delete')
    db.pragma('foreign_keys = OFF')
    db.prepare('ATTACH DATABASE ? AS restore_src').run(full)
    attached = true

    const copy = db.transaction(() => {
      for (const table of RESTORE_TABLES) {
        if (skip.has(table)) continue
        const srcCols = src.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name)
        if (!srcCols.length) continue
        const dstCols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name)
        const shared = dstCols.filter((c) => srcCols.includes(c))
        if (!shared.length) continue
        db.exec(`DELETE FROM main.${table}`)
        db.prepare(`INSERT INTO main.${table} (${shared.join(', ')}) SELECT ${shared.join(', ')} FROM restore_src.${table}`).run()
      }
      // Saat users dipertahankan, baris yang merujuk user dari file asal diabaikan relasinya.
      const broken = db.prepare('PRAGMA foreign_key_check').all()
        .filter((b) => !(keepAccountData && b.parent === 'users'))
      if (broken.length) throw new Error(`data backup melanggar relasi antar tabel (${broken.length} baris)`)
    })
    copy()
  } catch (err) {
    throw Object.assign(new Error(`Pemulihan gagal: ${err.message}. Data lama tidak diubah; backup darurat: ${safety}.`), { status: 400 })
  } finally {
    if (attached) {
      try { db.exec('DETACH DATABASE restore_src') } catch { /* sudah terlepas */ }
    }
    db.pragma('foreign_keys = ON')
    db.exec(AUDIT_TRIGGERS)
    src.close()
  }

  if (!keepAccountData) {
    // Semua sesi lama diakhiri supaya setiap orang masuk dengan data yang baru dipulihkan.
    db.prepare('UPDATE users SET token_version = token_version + 1').run()
  }
  logActivity(actor, 'restore', 'backup', null, `Memulihkan database dari ${label} (backup darurat ${safety})${keepAccountData ? ' — pengguna dan pengaturan dipertahankan' : ''}`)
  return { safety }
}

router.post('/backup/:file/restore', requirePerm('backup.restore'), (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Hanya admin yang dapat memulihkan database.' })
  }
  if (String(req.body.confirm || '').trim().toUpperCase() !== 'PULIHKAN') {
    return res.status(400).json({ error: 'Ketik PULIHKAN untuk mengonfirmasi pemulihan.' })
  }
  const file = String(req.params.file)
  if (!/^backup-[\w.-]+\.db$/.test(file)) return res.status(400).json({ error: 'Nama file tidak valid.' })
  const full = path.join(BACKUP_DIR, file)
  if (!fs.existsSync(full)) return res.status(404).json({ error: 'Backup tidak ditemukan.' })

  try {
    const { safety } = restoreDatabase(full, file, { actor: req.user })
    res.json({ ok: true, restored: file, safety, reauth: true })
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message })
  }
})

const restoreUpload = multer({
  storage: multer.diskStorage({
    destination: os.tmpdir(),
    filename: (req, file, cb) => cb(null, `lasercut-restore-${crypto.randomBytes(8).toString('hex')}.db`),
  }),
  limits: { fileSize: 512 * 1024 * 1024, files: 1 },
})

// Pulihkan dari file .db yang diunggah dari komputer. Password & pengaturan user tetap.
router.post('/backup/restore-upload', requirePerm('backup.restore'), (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Hanya admin yang dapat memulihkan database.' })
  }
  restoreUpload.single('file')(req, res, (uploadErr) => {
    if (uploadErr) {
      const msg = uploadErr.code === 'LIMIT_FILE_SIZE' ? 'Ukuran file melebihi batas 512 MB.' : `Unggah gagal: ${uploadErr.message}`
      return res.status(400).json({ error: msg })
    }
    if (!req.file) return res.status(400).json({ error: 'Pilih file database (.db) terlebih dahulu.' })
    const tmp = req.file.path
    const cleanup = () => { try { fs.unlinkSync(tmp) } catch { /* sudah terhapus */ } }
    try {
      if (String(req.body.confirm || '').trim().toUpperCase() !== 'PULIHKAN') {
        return res.status(400).json({ error: 'Ketik PULIHKAN untuk mengonfirmasi pemulihan.' })
      }
      const label = path.basename(String(req.file.originalname || 'file.db')).slice(0, 120)
      const { safety } = restoreDatabase(tmp, label, { keepAccountData: true, actor: req.user })
      res.json({ ok: true, restored: label, safety, reauth: false })
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message })
    } finally {
      cleanup()
    }
  })
})

module.exports = { router, publicRouter, ensureDailyBackup }
