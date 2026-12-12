const express = require('express')
const db = require('../db')
const { requirePerm, requireAdmin } = require('../auth')
const { logActivity, orderTotals } = require('../helpers')
const { adjustBalance } = require('../balance')

const router = express.Router()

const baseSelect = `
  SELECT c.*,
    (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS order_count,
    (SELECT COALESCE(SUM(p.amount),0) FROM payments p WHERE p.customer_id = c.id AND p.status='diverifikasi') AS total_paid
  FROM customers c
`

router.get('/', (req, res) => {
  const { q, active, overdue } = req.query
  const where = []
  const params = []
  if (q) {
    where.push('(c.name LIKE ? OR c.phone LIKE ? OR c.code LIKE ?)')
    params.push(`%${q}%`, `%${q}%`, `%${q}%`)
  }
  if (active === '1' || active === '0') {
    where.push('c.active = ?')
    params.push(Number(active))
  }
  const sql = `${baseSelect} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY c.active DESC, c.name COLLATE NOCASE`
  let rows = db.prepare(sql).all(...params).map(withBalance)
  const minDays = Number(overdue)
  if (Number.isFinite(minDays) && minDays > 0) {
    rows = rows.filter((r) => r.debt > 0 && r.debt_age_days >= minDays)
  }
  res.json(rows)
})

function withBalance(row) {
  const outstanding = db
    .prepare(`
      SELECT COALESCE(SUM(
        ((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount) -
        (SELECT COALESCE(SUM(p.amount),0) FROM payments p WHERE p.order_id = o.id AND p.status='diverifikasi')
      ),0) AS debt
      FROM orders o
      WHERE o.customer_id = ? AND o.status != 'dibatalkan'
        AND ((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount) >
            (SELECT COALESCE(SUM(p.amount),0) FROM payments p WHERE p.order_id = o.id AND p.status='diverifikasi')
    `)
    .get(row.id)
  // Umur piutang dihitung dari order belum lunas yang paling lama, untuk penanda tindak lanjut.
  const oldest = db
    .prepare(`
      SELECT MIN(date(o.created_at)) AS since,
        CAST(julianday('now') - julianday(MIN(o.created_at)) AS INTEGER) AS days
      FROM orders o
      WHERE o.customer_id = ? AND o.status != 'dibatalkan'
        AND ((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount) >
            (SELECT COALESCE(SUM(p.amount),0) FROM payments p WHERE p.order_id = o.id AND p.status='diverifikasi')
    `)
    .get(row.id)
  return {
    ...row,
    debt: Math.max(outstanding.debt || 0, 0),
    debt_since: oldest.since || null,
    debt_age_days: oldest.days || 0,
  }
}

router.get('/:id', (req, res) => {
  const row = db.prepare(`${baseSelect} WHERE c.id = ?`).get(req.params.id)
  if (!row) return res.status(404).json({ error: 'Customer tidak ditemukan.' })
  const orders = db
    .prepare(`
      SELECT o.id, o.order_no, o.design, o.status, o.priority, o.created_at, o.deadline, o.completed_at,
        ((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount) AS total,
        (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.order_id = o.id AND p.status='diverifikasi') AS paid
      FROM orders o WHERE o.customer_id = ? ORDER BY o.created_at DESC
    `)
    .all(row.id)
  const payments = db
    .prepare(`
      SELECT p.id, p.code, p.batch_ref, p.order_id, p.customer_id, p.amount, p.method, p.reference,
        p.status, p.notes, p.credit_used, p.overpay_credit, p.proof_name, p.proof_mime, p.paid_at, p.created_by, p.created_at,
        (p.proof_data IS NOT NULL) AS has_proof, o.order_no
      FROM payments p JOIN orders o ON o.id = p.order_id
      WHERE p.customer_id = ? ORDER BY p.paid_at DESC LIMIT 100
    `)
    .all(row.id)
  const balanceTransactions = db
    .prepare(`
      SELECT b.*, o.order_no FROM balance_transactions b LEFT JOIN orders o ON o.id = b.order_id
      WHERE b.customer_id = ? ORDER BY b.id DESC LIMIT 100
    `)
    .all(row.id)
  res.json({ ...withBalance(row), orders, payments, balanceTransactions })
})

router.post('/', requirePerm('customer.write'), (req, res) => {
  const { name, phone, address, notes, active } = req.body
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Nama customer wajib diisi.' })
  const last = db.prepare('SELECT code FROM customers ORDER BY id DESC LIMIT 1').get()
  const nextNum = last ? Number(last.code.replace(/\D/g, '')) + 1 : 1
  const code = `CUST-${String(nextNum).padStart(4, '0')}`
  const info = db
    .prepare('INSERT INTO customers (code, name, phone, address, notes, active) VALUES (?, ?, ?, ?, ?, ?)')
    .run(code, String(name).trim(), phone || '', address || '', notes || '', active === 0 ? 0 : 1)
  const row = db.prepare(`${baseSelect} WHERE c.id = ?`).get(info.lastInsertRowid)
  logActivity(req.user, 'create', 'customer', row.id, `Menambah customer ${row.name}`, null, row)
  res.status(201).json(withBalance(row))
})

router.put('/:id', requirePerm('customer.write'), (req, res) => {
  const before = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id)
  if (!before) return res.status(404).json({ error: 'Customer tidak ditemukan.' })
  const { name, phone, address, notes, active } = req.body
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Nama customer wajib diisi.' })
  db.prepare('UPDATE customers SET name = ?, phone = ?, address = ?, notes = ?, active = ? WHERE id = ?').run(
    String(name).trim(), phone || '', address || '', notes || '', active === 0 ? 0 : 1, before.id
  )
  const after = db.prepare('SELECT * FROM customers WHERE id = ?').get(before.id)
  logActivity(req.user, 'update', 'customer', after.id, `Mengubah data customer ${after.name}`, before, after)
  res.json(withBalance(db.prepare(`${baseSelect} WHERE c.id = ?`).get(after.id)))
})

// Edit manual saldo customer (hanya admin): set nilai pasti atau tambah/kurang.
router.put('/:id/balance', requirePerm('customer.write'), requireAdmin(), (req, res) => {
  const before = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id)
  if (!before) return res.status(404).json({ error: 'Customer tidak ditemukan.' })

  const { mode, amount, notes } = req.body
  if (mode !== 'set' && mode !== 'adjust') return res.status(400).json({ error: 'Mode harus "set" atau "adjust".' })

  const n = Number(amount)
  if (!Number.isFinite(n)) return res.status(400).json({ error: 'Nominal saldo tidak valid.' })

  const current = before.balance || 0
  let delta
  if (mode === 'set') {
    const target = Math.round(n)
    if (target < 0) return res.status(400).json({ error: 'Saldo akhir tidak boleh negatif.' })
    delta = target - current
  } else {
    delta = Math.round(n)
    if (!delta) return res.status(400).json({ error: 'Perubahan saldo tidak boleh 0.' })
    if (current + delta < 0) return res.status(400).json({ error: 'Saldo akhir tidak boleh negatif.' })
  }

  if (delta) {
    db.transaction(() => {
      adjustBalance(before.id, delta, {
        type: 'adjustment',
        notes: notes || (mode === 'set' ? 'Koreksi saldo manual' : delta > 0 ? 'Penyesuaian saldo manual' : 'Pengurangan saldo manual'),
        actor: req.user,
      })
    })()
  }
  const after = db.prepare('SELECT * FROM customers WHERE id = ?').get(before.id)
  logActivity(req.user, 'update', 'customer', after.id, `Edit saldo customer ${after.name}`, { balance: before.balance }, { balance: after.balance })
  res.json({ id: after.id, balance: after.balance })
})

module.exports = router
