const express = require('express')
const multer = require('multer')
const db = require('../db')
const { requirePerm, requireAdmin } = require('../auth')
const { logActivity, notify, orderTotals } = require('../helpers')
const { balanceOf, adjustBalance, reversePaymentBalance } = require('../balance')

const router = express.Router()

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(req, file, cb) {
    cb(/^(image\/|application\/pdf)/.test(file.mimetype) ? null : new Error('Hanya gambar atau PDF.'), /^(image\/|application\/pdf)/.test(file.mimetype))
  },
})
const METHODS = ['tunai', 'transfer', 'qris']
const PAY_STATUSES = ['diverifikasi', 'pending', 'ditolak']

// Kolom pembayaran yang dikirim ke klien; proof_data (BLOB) hanya lewat /payments/:id/proof.
const PAYMENT_FIELDS = 'id, code, batch_ref, order_id, customer_id, amount, method, reference, status, notes, credit_used, overpay_credit, proof_name, proof_mime, paid_at, created_by, created_at'
const PAYMENT_FIELDS_P = PAYMENT_FIELDS.split(', ').map((c) => `p.${c}`).join(', ')
const HAS_PROOF = '(p.proof_data IS NOT NULL) AS has_proof'

function settingsMap() {
  const rows = db.prepare('SELECT key, value FROM settings').all()
  return Object.fromEntries(rows.map((r) => [r.key, r.value]))
}

function nextCode(prefix, width) {
  const row = db.prepare('SELECT code FROM payments ORDER BY id DESC LIMIT 1').get()
  if (prefix === 'KWT') {
    const n = row ? Number(String(row.code).replace(/\D/g, '')) + 1 : 1
    return `KWT-${String(n).padStart(width, '0')}`
  }
  return null
}

function nextBatchRef() {
  const year = new Date().getFullYear()
  const row = db
    .prepare("SELECT batch_ref FROM payments WHERE batch_ref LIKE ? ORDER BY batch_ref DESC LIMIT 1")
    .get(`BYR-${year}-%`)
  const n = row ? Number(String(row.batch_ref).split('-')[2]) + 1 : 1
  return `BYR-${year}-${String(n).padStart(4, '0')}`
}

function remainingFor(orderId) {
  const t = orderTotals(orderId)
  return t.total - t.paid
}

router.get('/', (req, res) => {
  const { from, to, method, status, customer_id, order_id, q, page = 1, limit = 30 } = req.query
  const where = []
  const params = []
  if (from) { where.push('date(p.paid_at) >= date(?)'); params.push(from) }
  if (to) { where.push('date(p.paid_at) <= date(?)'); params.push(to) }
  if (method) { where.push('p.method = ?'); params.push(method) }
  if (status) { where.push('p.status = ?'); params.push(status) }
  if (customer_id) { where.push('p.customer_id = ?'); params.push(customer_id) }
  if (order_id) { where.push('p.order_id = ?'); params.push(order_id) }
  if (q) {
    where.push('(p.code LIKE ? OR p.batch_ref LIKE ? OR p.reference LIKE ? OR c.name LIKE ? OR o.order_no LIKE ?)')
    params.push(...Array(5).fill(`%${q}%`))
  }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : ''
  const base = `
    FROM payments p
    JOIN orders o ON o.id = p.order_id
    JOIN customers c ON c.id = p.customer_id
    LEFT JOIN users u ON u.id = p.created_by
    ${whereSql}
  `
  const total = db.prepare(`SELECT COUNT(*) AS c ${base}`).get(...params).c
  const sum = db.prepare(`SELECT COALESCE(SUM(CASE WHEN p.status='diverifikasi' THEN p.amount ELSE 0 END),0) AS verified, COALESCE(SUM(p.amount),0) AS all_amount ${base}`).get(...params)
  const lim = Math.min(Math.max(Number(limit) || 30, 1), 200)
  const off = (Math.max(Number(page) || 1, 1) - 1) * lim
  const rows = db
    .prepare(`SELECT ${PAYMENT_FIELDS_P}, ${HAS_PROOF}, o.order_no, c.name AS customer_name, u.name AS created_by_name ${base} ORDER BY p.paid_at DESC, p.id DESC LIMIT ? OFFSET ?`)
    .all(...params, lim, off)
  res.json({ data: rows, total, verified_total: sum.verified, sum_total: sum.all_amount, page: Number(page) || 1, limit: lim })
})

router.get('/pending', (req, res) => {
  const rows = db
    .prepare(`
      SELECT ${PAYMENT_FIELDS_P}, ${HAS_PROOF}, o.order_no, o.design, c.name AS customer_name
      FROM payments p JOIN orders o ON o.id = p.order_id JOIN customers c ON c.id = p.customer_id
      WHERE p.status = 'pending' ORDER BY p.paid_at DESC
    `)
    .all()
  res.json(rows)
})

router.get('/:id/proof', (req, res) => {
  const p = db.prepare('SELECT proof_data, proof_mime, proof_name FROM payments WHERE id = ?').get(req.params.id)
  if (!p || !p.proof_data) return res.status(404).json({ error: 'Bukti pembayaran tidak ada.' })
  res.setHeader('Content-Type', p.proof_mime || 'application/octet-stream')
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(p.proof_name || 'bukti')}"`)
  res.send(p.proof_data)
})

function receiptPayload(payment) {
  const order = db
    .prepare(`
      SELECT o.*, c.name AS customer_name, c.phone, c.address FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?
    `)
    .get(payment.order_id)
  return {
    payment,
    order,
    totals: orderTotals(payment.order_id),
    batch: payment.batch_ref
      ? db.prepare(`SELECT ${PAYMENT_FIELDS} FROM payments WHERE batch_ref = ? ORDER BY id`).all(payment.batch_ref)
      : [],
    settings: settingsMap(),
  }
}

router.get('/:id', (req, res) => {
  const p = db
    .prepare(`SELECT ${PAYMENT_FIELDS_P}, ${HAS_PROOF}, o.order_no, o.design, c.name AS customer_name, c.phone
      FROM payments p JOIN orders o ON o.id = p.order_id JOIN customers c ON c.id = p.customer_id WHERE p.id = ?`)
    .get(req.params.id)
  if (!p) return res.status(404).json({ error: 'Pembayaran tidak ditemukan.' })
  res.json(p)
})

router.get('/:id/receipt', (req, res) => {
  const id = String(req.params.id)
  if (id.startsWith('batch-')) {
    const ref = decodeURIComponent(id.slice(6))
    const items = db
      .prepare(`SELECT ${PAYMENT_FIELDS_P}, o.order_no, o.design, c.name AS customer_name, c.phone, c.address
        FROM payments p JOIN orders o ON o.id = p.order_id JOIN customers c ON c.id = p.customer_id
        WHERE p.batch_ref = ? ORDER BY p.id`)
      .all(ref)
    if (!items.length) return res.status(404).json({ error: 'Batch pembayaran tidak ditemukan.' })
    const first = items[0]
    return res.json({
      batch: true, batch_ref: ref, payments: items,
      customer: { name: first.customer_name, phone: first.phone, address: first.address },
      orders: db.prepare(`
        SELECT o.id, o.order_no, o.design, o.discount,
          (SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id=o.id) - o.discount AS total,
          COALESCE((SELECT SUM(amount) FROM payments p WHERE p.order_id=o.id AND p.status='diverifikasi'),0) AS paid
        FROM orders o WHERE o.customer_id = ?
      `).all(first.customer_id),
      settings: settingsMap(),
      created_at: first.created_at,
    })
  }
  const p = db.prepare(`SELECT ${PAYMENT_FIELDS} FROM payments WHERE id = ?`).get(id)
  if (!p) return res.status(404).json({ error: 'Pembayaran tidak ditemukan.' })
  res.json(receiptPayload(p))
})

router.post('/', requirePerm('payment.write'), upload.single('proof'), (req, res) => {
  const { order_id, amount, use_balance, method = 'tunai', reference, status = 'diverifikasi', notes, paid_at } = req.body
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(order_id)
  if (!order) return res.status(400).json({ error: 'Order tidak ditemukan.' })
  if (order.status === 'dibatalkan') return res.status(400).json({ error: 'Tidak dapat mencatat pembayaran pada order yang dibatalkan.' })
  const cash = Math.round(Number(amount) || 0)
  const useBalance = Math.round(Number(use_balance) || 0)
  if (!Number.isFinite(cash) || cash < 0) return res.status(400).json({ error: 'Jumlah pembayaran tidak valid.' })
  if (!Number.isFinite(useBalance) || useBalance < 0) return res.status(400).json({ error: 'Jumlah saldo tidak valid.' })
  if (cash === 0 && useBalance === 0) return res.status(400).json({ error: 'Jumlah pembayaran harus lebih dari 0.' })
  if (!METHODS.includes(method)) return res.status(400).json({ error: 'Metode pembayaran tidak valid.' })
  if (!PAY_STATUSES.includes(status)) return res.status(400).json({ error: 'Status pembayaran tidak valid.' })
  const remaining = remainingFor(order.id)
  if (remaining <= 0) return res.status(400).json({ error: 'Order ini sudah lunas.' })
  const customerBalance = balanceOf(order.customer_id)
  if (useBalance > customerBalance) {
    return res.status(400).json({ error: `Saldo customer hanya Rp ${customerBalance.toLocaleString('id-ID')}.` })
  }
  if (useBalance > remaining) {
    return res.status(400).json({ error: `Pemakaian saldo melebihi sisa tagihan (Rp ${remaining.toLocaleString('id-ID')}).` })
  }
  const cashNeeded = Math.max(remaining - useBalance, 0)
  if (status !== 'diverifikasi' && (useBalance > 0 || cash > cashNeeded)) {
    return res.status(400).json({ error: 'Pembayaran memakai saldo atau lebih bayar harus berstatus terverifikasi.' })
  }
  const applied = Math.min(useBalance + cash, remaining)
  const creditUsed = Math.min(useBalance, applied)
  const overpay = Math.max(cash - cashNeeded, 0)
  const payMethod = cash === 0 && creditUsed === applied ? 'saldo' : method
  const code = nextCode('KWT', 5)

  const tx = db.transaction(() => {
    const info = db
      .prepare(`
        INSERT INTO payments (code, order_id, customer_id, amount, method, reference, status, notes, paid_at,
          credit_used, overpay_credit, proof_name, proof_mime, proof_data, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        code, order.id, order.customer_id, applied, payMethod, reference || '', status, notes || '',
        paid_at ? String(paid_at).replace('T', ' ').slice(0, 19) : new Date().toISOString().slice(0, 19).replace('T', ' '),
        creditUsed, overpay,
        req.file ? req.file.originalname : null, req.file ? req.file.mimetype : null, req.file ? req.file.buffer : null,
        req.user.id
      )
    const paymentId = info.lastInsertRowid
    if (creditUsed > 0) {
      adjustBalance(order.customer_id, -creditUsed, {
        type: 'used_balance', paymentId, orderId: order.id,
        notes: `Saldo dipakai untuk ${order.order_no}`, actor: req.user,
      })
    }
    if (overpay > 0) {
      adjustBalance(order.customer_id, overpay, {
        type: 'overpay_credit', paymentId, orderId: order.id,
        notes: `Kelebihan bayar ${code} untuk ${order.order_no}`, actor: req.user,
      })
    }
    return paymentId
  })
  const paymentId = tx()
  const row = db.prepare(`SELECT ${PAYMENT_FIELDS} FROM payments WHERE id = ?`).get(paymentId)
  const balanceAfter = balanceOf(order.customer_id)
  const detail = [
    `Pembayaran ${code} Rp ${applied.toLocaleString('id-ID')} untuk ${order.order_no}`,
    creditUsed > 0 ? `saldo Rp ${creditUsed.toLocaleString('id-ID')}` : null,
    overpay > 0 ? `kelebihan Rp ${overpay.toLocaleString('id-ID')} masuk saldo` : null,
  ].filter(Boolean).join(' · ')
  logActivity(req.user, 'create', 'payment', row.id, `${detail} (${status})`, null, {
    code, order_no: order.order_no, amount: applied, credit_used: creditUsed, overpay_credit: overpay, method: payMethod, status,
  })
  if (status === 'pending') notify('pembayaran_review', `Pembayaran ${code} perlu ditinjau`, `Order ${order.order_no} — Rp ${applied.toLocaleString('id-ID')}`, 'payment', row.id)
  res.status(201).json({ ...row, has_proof: !!req.file, customer_balance: balanceAfter })
})

router.post('/batch', requirePerm('payment.write'), upload.single('proof'), (req, res) => {
  const { customer_id, amount, use_balance, method = 'tunai', reference, notes, paid_at, order_ids } = req.body
  const cash = Math.round(Number(amount) || 0)
  const useBalance = Math.round(Number(use_balance) || 0)
  if (!Number.isFinite(cash) || cash < 0) return res.status(400).json({ error: 'Jumlah pembayaran tidak valid.' })
  if (!Number.isFinite(useBalance) || useBalance < 0) return res.status(400).json({ error: 'Jumlah saldo tidak valid.' })
  const totalPay = cash + useBalance
  if (totalPay <= 0) return res.status(400).json({ error: 'Jumlah pembayaran harus lebih dari 0.' })
  if (!METHODS.includes(method)) return res.status(400).json({ error: 'Metode pembayaran tidak valid.' })
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customer_id)
  if (!customer) return res.status(400).json({ error: 'Customer tidak ditemukan.' })
  const customerBalance = balanceOf(customer.id)
  if (useBalance > customerBalance) {
    return res.status(400).json({ error: `Saldo customer hanya Rp ${customerBalance.toLocaleString('id-ID')}.` })
  }

  let ids = []
  if (order_ids) {
    try { ids = JSON.parse(order_ids) } catch { ids = String(order_ids).split(',').map(Number) }
    ids = ids.map(Number).filter(Boolean)
  }
  let orders
  if (ids.length) {
    orders = ids.map((id) => db.prepare("SELECT * FROM orders WHERE id = ? AND customer_id = ? AND status != 'dibatalkan'").get(id, customer.id)).filter(Boolean)
  } else {
    orders = db
      .prepare("SELECT * FROM orders WHERE customer_id = ? AND status != 'dibatalkan' ORDER BY COALESCE(deadline, created_at) ASC, id ASC")
      .all(customer.id)
  }
  const withBalance = orders
    .map((o) => ({ order: o, remaining: remainingFor(o.id) }))
    .filter((x) => x.remaining > 0)
  const totalDebt = withBalance.reduce((s, x) => s + x.remaining, 0)
  if (!withBalance.length) return res.status(400).json({ error: 'Tidak ada tagihan tertunggak untuk customer ini.' })
  if (totalPay > totalDebt) return res.status(400).json({ error: `Jumlah melebihi total tunggakan (Rp ${totalDebt.toLocaleString('id-ID')}).` })

  const batchRef = nextBatchRef()
  const paidAt = paid_at ? String(paid_at).replace('T', ' ').slice(0, 19) : new Date().toISOString().slice(0, 19).replace('T', ' ')
  const allocations = []
  let leftCredit = useBalance
  let leftCash = cash
  for (const { order, remaining } of withBalance) {
    if (leftCredit <= 0 && leftCash <= 0) break
    const takeCredit = Math.min(remaining, leftCredit)
    const takeCash = Math.min(remaining - takeCredit, leftCash)
    const part = takeCredit + takeCash
    if (part <= 0) continue
    allocations.push({ order, amount: part, creditUsed: takeCredit })
    leftCredit -= takeCredit
    leftCash -= takeCash
  }

  const tx = db.transaction(() => {
    for (const a of allocations) {
      const code = nextCode('KWT', 5)
      const payMethod = a.creditUsed === a.amount ? 'saldo' : method
      const info = db
        .prepare(`
          INSERT INTO payments (code, batch_ref, order_id, customer_id, amount, method, reference, status, notes, paid_at,
            credit_used, overpay_credit, proof_name, proof_mime, proof_data, created_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'diverifikasi', ?, ?, ?, 0, ?, ?, ?, ?)
        `)
        .run(
          code, batchRef, a.order.id, customer.id, a.amount, payMethod, reference || '', notes || '', paidAt,
          a.creditUsed,
          req.file ? req.file.originalname : null, req.file ? req.file.mimetype : null, req.file ? req.file.buffer : null,
          req.user.id
        )
      logActivity(req.user, 'create', 'payment', info.lastInsertRowid, `Pembayaran batch ${batchRef} sebesar Rp ${a.amount.toLocaleString('id-ID')} untuk ${a.order.order_no}${a.creditUsed ? ` (saldo Rp ${a.creditUsed.toLocaleString('id-ID')})` : ''}`, null, {
        batch_ref: batchRef, order_no: a.order.order_no, amount: a.amount, credit_used: a.creditUsed, method: payMethod,
      })
    }
    if (useBalance > 0) {
      adjustBalance(customer.id, -useBalance, {
        type: 'used_balance', orderId: null,
        notes: `Saldo dipakai pada pembayaran batch ${batchRef}`, actor: req.user,
      })
    }
    logActivity(req.user, 'batch_payment', 'payment', null, `Batch ${batchRef}: Rp ${totalPay.toLocaleString('id-ID')}${useBalance ? ` (saldo Rp ${useBalance.toLocaleString('id-ID')})` : ''} untuk ${customer.name} (${allocations.length} order)`)
  })
  tx()
  res.status(201).json({
    batch_ref: batchRef,
    total: totalPay,
    cash,
    credit_used: useBalance,
    customer_balance: balanceOf(customer.id),
    allocations: allocations.map((a) => ({ order_no: a.order.order_no, order_id: a.order.id, amount: a.amount, credit_used: a.creditUsed })),
  })
})

router.patch('/:id/status', requirePerm('payment.write'), requireAdmin(), (req, res) => {
  const p = db.prepare('SELECT * FROM payments WHERE id = ?').get(req.params.id)
  if (!p) return res.status(404).json({ error: 'Pembayaran tidak ditemukan.' })
  const { status } = req.body
  if (!PAY_STATUSES.includes(status)) return res.status(400).json({ error: 'Status tidak valid.' })
  if (status === 'diverifikasi' && p.status !== 'diverifikasi') {
    const t = orderTotals(p.order_id)
    if (p.amount > Math.max(t.total - t.paid, 0)) {
      return res.status(400).json({ error: 'Pembayaran melebihi sisa tagihan order, tidak dapat diverifikasi.' })
    }
  }
  const tx = db.transaction(() => {
    if (p.status === 'diverifikasi' && status !== 'diverifikasi') {
      reversePaymentBalance(p, req.user, `Pembayaran ${p.code} tidak lagi terverifikasi`)
    }
  })
  tx()
  db.prepare('UPDATE payments SET status = ? WHERE id = ?').run(status, p.id)
  logActivity(req.user, 'payment_status', 'payment', p.id, `Status pembayaran ${p.code}: ${p.status} → ${status}`, { status: p.status }, { status })
  res.json(db.prepare(`SELECT ${PAYMENT_FIELDS_P}, ${HAS_PROOF} FROM payments p WHERE p.id = ?`).get(p.id))
})

router.put('/:id', requirePerm('payment.write'), requireAdmin(), (req, res) => {
  const p = db.prepare('SELECT * FROM payments WHERE id = ?').get(req.params.id)
  if (!p) return res.status(404).json({ error: 'Pembayaran tidak ditemukan.' })
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(p.order_id)
  if (!order) return res.status(400).json({ error: 'Order tidak ditemukan.' })
  const { amount, method = p.method, reference = p.reference, status = p.status, notes = p.notes, paid_at = p.paid_at } = req.body
  const newAmount = Math.round(Number(amount ?? p.amount))
  if (!Number.isFinite(newAmount) || newAmount <= 0) return res.status(400).json({ error: 'Jumlah pembayaran tidak valid.' })
  if (!METHODS.includes(method) && !(method === 'saldo' && p.method === 'saldo')) return res.status(400).json({ error: 'Metode pembayaran tidak valid.' })
  if (!PAY_STATUSES.includes(status)) return res.status(400).json({ error: 'Status pembayaran tidak valid.' })
  if (status === 'diverifikasi') {
    if (order.status === 'dibatalkan') return res.status(400).json({ error: 'Order sudah dibatalkan, pembayaran tidak dapat diverifikasi.' })
    // Sisa tagihan dihitung tanpa pembayaran ini, supaya nominalnya bisa dikoreksi naik/turun.
    const t = orderTotals(p.order_id)
    const paidOthers = db
      .prepare("SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE order_id = ? AND status = 'diverifikasi' AND id <> ?")
      .get(p.order_id, p.id).paid
    const remaining = Math.max(t.total - paidOthers, 0)
    if (newAmount > remaining) {
      return res.status(400).json({ error: `Pembayaran melebihi sisa tagihan order (Rp ${remaining.toLocaleString('id-ID')}).` })
    }
  }
  const rawPaidAt = paid_at ? String(paid_at).replace('T', ' ').slice(0, 19) : p.paid_at
  // Tanggal saja (tanpa jam) yang tidak mengubah hari tetap memakai jam aslinya.
  const paidAt = rawPaidAt.length === 10 && String(p.paid_at || '').slice(0, 10) === rawPaidAt ? p.paid_at : rawPaidAt
  const tx = db.transaction(() => {
    // Efek saldo pembayaran lama dikembalikan dulu; nominal baru dihitung sebagai pembayaran tunai penuh.
    if (p.status === 'diverifikasi') reversePaymentBalance(p, req.user, `Pembayaran ${p.code} diubah`)
    db.prepare(`
      UPDATE payments SET amount = ?, method = ?, reference = ?, status = ?, notes = ?, paid_at = ?,
        credit_used = 0, overpay_credit = 0
      WHERE id = ?
    `).run(newAmount, method, String(reference || ''), status, String(notes || ''), paidAt, p.id)
  })
  tx()
  const row = db.prepare(`SELECT ${PAYMENT_FIELDS} FROM payments WHERE id = ?`).get(p.id)
  logActivity(req.user, 'update', 'payment', p.id,
    `Mengubah pembayaran ${p.code}: Rp ${p.amount.toLocaleString('id-ID')} (${p.status}) → Rp ${newAmount.toLocaleString('id-ID')} (${status})`,
    { amount: p.amount, method: p.method, reference: p.reference, status: p.status, notes: p.notes, paid_at: p.paid_at },
    { amount: newAmount, method, reference, status, notes, paid_at: paidAt })
  res.json({ ...row, has_proof: db.prepare('SELECT (proof_data IS NOT NULL) AS h FROM payments WHERE id = ?').get(p.id).h === 1 })
})

router.delete('/:id', requirePerm('payment.delete'), requireAdmin(), (req, res) => {
  const p = db.prepare('SELECT * FROM payments WHERE id = ?').get(req.params.id)
  if (!p) return res.status(404).json({ error: 'Pembayaran tidak ditemukan.' })
  const tx = db.transaction(() => {
    if (p.status === 'diverifikasi') reversePaymentBalance(p, req.user, `Pembayaran ${p.code} dihapus`)
    db.prepare('DELETE FROM payments WHERE id = ?').run(p.id)
  })
  tx()
  logActivity(req.user, 'delete', 'payment', p.id, `Menghapus pembayaran ${p.code} sebesar Rp ${p.amount.toLocaleString('id-ID')}`, p, null)
  res.json({ ok: true })
})

module.exports = router
