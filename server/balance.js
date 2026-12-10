const db = require('./db')

function balanceOf(customerId) {
  const row = db.prepare('SELECT COALESCE(balance,0) AS b FROM customers WHERE id = ?').get(customerId)
  return row ? row.b : 0
}

// Panggil di dalam transaksi pemanggil.
function adjustBalance(customerId, delta, { type, paymentId = null, orderId = null, notes = '', actor = null } = {}) {
  if (!delta) return balanceOf(customerId)
  db.prepare('UPDATE customers SET balance = COALESCE(balance,0) + ? WHERE id = ?').run(delta, customerId)
  const bal = balanceOf(customerId)
  db.prepare(`
    INSERT INTO balance_transactions (customer_id, type, amount, balance_after, payment_id, order_id, notes, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(customerId, type, delta, bal, paymentId, orderId, notes, actor ? actor.id : null)
  return bal
}

// Mengembalikan efek saldo dari sebuah pembayaran (dipakai saat hapus / batal verifikasi).
function reversePaymentBalance(payment, actor, reason) {
  if (!payment) return
  if (payment.credit_used > 0) {
    adjustBalance(payment.customer_id, payment.credit_used, {
      type: 'adjustment', paymentId: payment.id, orderId: payment.order_id,
      notes: `${reason}: saldo yang dipakai dikembalikan`, actor,
    })
  }
  if (payment.overpay_credit > 0) {
    const available = Math.min(payment.overpay_credit, Math.max(balanceOf(payment.customer_id), 0))
    if (available > 0) {
      adjustBalance(payment.customer_id, -available, {
        type: 'adjustment', paymentId: payment.id, orderId: payment.order_id,
        notes: `${reason}: kelebihan bayar ditarik kembali`, actor,
      })
    }
  }
}

module.exports = { balanceOf, adjustBalance, reversePaymentBalance }
