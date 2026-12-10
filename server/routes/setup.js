const express = require('express')
const { z } = require('zod')
const db = require('../db')
const { seedClean } = require('../seed')
const { signToken, ROLE_LABELS, permsFor } = require('../auth')
const { logActivity } = require('../helpers')

const router = express.Router()

function installed() {
  return db.prepare('SELECT COUNT(*) AS c FROM users').get().c > 0
}

function counts() {
  const one = (sql) => db.prepare(sql).get().c
  return {
    users: one('SELECT COUNT(*) AS c FROM users'),
    customers: one('SELECT COUNT(*) AS c FROM customers'),
    services: one('SELECT COUNT(*) AS c FROM services'),
    orders: one('SELECT COUNT(*) AS c FROM orders'),
    payments: one('SELECT COUNT(*) AS c FROM payments'),
  }
}

// Dipakai halaman login dan installer untuk memutuskan apakah perlu instalasi awal.
router.get('/status', (req, res) => {
  res.json({ installed: installed(), counts: counts() })
})

const setupSchema = z.object({
  business: z.object({
    name: z.string().trim().min(2, 'Nama usaha minimal 2 karakter.').max(120),
    address: z.string().trim().max(300).optional().default(''),
    phone: z.string().trim().max(40).optional().default(''),
    email: z.string().trim().max(120).optional().default(''),
    receipt_footer: z.string().trim().max(300).optional().default(''),
    monthly_target: z.coerce.number().int().min(1).max(100000).optional().default(40),
  }),
  admin: z.object({
    username: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9._-]{3,32}$/, 'Username 3-32 karakter, hanya huruf kecil, angka, titik, garis bawah, atau strip.'),
    name: z.string().trim().min(2, 'Nama admin minimal 2 karakter.').max(80),
    password: z.string().min(8, 'Password minimal 8 karakter.').max(72),
  }),
  services: z.boolean().optional().default(true),
})

router.post('/', (req, res) => {
  if (installed()) {
    return res.status(409).json({ error: 'Aplikasi sudah terpasang. Instalasi hanya bisa dijalankan pada database kosong.' })
  }
  const parsed = setupSchema.safeParse(req.body || {})
  if (!parsed.success) {
    const first = parsed.error.issues[0]
    return res.status(400).json({ error: first?.message || 'Data instalasi tidak valid.', issues: parsed.error.issues })
  }
  const { business, admin, services } = parsed.data

  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(admin.username)) {
    return res.status(400).json({ error: 'Username sudah dipakai.' })
  }

  let result
  try {
    result = seedClean(db, {
      admin: { username: admin.username, name: admin.name, password: admin.password },
      business: {
        business_name: business.name,
        business_address: business.address,
        business_phone: business.phone,
        business_email: business.email,
        receipt_footer: business.receipt_footer,
        monthly_target: String(business.monthly_target),
      },
      services,
    })
  } catch (err) {
    if (err.status === 409) return res.status(409).json({ error: err.message })
    return res.status(500).json({ error: `Instalasi gagal: ${err.message}` })
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.userId)
  logActivity(user, 'setup', 'settings', null, `Instalasi awal selesai oleh ${user.name}`)

  res.status(201).json({
    ok: true,
    service_count: result.serviceCount,
    token: signToken(user),
    user: {
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      role_label: ROLE_LABELS[user.role] || user.role,
      permissions: permsFor(user.role),
    },
  })
})

module.exports = router
