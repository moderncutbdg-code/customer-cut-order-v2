const jwt = require('jsonwebtoken')

const DEV_SECRET = 'lasercut-dev-secret-ganti-di-produksi'
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  throw new Error('JWT_SECRET wajib diatur saat NODE_ENV=production')
}
const SECRET = process.env.JWT_SECRET || DEV_SECRET
const TOKEN_TTL = '12h'

// Role -> daftar izin aksi. '*' berarti semua izin.
const PERMISSIONS = {
  admin: ['*'],
  supervisor: [
    'customer.write', 'service.write', 'order.write', 'order.delete', 'order.status',
    'payment.write', 'payment.delete', 'expense.write', 'expense.delete', 'production.write',
    'report.read', 'audit.read', 'settings.write', 'backup.write', 'user.read', 'user.write',
    'security.manage',
  ],
  kasir: [
    'customer.write', 'order.write', 'order.status', 'payment.write', 'expense.write',
    'production.write', 'report.read', 'user.read',
  ],
  staff: [
    'customer.write', 'order.write', 'order.status', 'payment.write', 'expense.write',
    'production.write', 'report.read', 'user.read',
  ],
  operator: ['order.status', 'production.write', 'report.read'],
  viewer: ['report.read'],
}

// Seluruh izin yang bisa diatur per pengguna.
const ALL_PERMS = [
  'customer.write', 'service.write', 'order.write', 'order.delete', 'order.status',
  'payment.write', 'payment.delete', 'expense.write', 'expense.delete', 'production.write',
  'report.read', 'audit.read', 'settings.write', 'backup.write', 'backup.restore',
  'user.read', 'user.write', 'security.manage',
]

const PERM_LABELS = {
  'customer.write': 'Ubah data customer',
  'service.write': 'Ubah layanan',
  'order.write': 'Buat dan ubah order',
  'order.delete': 'Hapus order',
  'order.status': 'Ubah status order',
  'payment.write': 'Catat pembayaran',
  'payment.delete': 'Batalkan pembayaran',
  'expense.write': 'Catat pengeluaran',
  'expense.delete': 'Hapus pengeluaran',
  'production.write': 'Atur produksi dan penugasan',
  'report.read': 'Lihat laporan dan dashboard',
  'audit.read': 'Lihat audit aktivitas',
  'settings.write': 'Ubah pengaturan usaha',
  'backup.write': 'Buat dan unduh backup',
  'backup.restore': 'Pulihkan database dari backup',
  'user.read': 'Lihat daftar pengguna',
  'user.write': 'Kelola pengguna dan izin',
  'security.manage': 'Kelola sesi dan log login',
}

const ROLE_LABELS = {
  admin: 'Administrator',
  supervisor: 'Supervisor',
  kasir: 'Kasir',
  staff: 'Staff (lama)',
  operator: 'Operator',
  viewer: 'Viewer (hanya baca)',
}

function permsFor(role) {
  return PERMISSIONS[role] || []
}

// Izin pengguna: kalau ada override tersimpan, itu yang dipakai; kalau tidak, ikut role.
function permsForUser(user) {
  const base = permsFor(user?.role)
  if (base.includes('*')) return base
  if (!user || !user.permissions) return base
  try {
    const list = JSON.parse(user.permissions)
    if (!Array.isArray(list)) return base
    return Array.from(new Set(list.filter((p) => ALL_PERMS.includes(p))))
  } catch {
    return base
  }
}

function can(role, perm) {
  const list = permsFor(role)
  return list.includes('*') || list.includes(perm)
}

function signToken(user) {
  return jwt.sign(
    {
      id: user.id, username: user.username, name: user.name, role: user.role,
      tv: Number(user.token_version) || 0,
    },
    SECRET,
    { expiresIn: TOKEN_TTL }
  )
}

function authRequired(req, res, next) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) return res.status(401).json({ error: 'Silakan login terlebih dahulu.' })
  try {
    const payload = jwt.verify(token, SECRET)
    const db = require('./db')
    const user = db
      .prepare('SELECT id, username, name, role, active, permissions, token_version FROM users WHERE id = ?')
      .get(payload.id)
    if (!user || !user.active) return res.status(401).json({ error: 'Akun tidak aktif atau tidak ditemukan.' })
    if ((Number(user.token_version) || 0) !== (Number(payload.tv) || 0)) {
      return res.status(401).json({ error: 'Sesi telah diakhiri. Silakan login ulang.' })
    }
    req.user = user
    req.perms = permsForUser(user)
    next()
  } catch {
    return res.status(401).json({ error: 'Sesi berakhir, silakan login ulang.' })
  }
}

function requirePerm(perm) {
  return (req, res, next) => {
    const list = req.perms || permsFor(req.user.role)
    if (!list.includes('*') && !list.includes(perm)) {
      return res.status(403).json({ error: 'Role Anda tidak memiliki izin untuk aksi ini.' })
    }
    next()
  }
}

// Hanya admin (di luar izin per-permission): edit, hapus, dan ubah status pembayaran.
function requireAdmin() {
  return (req, res, next) => {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Hanya admin yang dapat mengubah atau menghapus pembayaran.' })
    }
    next()
  }
}

module.exports = {
  SECRET, PERMISSIONS, ALL_PERMS, PERM_LABELS, ROLE_LABELS,
  permsFor, permsForUser, can, signToken, authRequired, requirePerm, requireAdmin,
}
