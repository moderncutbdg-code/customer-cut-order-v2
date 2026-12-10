const express = require('express')
const multer = require('multer')
const db = require('../db')
const { requirePerm } = require('../auth')
const { logActivity, notify, orderTotals, paymentStatusSql, httpError } = require('../helpers')
const { reversePaymentBalance } = require('../balance')

const router = express.Router()
const attachmentsRouter = express.Router()

const STATUSES = ['baru', 'proses', 'selesai', 'dibatalkan']
const PRIORITIES = ['rendah', 'normal', 'tinggi']

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    const ok = /^(image\/|application\/pdf)/.test(file.mimetype)
    cb(ok ? null : httpError('Hanya gambar atau PDF yang dapat diunggah.', 400), ok)
  },
})

function mapOrder(row) {
  const total = Math.max((row.items_total || 0) - (row.discount || 0), 0)
  return { ...row, total, balance: Math.max(total - (row.paid || 0), 0) }
}

function nextOrderNo() {
  const year = new Date().getFullYear()
  const last = db
    .prepare("SELECT order_no FROM orders WHERE order_no LIKE ? ORDER BY order_no DESC LIMIT 1")
    .get(`ORD-${year}-%`)
  const n = last ? Number(last.order_no.split('-')[2]) + 1 : 1
  return `ORD-${year}-${String(n).padStart(4, '0')}`
}

const baseSelect = `
  SELECT o.*, c.name AS customer_name, c.phone AS customer_phone, c.code AS customer_code,
    u.name AS operator_name,
    (SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) AS items_total,
    (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.order_id = o.id AND p.status='diverifikasi') AS paid,
    (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.order_id = o.id AND p.status='pending') AS pending_amount,
    (SELECT COUNT(*) FROM payments p WHERE p.order_id = o.id AND p.status='pending') AS pending_count,
    ${paymentStatusSql()} AS payment_status
  FROM orders o
  JOIN customers c ON c.id = o.customer_id
  LEFT JOIN users u ON u.id = o.operator_id
`

router.get('/', (req, res) => {
  const {
    q, customer_id, status, payment_status, from, to, design, priority, operator_id,
    sort = 'created_at', dir = 'desc', page = 1, limit = 20,
  } = req.query
  const where = []
  const params = []
  if (q) {
    where.push('(o.order_no LIKE ? OR o.design LIKE ? OR o.material LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)')
    params.push(...Array(5).fill(`%${q}%`))
  }
  if (customer_id) { where.push('o.customer_id = ?'); params.push(customer_id) }
  if (status) {
    const list = String(status).split(',').filter((s) => STATUSES.includes(s))
    if (list.length) { where.push(`o.status IN (${list.map(() => '?').join(',')})`); params.push(...list) }
  }
  if (priority) { where.push('o.priority = ?'); params.push(priority) }
  if (operator_id) { where.push('o.operator_id = ?'); params.push(operator_id) }
  if (design) { where.push('o.design LIKE ?'); params.push(`%${design}%`) }
  if (from) { where.push('date(o.created_at) >= date(?)'); params.push(from) }
  if (to) { where.push('date(o.created_at) <= date(?)'); params.push(to) }

  const inner = `${baseSelect} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`
  const outerWhere = payment_status && ['lunas', 'sebagian', 'belum'].includes(payment_status)
    ? 'WHERE payment_status = ?' : ''
  const outerParams = outerWhere ? [payment_status] : []

  const allowedSort = { created_at: 'created_at', deadline: 'deadline', total: 'total', order_no: 'order_no', customer_name: 'customer_name' }
  const sortCol = allowedSort[sort] || 'created_at'
  const sortDir = String(dir).toLowerCase() === 'asc' ? 'ASC' : 'DESC'
  const lim = Math.min(Math.max(Number(limit) || 20, 1), 200)
  const off = (Math.max(Number(page) || 1, 1) - 1) * lim

  const wrapped = `SELECT * FROM (${inner}) t ${outerWhere}`
  const total = db.prepare(`SELECT COUNT(*) AS c FROM (${wrapped})`).get(...params, ...outerParams).c
  const rows = db
    .prepare(`${wrapped} ORDER BY ${sortCol} ${sortDir}, id DESC LIMIT ? OFFSET ?`)
    .all(...params, ...outerParams, lim, off)

  res.json({ data: rows.map(mapOrder), total, page: Number(page) || 1, limit: lim })
})

router.get('/:id', (req, res) => {
  const row = db.prepare(`${baseSelect} WHERE o.id = ?`).get(req.params.id)
  if (!row) return res.status(404).json({ error: 'Order tidak ditemukan.' })
  const items = db
    .prepare(`SELECT i.*, s.name AS service_name FROM order_items i LEFT JOIN services s ON s.id = i.service_id WHERE i.order_id = ? ORDER BY i.id`)
    .all(row.id)
  const payments = db
    .prepare(`SELECT p.id, p.code, p.batch_ref, p.amount, p.method, p.reference, p.status, p.notes, p.paid_at, p.created_by,
      (p.proof_data IS NOT NULL) AS has_proof, p.proof_name, u.name AS created_by_name
      FROM payments p LEFT JOIN users u ON u.id = p.created_by WHERE p.order_id = ? ORDER BY p.paid_at DESC`)
    .all(row.id)
  const attachments = db
    .prepare('SELECT id, filename, mime, size, created_at FROM attachments WHERE order_id = ? ORDER BY id DESC')
    .all(row.id)
  const timeline = db
    .prepare(`SELECT id, actor_name, actor_role, action, summary, before_json, after_json, created_at
      FROM activity_logs WHERE (entity = 'order' AND entity_id = ?) OR (entity = 'payment' AND entity_id IN (SELECT id FROM payments WHERE order_id = ?))
      ORDER BY id DESC LIMIT 100`)
    .all(row.id, row.id)
  res.json({ ...mapOrder(row), items, payments, attachments, timeline })
})

function validateItems(items) {
  if (!Array.isArray(items) || items.length === 0) throw httpError('Minimal satu item order wajib diisi.')
  return items.map((it) => {
    const qty = Number(it.qty)
    const price = Math.round(Number(it.unit_price))
    if (!Number.isFinite(qty) || qty <= 0) throw httpError('Jumlah item harus lebih dari 0.')
    if (!Number.isFinite(price) || price < 0) throw httpError('Harga satuan tidak valid.')
    return {
      service_id: it.service_id || null,
      design: it.design || '',
      description: it.description || '',
      qty,
      unit: it.unit || 'meter',
      unit_price: price,
      subtotal: Math.round(qty * price),
    }
  })
}

function insertItems(orderId, items) {
  const stmt = db.prepare(`
    INSERT INTO order_items (order_id, service_id, design, description, qty, unit, unit_price, subtotal)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `)
  for (const it of items) {
    stmt.run(orderId, it.service_id, it.design, it.description, it.qty, it.unit, it.unit_price, it.subtotal)
  }
}

router.post('/', requirePerm('order.write'), (req, res) => {
  const { customer_id, design, material, deadline, discount, notes, priority, production_date, operator_id, production_notes } = req.body
  if (!customer_id) return res.status(400).json({ error: 'Customer wajib dipilih.' })
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customer_id)
  if (!customer) return res.status(400).json({ error: 'Customer tidak ditemukan.' })
  const items = validateItems(req.body.items)
  const itemsTotal = items.reduce((s, i) => s + i.subtotal, 0)
  const disc = Math.max(Number(discount) || 0, 0)
  if (disc > itemsTotal) return res.status(400).json({ error: 'Diskon melebihi total item.' })
  if (priority && !PRIORITIES.includes(priority)) return res.status(400).json({ error: 'Prioritas tidak valid.' })

  const tx = db.transaction(() => {
    const orderNo = nextOrderNo()
    const info = db
      .prepare(`
        INSERT INTO orders (order_no, customer_id, design, material, status, priority, discount, deadline,
          production_date, operator_id, production_notes, notes, created_by)
        VALUES (?, ?, ?, ?, 'baru', ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        orderNo, customer_id, design || '', material || '', priority || 'normal', disc, deadline || null,
        production_date || null, operator_id || null, production_notes || '', notes || '', req.user.id
      )
    insertItems(info.lastInsertRowid, items)
    return info.lastInsertRowid
  })
  const id = tx()
  const row = db.prepare(`${baseSelect} WHERE o.id = ?`).get(id)
  logActivity(req.user, 'create', 'order', id, `Membuat order ${row.order_no} untuk ${row.customer_name}`, null, {
    order_no: row.order_no, status: row.status, items_total: row.items_total, discount: row.discount,
    customer: row.customer_name, design: row.design,
  })
  res.status(201).json(mapOrder(row))
})

router.put('/:id', requirePerm('order.write'), (req, res) => {
  const before = db.prepare(`${baseSelect} WHERE o.id = ?`).get(req.params.id)
  if (!before) return res.status(404).json({ error: 'Order tidak ditemukan.' })
  const { customer_id, design, material, deadline, discount, notes, priority, production_date, operator_id, production_notes, items, status } = req.body
  const newItems = validateItems(items)
  const itemsTotal = newItems.reduce((s, i) => s + i.subtotal, 0)
  const disc = Math.max(Number(discount) || 0, 0)
  if (disc > itemsTotal) return res.status(400).json({ error: 'Diskon melebihi total item.' })
  if (priority && !PRIORITIES.includes(priority)) return res.status(400).json({ error: 'Prioritas tidak valid.' })
  if (status && !STATUSES.includes(status)) return res.status(400).json({ error: 'Status tidak valid.' })
  const paid = db.prepare("SELECT COALESCE(SUM(amount),0) AS p FROM payments WHERE order_id = ? AND status='diverifikasi'").get(before.id).p
  if (itemsTotal - disc < paid) {
    return res.status(400).json({ error: 'Total order tidak boleh lebih kecil dari pembayaran yang sudah diverifikasi.' })
  }

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE orders SET customer_id = ?, design = ?, material = ?, priority = ?, discount = ?, deadline = ?,
        production_date = ?, operator_id = ?, production_notes = ?, notes = ?, status = ?,
        completed_at = CASE WHEN ? = 'selesai' THEN COALESCE(completed_at, datetime('now')) ELSE NULL END,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      customer_id || before.customer_id, design ?? before.design, material ?? before.material,
      priority || before.priority, disc, deadline || null, production_date || null,
      operator_id || null, production_notes || '', notes || '', status || before.status,
      status || before.status, before.id
    )
    db.prepare('DELETE FROM order_items WHERE order_id = ?').run(before.id)
    insertItems(before.id, newItems)
  })
  tx()
  const after = db.prepare(`${baseSelect} WHERE o.id = ?`).get(before.id)
  logActivity(req.user, 'update', 'order', before.id, `Mengubah order ${after.order_no}`, {
    status: before.status, design: before.design, material: before.material, deadline: before.deadline,
    discount: before.discount, items_total: before.items_total, customer: before.customer_name,
    operator: before.operator_name, priority: before.priority,
  }, {
    status: after.status, design: after.design, material: after.material, deadline: after.deadline,
    discount: after.discount, items_total: after.items_total, customer: after.customer_name,
    operator: after.operator_name, priority: after.priority,
  })
  res.json(mapOrder(after))
})

router.patch('/:id/status', requirePerm('order.status'), (req, res) => {
  const before = db.prepare(`${baseSelect} WHERE o.id = ?`).get(req.params.id)
  if (!before) return res.status(404).json({ error: 'Order tidak ditemukan.' })
  const { status, note } = req.body
  if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Status tidak valid.' })
  if (status === 'dibatalkan' && before.paid > 0) {
    return res.status(400).json({ error: 'Order dengan pembayaran tidak dapat dibatalkan. Refund pembayaran terlebih dahulu.' })
  }
  db.prepare(`
    UPDATE orders SET status = ?,
      completed_at = CASE WHEN ? = 'selesai' THEN datetime('now') ELSE NULL END,
      updated_at = datetime('now') WHERE id = ?
  `).run(status, status, before.id)
  logActivity(
    req.user, 'status_change', 'order', before.id,
    `Status order ${before.order_no}: ${before.status} → ${status}${note ? ' — ' + note : ''}`,
    { status: before.status }, { status, note: note || '' }
  )
  if (status === 'selesai') {
    notify('order_selesai', `Order ${before.order_no} selesai`, `${before.customer_name} — ${before.design || 'tanpa desain'}`, 'order', before.id)
  }
  res.json(mapOrder(db.prepare(`${baseSelect} WHERE o.id = ?`).get(before.id)))
})

router.delete('/:id', requirePerm('order.delete'), (req, res) => {
  const before = db.prepare(`${baseSelect} WHERE o.id = ?`).get(req.params.id)
  if (!before) return res.status(404).json({ error: 'Order tidak ditemukan.' })
  const tx = db.transaction(() => {
    const payments = db.prepare('SELECT * FROM payments WHERE order_id = ?').all(before.id)
    for (const p of payments) reversePaymentBalance(p, req.user, `Order ${before.order_no} dihapus`)
    db.prepare('DELETE FROM orders WHERE id = ?').run(before.id)
  })
  tx()
  logActivity(req.user, 'delete', 'order', before.id, `Menghapus order ${before.order_no}`, before, null)
  res.json({ ok: true })
})

router.post('/:id/attachments', requirePerm('order.write'), upload.single('file'), (req, res) => {
  const order = db.prepare('SELECT id, order_no FROM orders WHERE id = ?').get(req.params.id)
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' })
  if (!req.file) return res.status(400).json({ error: 'File wajib diunggah.' })
  const info = db
    .prepare('INSERT INTO attachments (order_id, filename, mime, size, data, uploaded_by) VALUES (?, ?, ?, ?, ?, ?)')
    .run(order.id, req.file.originalname, req.file.mimetype, req.file.size, req.file.buffer, req.user.id)
  logActivity(req.user, 'attachment', 'order', order.id, `Mengunggah lampiran "${req.file.originalname}" pada ${order.order_no}`)
  const row = db.prepare('SELECT id, filename, mime, size, created_at FROM attachments WHERE id = ?').get(info.lastInsertRowid)
  res.status(201).json(row)
})

router.delete('/:id/attachments/:attachmentId', requirePerm('order.write'), (req, res) => {
  const att = db.prepare('SELECT * FROM attachments WHERE id = ? AND order_id = ?').get(req.params.attachmentId, req.params.id)
  if (!att) return res.status(404).json({ error: 'Lampiran tidak ditemukan.' })
  db.prepare('DELETE FROM attachments WHERE id = ?').run(att.id)
  logActivity(req.user, 'attachment_delete', 'order', Number(req.params.id), `Menghapus lampiran "${att.filename}"`)
  res.json({ ok: true })
})

attachmentsRouter.get('/:id', (req, res) => {
  const att = db.prepare('SELECT * FROM attachments WHERE id = ?').get(req.params.id)
  if (!att) return res.status(404).json({ error: 'Lampiran tidak ditemukan.' })
  res.setHeader('Content-Type', att.mime)
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(att.filename)}"`)
  res.send(att.data)
})

module.exports = { router, attachmentsRouter }
