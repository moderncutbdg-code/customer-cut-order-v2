const jwt = require('jsonwebtoken')

const SECRET = process.env.JWT_SECRET || 'lasercut-dev-secret-ganti-di-produksi'
const TOKEN_TTL = '12h'

// Role -> daftar izin aksi. '*' berarti semua izin.
const PERMISSIONS = {
  admin: ['*'],
  supervisor: [
    'customer.write', 'service.write', 'order.write', 'order.delete', 'order.status',
    'payment.write', 'payment.delete', 'expense.write', 'expense.delete', 'production.write',
    'report.read', 'audit.read', 'settings.write', 'backup.write', 'user.read', 'user.write',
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

function can(role, perm) {
  const list = permsFor(role)
  return list.includes('*') || list.includes(perm)
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, name: user.name, role: user.role },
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
    const user = db.prepare('SELECT id, username, name, role, active FROM users WHERE id = ?').get(payload.id)
    if (!user || !user.active) return res.status(401).json({ error: 'Akun tidak aktif atau tidak ditemukan.' })
    req.user = user
    req.perms = permsFor(user.role)
    next()
  } catch {
    return res.status(401).json({ error: 'Sesi berakhir, silakan login ulang.' })
  }
}

function requirePerm(perm) {
  return (req, res, next) => {
    if (!can(req.user.role, perm)) {
      return res.status(403).json({ error: 'Role Anda tidak memiliki izin untuk aksi ini.' })
    }
    next()
  }
}

module.exports = { SECRET, PERMISSIONS, ROLE_LABELS, permsFor, can, signToken, authRequired, requirePerm }
