const db = require('./db')
const { can } = require('./auth')

function logActivity(actor, action, entity, entityId, summary, before, after) {
  try {
    db.prepare(`
      INSERT INTO activity_logs (actor_id, actor_name, actor_role, action, entity, entity_id, summary, before_json, after_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      actor ? actor.id : null,
      actor ? actor.name : 'Sistem',
      actor ? actor.role : 'system',
      action,
      entity,
      entityId ?? null,
      summary || '',
      before ? JSON.stringify(before) : null,
      after ? JSON.stringify(after) : null
    )
  } catch (err) {
    console.error('Gagal menulis log aktivitas:', err.message)
  }
}

function notify(type, title, body, entity, entityId) {
  try {
    db.prepare('INSERT INTO notifications (type, title, body, entity, entity_id) VALUES (?, ?, ?, ?, ?)').run(
      type, title, body || '', entity || null, entityId ?? null
    )
    require('./telegram').sendTelegramNotification(title, body || '')
    require('./push').sendPushNotification(title, body || '', entity, entityId)
  } catch (err) {
    console.error('Gagal membuat notifikasi:', err.message)
  }
}

function orderTotals(orderId) {
  const items = db.prepare('SELECT COALESCE(SUM(subtotal),0) AS total FROM order_items WHERE order_id = ?').get(orderId)
  const order = db.prepare('SELECT discount FROM orders WHERE id = ?').get(orderId)
  const paid = db
    .prepare("SELECT COALESCE(SUM(amount),0) AS paid FROM payments WHERE order_id = ? AND status = 'diverifikasi'")
    .get(orderId)
  const pending = db
    .prepare("SELECT COALESCE(SUM(amount),0) AS pending FROM payments WHERE order_id = ? AND status = 'pending'")
    .get(orderId)
  const total = items.total - (order ? order.discount : 0)
  return {
    items_total: items.total,
    total,
    paid: paid.paid,
    pending: pending.pending,
    balance: Math.max(total - paid.paid, 0),
    payment_status: paid.paid >= total && total > 0 ? 'lunas' : paid.paid > 0 ? 'sebagian' : 'belum',
  }
}

function paymentStatusSql() {
  return `(CASE WHEN (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.order_id = o.id AND p.status = 'diverifikasi') >=
      ((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount)
      AND ((SELECT COALESCE(SUM(subtotal),0) FROM order_items i WHERE i.order_id = o.id) - o.discount) > 0
    THEN 'lunas'
    WHEN (SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.order_id = o.id AND p.status = 'diverifikasi') > 0
    THEN 'sebagian' ELSE 'belum' END)`
}

function canDo(user, perm) {
  return can(user.role, perm)
}

function httpError(message, status = 400) {
  const err = new Error(message)
  err.status = status
  return err
}

module.exports = { logActivity, notify, orderTotals, paymentStatusSql, canDo, httpError }
