const express = require('express')
const db = require('../db')

const router = express.Router()

const OVERDUE_SQL = `
  SELECT o.id, o.order_no, o.design, o.deadline, o.status, o.priority, c.name AS customer_name, c.phone,
    CAST(julianday('now') - julianday(o.deadline) AS INTEGER) AS days_late
  FROM orders o JOIN customers c ON c.id = o.customer_id
  WHERE o.status IN ('baru','proses') AND o.deadline IS NOT NULL AND date(o.deadline) < date('now')
  ORDER BY o.deadline ASC LIMIT 12
`

// simpler aging query built in JS to avoid fragile SQL
function agingRows() {
  const rows = db
    .prepare(`
      SELECT customer_id, created_at,
        ((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount) -
        (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.order_id = o.id AND p.status='diverifikasi') AS due
      FROM orders o WHERE o.status != 'dibatalkan'
    `)
    .all()
  const map = new Map()
  const now = Date.now()
  for (const r of rows) {
    if (!r.due || r.due <= 0) continue
    const days = Math.floor((now - new Date(r.created_at.replace(' ', 'T') + 'Z').getTime()) / 86400000)
    const cur = map.get(r.customer_id) || { id: r.customer_id, d0_30: 0, d31_60: 0, d61_90: 0, d90: 0, total: 0 }
    if (days <= 30) cur.d0_30 += r.due
    else if (days <= 60) cur.d31_60 += r.due
    else if (days <= 90) cur.d61_90 += r.due
    else cur.d90 += r.due
    cur.total += r.due
    map.set(r.customer_id, cur)
  }
  const customers = db.prepare('SELECT id, name, phone FROM customers').all()
  const byId = Object.fromEntries(customers.map((c) => [c.id, c]))
  return [...map.values()]
    .map((r) => ({ ...r, name: byId[r.id]?.name, phone: byId[r.id]?.phone }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total)
}

function monthlySeries() {
  const out = []
  const now = new Date()
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const start = new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10)
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10)
    const revenue = db
      .prepare("SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE status='diverifikasi' AND date(paid_at) BETWEEN ? AND ?")
      .get(start, end).s
    const expense = db
      .prepare('SELECT COALESCE(SUM(amount),0) AS s FROM expenses WHERE date(spent_at) BETWEEN ? AND ?')
      .get(start, end).s
    const orders = db
      .prepare("SELECT COUNT(*) AS c FROM orders WHERE date(created_at) BETWEEN ? AND ? AND status != 'dibatalkan'")
      .get(start, end).c
    out.push({
      label: d.toLocaleString('id-ID', { month: 'short' }),
      month: start.slice(0, 7),
      revenue,
      expense,
      profit: revenue - expense,
      orders,
    })
  }
  return out
}

router.get('/', (req, res) => {
  const today = new Date().toISOString().slice(0, 10)
  const monthStart = today.slice(0, 8) + '01'

  const stats = {
    orders_today: db.prepare("SELECT COUNT(*) AS c FROM orders WHERE date(created_at) = date('now')").get().c,
    orders_month: db.prepare("SELECT COUNT(*) AS c FROM orders WHERE date(created_at) >= date(?) AND status != 'dibatalkan'").get(monthStart).c,
    active_orders: db.prepare("SELECT COUNT(*) AS c FROM orders WHERE status IN ('baru','proses')").get().c,
    completed_month: db.prepare("SELECT COUNT(*) AS c FROM orders WHERE status = 'selesai' AND date(completed_at) >= date(?)").get(monthStart).c,
    revenue_today: db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE status='diverifikasi' AND date(paid_at) = date('now')").get().s,
    revenue_month: db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE status='diverifikasi' AND date(paid_at) >= date(?)").get(monthStart).s,
    expense_month: db.prepare('SELECT COALESCE(SUM(amount),0) AS s FROM expenses WHERE date(spent_at) >= date(?)').get(monthStart).s,
    receivables: db
      .prepare(`
        SELECT COALESCE(SUM(MAX(0,
          ((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount) -
          (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.order_id = o.id AND p.status='diverifikasi')
        )),0) AS s FROM orders o WHERE o.status != 'dibatalkan'
      `)
      .get().s,
    customers: db.prepare('SELECT COUNT(*) AS c FROM customers WHERE active = 1').get().c,
    pending_payments: db.prepare("SELECT COUNT(*) AS c FROM payments WHERE status='pending'").get().c,
    pending_payment_amount: db.prepare("SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE status='pending'").get().s,
    customer_credit: db.prepare('SELECT COALESCE(SUM(balance),0) AS s FROM customers').get().s,
    overdue_orders: db.prepare(OVERDUE_SQL.replace('LIMIT 12', '')).all().length,
  }

  const warnings = {
    completed_with_balance: db
      .prepare(`
        SELECT o.id, o.order_no, c.name AS customer_name, o.completed_at,
          ((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount) -
          (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.order_id = o.id AND p.status='diverifikasi') AS balance
        FROM orders o JOIN customers c ON c.id = o.customer_id
        WHERE o.status = 'selesai'
          AND ((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount) >
              (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.order_id = o.id AND p.status='diverifikasi')
        ORDER BY o.completed_at DESC LIMIT 8
      `)
      .all(),
    no_items: db
      .prepare(`
        SELECT o.id, o.order_no, c.name AS customer_name, o.created_at FROM orders o
        JOIN customers c ON c.id = o.customer_id
        WHERE (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) = 0 AND o.status != 'dibatalkan'
        ORDER BY o.created_at DESC LIMIT 8
      `)
      .all(),
    negative_total: db
      .prepare(`
        SELECT o.id, o.order_no FROM orders o
        WHERE ((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount) < 0
        LIMIT 8
      `)
      .all(),
  }

  const recentOrders = db
    .prepare(`
      SELECT o.id, o.order_no, o.design, o.status, o.priority, o.created_at, o.deadline, c.name AS customer_name,
        ((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount) AS total
      FROM orders o JOIN customers c ON c.id = o.customer_id ORDER BY o.created_at DESC LIMIT 6
    `)
    .all()

  const topCustomers = db
    .prepare(`
      SELECT c.id, c.name, COUNT(o.id) AS order_count,
        COALESCE(SUM((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount),0) AS total_value
      FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND o.status != 'dibatalkan'
      GROUP BY c.id ORDER BY total_value DESC LIMIT 5
    `)
    .all()

  const target = Number(db.prepare("SELECT value FROM settings WHERE key='monthly_target'").get()?.value || 40)

  res.json({
    stats,
    series: monthlySeries(),
    aging: agingRows().slice(0, 6),
    overdue: db.prepare(OVERDUE_SQL).all(),
    recentOrders,
    topCustomers,
    warnings,
    pendingPayments: db
      .prepare(`
        SELECT p.id, p.code, p.amount, p.method, p.paid_at, o.order_no, c.name AS customer_name
        FROM payments p JOIN orders o ON o.id = p.order_id JOIN customers c ON c.id = p.customer_id
        WHERE p.status='pending' ORDER BY p.paid_at DESC LIMIT 6
      `)
      .all(),
    monthly_target: target,
    generated_at: new Date().toISOString(),
  })
})

router.get('/notifications', (req, res) => {
  const rows = db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 20').all()
  const unread = db.prepare('SELECT COUNT(*) AS c FROM notifications WHERE read_at IS NULL').get().c
  res.json({ data: rows, unread })
})

router.post('/notifications/read', (req, res) => {
  db.prepare("UPDATE notifications SET read_at = datetime('now') WHERE read_at IS NULL").run()
  res.json({ ok: true })
})

module.exports = router
