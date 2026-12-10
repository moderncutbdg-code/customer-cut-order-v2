const express = require('express')
const db = require('../db')
const { requirePerm } = require('../auth')
const { logActivity } = require('../helpers')

const router = express.Router()
const CATEGORIES = ['Bahan Baku', 'Listrik & Gas', 'Gaji Operator', 'Perawatan Mesin', 'Transportasi', 'Sewa Tempat', 'Operasional']
const METHODS = ['tunai', 'transfer', 'qris']

router.get('/', (req, res) => {
  const { from, to, category, method, q, page = 1, limit = 50 } = req.query
  const where = []
  const params = []
  if (from) { where.push('date(e.spent_at) >= date(?)'); params.push(from) }
  if (to) { where.push('date(e.spent_at) <= date(?)'); params.push(to) }
  if (category) { where.push('e.category = ?'); params.push(category) }
  if (method) { where.push('e.method = ?'); params.push(method) }
  if (q) { where.push('(e.description LIKE ? OR e.category LIKE ?)'); params.push(`%${q}%`, `%${q}%`) }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : ''
  const total = db.prepare(`SELECT COALESCE(SUM(amount),0) AS s, COUNT(*) AS c FROM expenses e ${whereSql}`).get(...params)
  const lim = Math.min(Math.max(Number(limit) || 50, 1), 200)
  const off = (Math.max(Number(page) || 1, 1) - 1) * lim
  const rows = db
    .prepare(`SELECT e.*, o.order_no, u.name AS created_by_name FROM expenses e
      LEFT JOIN orders o ON o.id = e.order_id LEFT JOIN users u ON u.id = e.created_by
      ${whereSql} ORDER BY e.spent_at DESC, e.id DESC LIMIT ? OFFSET ?`)
    .all(...params, lim, off)
  res.json({ data: rows, total_amount: total.s, total, page: Number(page) || 1, limit: lim, categories: CATEGORIES })
})

router.post('/', requirePerm('expense.write'), (req, res) => {
  const { description, category, amount, method = 'tunai', order_id, spent_at } = req.body
  if (!description || !String(description).trim()) return res.status(400).json({ error: 'Keterangan wajib diisi.' })
  if (!CATEGORIES.includes(category)) return res.status(400).json({ error: 'Kategori tidak valid.' })
  const amt = Math.round(Number(amount))
  if (!Number.isFinite(amt) || amt <= 0) return res.status(400).json({ error: 'Jumlah tidak valid.' })
  if (!METHODS.includes(method)) return res.status(400).json({ error: 'Metode tidak valid.' })
  if (order_id) {
    const order = db.prepare('SELECT id FROM orders WHERE id = ?').get(order_id)
    if (!order) return res.status(400).json({ error: 'Order terkait tidak ditemukan.' })
  }
  const info = db
    .prepare('INSERT INTO expenses (description, category, amount, method, order_id, spent_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(
      String(description).trim(), category, amt, method, order_id || null,
      spent_at ? String(spent_at).replace('T', ' ').slice(0, 10) + ' 12:00:00' : new Date().toISOString().slice(0, 19).replace('T', ' '),
      req.user.id
    )
  const row = db.prepare('SELECT * FROM expenses WHERE id = ?').get(info.lastInsertRowid)
  logActivity(req.user, 'create', 'expense', row.id, `Mencatat pengeluaran ${row.description} Rp ${amt.toLocaleString('id-ID')}`, null, row)
  res.status(201).json(row)
})

router.delete('/:id', requirePerm('expense.delete'), (req, res) => {
  const row = db.prepare('SELECT * FROM expenses WHERE id = ?').get(req.params.id)
  if (!row) return res.status(404).json({ error: 'Pengeluaran tidak ditemukan.' })
  db.prepare('DELETE FROM expenses WHERE id = ?').run(row.id)
  logActivity(req.user, 'delete', 'expense', row.id, `Menghapus pengeluaran ${row.description}`, row, null)
  res.json({ ok: true })
})

module.exports = router
