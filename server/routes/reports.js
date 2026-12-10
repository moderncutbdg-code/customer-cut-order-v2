const express = require('express')
const db = require('../db')
const { requirePerm } = require('../auth')

const router = express.Router()

function defaultRange(query) {
  const today = new Date().toISOString().slice(0, 10)
  const from = query.from || today.slice(0, 8) + '01'
  const to = query.to || today
  return { from, to }
}

function summary({ from, to }) {
  const revenue = db
    .prepare("SELECT COALESCE(SUM(amount),0) AS s, COUNT(*) AS c FROM payments WHERE status='diverifikasi' AND date(paid_at) BETWEEN ? AND ?")
    .get(from, to)
  const expenses = db
    .prepare('SELECT COALESCE(SUM(amount),0) AS s, COUNT(*) AS c FROM expenses WHERE date(spent_at) BETWEEN ? AND ?')
    .get(from, to)
  const byMethod = db
    .prepare("SELECT method, COALESCE(SUM(amount),0) AS total, COUNT(*) AS count FROM payments WHERE status='diverifikasi' AND date(paid_at) BETWEEN ? AND ? GROUP BY method")
    .all(from, to)
  const byCategory = db
    .prepare('SELECT category, COALESCE(SUM(amount),0) AS total, COUNT(*) AS count FROM expenses WHERE date(spent_at) BETWEEN ? AND ? GROUP BY category ORDER BY total DESC')
    .all(from, to)
  const daily = db
    .prepare(`
      WITH RECURSIVE days(d) AS (
        SELECT date(?) UNION ALL SELECT date(d, '+1 day') FROM days WHERE d < date(?)
      )
      SELECT d AS date,
        (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status='diverifikasi' AND date(paid_at) = d) AS revenue,
        (SELECT COALESCE(SUM(amount),0) FROM expenses WHERE date(spent_at) = d) AS expense
      FROM days
    `)
    .all(from, to)
  const orderStats = db
    .prepare(`
      SELECT
        COUNT(*) AS created,
        SUM(CASE WHEN status='selesai' THEN 1 ELSE 0 END) AS completed,
        SUM(CASE WHEN status='dibatalkan' THEN 1 ELSE 0 END) AS cancelled,
        AVG(CASE WHEN completed_at IS NOT NULL THEN julianday(completed_at) - julianday(created_at) END) AS avg_days
      FROM orders WHERE date(created_at) BETWEEN ? AND ?
    `)
    .get(from, to)
  const lateOrders = db
    .prepare(`
      SELECT COUNT(*) AS c FROM orders
      WHERE status='selesai' AND deadline IS NOT NULL AND date(completed_at) > date(deadline)
        AND date(created_at) BETWEEN ? AND ?
    `)
    .get(from, to).c
  const valueCreated = db
    .prepare(`
      SELECT COALESCE(SUM((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id=o.id) - o.discount),0) AS s
      FROM orders o WHERE o.status != 'dibatalkan' AND date(o.created_at) BETWEEN ? AND ?
    `)
    .get(from, to).s
  const topServices = db
    .prepare(`
      SELECT COALESCE(s.name, i.description, 'Lainnya') AS name, s.unit,
        SUM(i.qty) AS qty, SUM(i.subtotal) AS total, COUNT(DISTINCT i.order_id) AS orders
      FROM order_items i
      JOIN orders o ON o.id = i.order_id
      LEFT JOIN services s ON s.id = i.service_id
      WHERE o.status != 'dibatalkan' AND date(o.created_at) BETWEEN ? AND ?
      GROUP BY s.id, COALESCE(s.name, i.description, 'Lainnya')
      ORDER BY total DESC LIMIT 10
    `)
    .all(from, to)
  const topCustomers = db
    .prepare(`
      SELECT c.id, c.name, COUNT(DISTINCT o.id) AS orders,
        COALESCE(SUM(p.amount),0) AS paid
      FROM customers c
      JOIN orders o ON o.customer_id = c.id AND o.status != 'dibatalkan'
      LEFT JOIN payments p ON p.order_id = o.id AND p.status='diverifikasi' AND date(p.paid_at) BETWEEN ? AND ?
      GROUP BY c.id HAVING paid > 0 ORDER BY paid DESC LIMIT 8
    `)
    .all(from, to)
  const receivables = db
    .prepare(`
      SELECT c.name, c.phone,
        SUM(MAX(0, ((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id=o.id) - o.discount) -
          (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.order_id=o.id AND p.status='diverifikasi'))) AS due
      FROM orders o JOIN customers c ON c.id=o.customer_id
      WHERE o.status != 'dibatalkan' AND date(o.created_at) <= date(?)
      GROUP BY c.id HAVING due > 0 ORDER BY due DESC LIMIT 12
    `)
    .all(to)
  const totalReceivable = receivables.reduce((s, r) => s + (r.due || 0), 0)

  return {
    range: { from, to },
    revenue: revenue.s,
    revenue_count: revenue.c,
    expenses: expenses.s,
    expense_count: expenses.c,
    profit: revenue.s - expenses.s,
    margin: revenue.s > 0 ? Math.round(((revenue.s - expenses.s) / revenue.s) * 1000) / 10 : 0,
    byMethod,
    byCategory,
    daily,
    orderStats: { ...orderStats, late: lateOrders, value_created: valueCreated },
    topServices,
    topCustomers,
    receivables,
    total_receivable: totalReceivable,
    generated_at: new Date().toISOString(),
  }
}

router.get('/summary', (req, res) => {
  const range = defaultRange(req.query)
  res.json(summary(range))
})

function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function toCsv(header, rows) {
  return [header.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\r\n')
}

router.get('/export', requirePerm('report.read'), (req, res) => {
  const { from, to } = defaultRange(req.query)
  const type = req.query.type || 'summary'
  let csv = ''
  let filename = `laporan-${type}-${from}-${to}.csv`

  if (type === 'orders') {
    const rows = db
      .prepare(`
        SELECT o.order_no, date(o.created_at) AS tanggal, c.name AS customer, o.design, o.material,
          o.status, o.priority, COALESCE(u.name,'-') AS operator, o.deadline,
          (SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id=o.id) - o.discount AS total,
          (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.order_id=o.id AND p.status='diverifikasi') AS dibayar
        FROM orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN users u ON u.id=o.operator_id
        WHERE date(o.created_at) BETWEEN ? AND ? ORDER BY o.created_at
      `)
      .all(from, to)
    csv = toCsv(
      ['No Order', 'Tanggal', 'Customer', 'Desain', 'Bahan', 'Status', 'Prioritas', 'Operator', 'Deadline', 'Total', 'Dibayar', 'Sisa'],
      rows.map((r) => [r.order_no, r.tanggal, r.customer, r.design, r.material, r.status, r.priority, r.operator, r.deadline || '', r.total, r.dibayar, Math.max(r.total - r.dibayar, 0)])
    )
  } else if (type === 'payments') {
    const rows = db
      .prepare(`
        SELECT p.code, p.batch_ref, date(p.paid_at) AS tanggal, c.name AS customer, o.order_no, p.amount,
          p.method, p.status, p.reference, COALESCE(u.name,'-') AS dicatat_oleh
        FROM payments p JOIN orders o ON o.id=p.order_id JOIN customers c ON c.id=p.customer_id
        LEFT JOIN users u ON u.id=p.created_by
        WHERE date(p.paid_at) BETWEEN ? AND ? ORDER BY p.paid_at
      `)
      .all(from, to)
    csv = toCsv(
      ['Kode', 'Batch', 'Tanggal', 'Customer', 'No Order', 'Jumlah', 'Metode', 'Status', 'Referensi', 'Dicatat Oleh'],
      rows.map((r) => [r.code, r.batch_ref || '', r.tanggal, r.customer, r.order_no, r.amount, r.method, r.status, r.reference || '', r.dicatat_oleh])
    )
  } else if (type === 'expenses') {
    const rows = db
      .prepare(`SELECT date(spent_at) AS tanggal, description, category, amount, method, COALESCE(u.name,'-') AS oleh
        FROM expenses e LEFT JOIN users u ON u.id=e.created_by WHERE date(spent_at) BETWEEN ? AND ? ORDER BY spent_at`)
      .all(from, to)
    csv = toCsv(['Tanggal', 'Keterangan', 'Kategori', 'Jumlah', 'Metode', 'Dicatat Oleh'],
      rows.map((r) => [r.tanggal, r.description, r.category, r.amount, r.method, r.oleh]))
  } else {
    const s = summary({ from, to })
    const rows = s.daily.map((d) => [d.date, d.revenue, d.expense, d.revenue - d.expense])
    csv = toCsv(['Tanggal', 'Pendapatan', 'Pengeluaran', 'Laba'], rows)
    csv += `\r\n${['TOTAL', s.revenue, s.expenses, s.profit].join(',')}`
    filename = `laporan-laba-${from}-${to}.csv`
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.send('\uFEFF' + csv)
})

module.exports = router
