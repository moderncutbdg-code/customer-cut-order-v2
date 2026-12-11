const express = require('express')
const db = require('../db')
const { requirePerm } = require('../auth')
const { logActivity } = require('../helpers')

const router = express.Router()

router.get('/', (req, res) => {
  const { from, to, date, priority, operator_id, status } = req.query
  const where = []
  const params = []
  if (date) {
    // Masuk jadwal harian bila tanggal produksi, deadline, atau tanggal order dibuat sama dengan tanggal itu.
    where.push("date(COALESCE(o.production_date, o.deadline, o.created_at)) = date(?)")
    params.push(date)
  }
  if (from) { where.push('date(o.deadline) >= date(?)'); params.push(from) }
  if (to) { where.push('date(o.deadline) <= date(?)'); params.push(to) }
  if (priority) { where.push('o.priority = ?'); params.push(priority) }
  if (operator_id) { where.push('o.operator_id = ?'); params.push(operator_id) }
  if (status) {
    where.push(`o.status IN (${String(status).split(',').map(() => '?').join(',')})`)
    params.push(...String(status).split(','))
  } else {
    where.push("o.status IN ('baru','proses')")
  }
  const rows = db
    .prepare(`
      SELECT o.id, o.order_no, o.design, o.material, o.status, o.priority, o.deadline, o.production_date,
        o.production_notes, o.notes, o.created_at, c.name AS customer_name, c.phone AS customer_phone,
        u.name AS operator_name, o.operator_id,
        (SELECT COALESCE(SUM(qty),0) FROM order_items i WHERE i.order_id = o.id) AS qty,
        (SELECT GROUP_CONCAT(DISTINCT unit) FROM order_items i WHERE i.order_id = o.id) AS units,
        (SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount AS total,
        CASE WHEN o.deadline IS NOT NULL AND date(o.deadline) < date('now') THEN 1 ELSE 0 END AS is_late
      FROM orders o JOIN customers c ON c.id = o.customer_id LEFT JOIN users u ON u.id = o.operator_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY CASE o.priority WHEN 'tinggi' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,
        date(COALESCE(o.production_date, o.deadline, o.created_at)) ASC, o.id ASC
    `)
    .all(...params)
  const items = rows.length
    ? db
      .prepare(`
        SELECT i.*, s.name AS service_name FROM order_items i LEFT JOIN services s ON s.id=i.service_id
        WHERE i.order_id IN (${rows.map(() => '?').join(',')}) ORDER BY i.id
      `)
      .all(...rows.map((r) => r.id))
    : []
  const byOrder = {}
  for (const it of items) (byOrder[it.order_id] ||= []).push(it)
  res.json(rows.map((r) => ({ ...r, items: byOrder[r.id] || [] })))
})

router.get('/performance', (req, res) => {
  const today = new Date().toISOString().slice(0, 10)
  const from = req.query.from || today.slice(0, 8) + '01'
  const to = req.query.to || today

  const operators = db
    .prepare(`
      SELECT u.id, u.name, u.role,
        (SELECT COUNT(*) FROM orders o WHERE o.operator_id = u.id AND o.status='selesai'
          AND o.completed_at IS NOT NULL AND date(o.completed_at) BETWEEN date(?) AND date(?)) AS completed,
        (SELECT COUNT(*) FROM orders o WHERE o.operator_id = u.id AND o.status='selesai'
          AND o.completed_at IS NOT NULL AND date(o.completed_at) BETWEEN date(?) AND date(?) AND o.deadline IS NOT NULL
          AND date(o.completed_at) <= date(o.deadline)) AS on_time,
        (SELECT AVG(julianday(o.completed_at) - julianday(o.created_at)) FROM orders o
          WHERE o.operator_id = u.id AND o.status='selesai' AND o.completed_at IS NOT NULL
          AND date(o.completed_at) BETWEEN date(?) AND date(?)) AS avg_days,
        (SELECT COUNT(*) FROM orders o WHERE o.operator_id = u.id AND o.status IN ('baru','proses')) AS active,
        (SELECT COALESCE(SUM((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id=o.id) - o.discount),0)
          FROM orders o WHERE o.operator_id = u.id AND o.status='selesai'
          AND date(o.completed_at) BETWEEN date(?) AND date(?)) AS value_done
      FROM users u WHERE u.role IN ('operator','staff','kasir','supervisor','admin') AND u.active = 1
      ORDER BY completed DESC
    `)
    .all(from, to, from, to, from, to, from, to)

  const unassigned = db.prepare("SELECT COUNT(*) AS c FROM orders WHERE operator_id IS NULL AND status IN ('baru','proses')").get().c

  const completion = db
    .prepare(`
      SELECT COUNT(*) AS completed,
        AVG(julianday(completed_at) - julianday(created_at)) AS avg_days,
        SUM(CASE WHEN deadline IS NOT NULL AND date(completed_at) > date(deadline) THEN 1 ELSE 0 END) AS late,
        SUM(CASE WHEN deadline IS NULL OR date(completed_at) <= date(deadline) THEN 1 ELSE 0 END) AS on_time
      FROM orders WHERE status='selesai' AND completed_at IS NOT NULL AND date(completed_at) BETWEEN date(?) AND date(?)
    `)
    .get(from, to)

  const overdue = db
    .prepare(`
      SELECT o.id, o.order_no, o.design, o.deadline, o.status, o.priority, c.name AS customer_name,
        u.name AS operator_name, CAST(julianday('now') - julianday(o.deadline) AS INTEGER) AS days_late,
        (SELECT COALESCE(SUM(qty),0) FROM order_items i WHERE i.order_id=o.id) AS qty
      FROM orders o JOIN customers c ON c.id=o.customer_id LEFT JOIN users u ON u.id=o.operator_id
      WHERE o.status IN ('baru','proses') AND o.deadline IS NOT NULL AND date(o.deadline) < date('now')
      ORDER BY o.deadline ASC
    `)
    .all()

  const completedByDay = db
    .prepare(`
      SELECT date(completed_at) AS date, COUNT(*) AS count FROM orders
      WHERE status='selesai' AND completed_at IS NOT NULL AND date(completed_at) BETWEEN date(?) AND date(?)
      GROUP BY date(completed_at) ORDER BY date
    `)
    .all(from, to)

  const topDesigns = db
    .prepare(`
      SELECT o.design, COUNT(*) AS count FROM orders o
      WHERE o.status='selesai' AND date(o.completed_at) BETWEEN date(?) AND date(?) AND o.design != ''
      GROUP BY o.design ORDER BY count DESC LIMIT 6
    `)
    .all(from, to)

  const topServices = db
    .prepare(`
      SELECT s.name, COUNT(DISTINCT i.order_id) AS orders, COALESCE(SUM(i.qty), 0) AS qty,
        COALESCE(SUM(i.subtotal), 0) AS total
      FROM order_items i JOIN orders o ON o.id = i.order_id JOIN services s ON s.id = i.service_id
      WHERE o.status='selesai' AND date(o.completed_at) BETWEEN date(?) AND date(?)
      GROUP BY s.id ORDER BY orders DESC, total DESC LIMIT 6
    `)
    .all(from, to)

  const target = Number(db.prepare("SELECT value FROM settings WHERE key='monthly_target'").get()?.value || 40)
  const monthCompleted = db
    .prepare("SELECT COUNT(*) AS c FROM orders WHERE status='selesai' AND strftime('%Y-%m', completed_at) = strftime('%Y-%m','now')")
    .get().c

  res.json({
    range: { from, to },
    operators,
    unassigned,
    completion: {
      completed: completion.completed || 0,
      avg_days: completion.avg_days ? Math.round(completion.avg_days * 10) / 10 : 0,
      late: completion.late || 0,
      on_time: completion.on_time || 0,
      on_time_rate: completion.completed ? Math.round(((completion.on_time || 0) / completion.completed) * 100) : 0,
    },
    overdue,
    completedByDay,
    topDesigns,
    topServices,
    target: { monthly: target, completed_this_month: monthCompleted, percent: target ? Math.round((monthCompleted / target) * 100) : 0 },
  })
})

router.patch('/:id/assign', requirePerm('production.write'), (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id)
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan.' })
  const { operator_id, production_date, priority, production_notes } = req.body
  if (operator_id) {
    const op = db.prepare('SELECT id FROM users WHERE id = ? AND active = 1').get(operator_id)
    if (!op) return res.status(400).json({ error: 'Operator tidak ditemukan.' })
  }
  db.prepare(`UPDATE orders SET operator_id = ?, production_date = ?, priority = ?, production_notes = ?, updated_at = datetime('now') WHERE id = ?`).run(
    operator_id || null, production_date || null, priority || order.priority, production_notes ?? order.production_notes, order.id
  )
  logActivity(req.user, 'assign', 'order', order.id, `Penugasan produksi ${order.order_no}`, {
    operator_id: order.operator_id, production_date: order.production_date, priority: order.priority,
  }, { operator_id: operator_id || null, production_date: production_date || null, priority: priority || order.priority })
  res.json(db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id))
})

module.exports = router
