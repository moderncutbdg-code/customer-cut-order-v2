const express = require('express')
const db = require('../db')

const router = express.Router()

const UNPAID_SQL = `
  SELECT o.id, o.order_no, o.design, o.status, o.created_at, o.deadline,
    c.id AS customer_id, c.name AS customer_name, c.phone AS customer_phone,
    ((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount) AS total,
    (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.order_id = o.id AND p.status='diverifikasi') AS paid
  FROM orders o JOIN customers c ON c.id = o.customer_id
  WHERE o.status != 'dibatalkan'
`

function bucketFor(days) {
  if (days <= 30) return 'd0_30'
  if (days <= 60) return 'd31_60'
  if (days <= 90) return 'd61_90'
  return 'd90'
}

router.get('/', (req, res) => {
  const now = Date.now()
  const rows = db.prepare(UNPAID_SQL).all()
    .map((r) => {
      const due = Math.max((r.total || 0) - (r.paid || 0), 0)
      const raw = String(r.created_at || '')
      const created = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T') + 'Z').getTime()
      const age_days = Number.isFinite(created) ? Math.max(Math.floor((now - created) / 86400000), 0) : 0
      return { ...r, due, age_days, bucket: bucketFor(age_days) }
    })
    .filter((r) => r.due > 0)
    .sort((a, b) => b.age_days - a.age_days || b.due - a.due)

  const aging = { d0_30: 0, d31_60: 0, d61_90: 0, d90: 0 }
  const customerMap = new Map()
  for (const r of rows) {
    aging[r.bucket] += r.due
    const c = customerMap.get(r.customer_id) || {
      customer_id: r.customer_id, customer_name: r.customer_name, customer_phone: r.customer_phone,
      total: 0, order_count: 0, age_days: 0,
    }
    c.total += r.due
    c.order_count += 1
    c.age_days = Math.max(c.age_days, r.age_days)
    customerMap.set(r.customer_id, c)
  }
  const customers = [...customerMap.values()].sort((a, b) => b.total - a.total)

  res.json({
    rows,
    customers,
    aging,
    summary: {
      total: rows.reduce((s, r) => s + r.due, 0),
      order_count: rows.length,
      customer_count: customers.length,
      overdue_90: aging.d90,
      overdue_30: aging.d31_60 + aging.d61_90 + aging.d90,
    },
  })
})

module.exports = router
