/*
 * Impor data nyata dari database lama ke database aplikasi ini.
 *
 * Pemakaian:
 *   node server/import-real-data.js <path-db-lama>
 *   node server/import-real-data.js --restore <file-backup>
 *
 * Script membuat backup database tujuan lebih dulu (server/backups/), lalu
 * mengganti seluruh data operasional (customer, order, pembayaran, expense,
 * saldo, log, notifikasi, user) dalam satu transaksi. Bila gagal, transaksi
 * di-rollback dan database tujuan tetap seperti semula.
 */
const fs = require('fs')
const path = require('path')
const Database = require('better-sqlite3')

const DATA_DIR = path.join(__dirname, 'data')
const BACKUP_DIR = path.join(__dirname, 'backups')
const TARGET = process.env.DB_PATH || path.join(DATA_DIR, 'app.db')

const TABLES = [
  'activity_logs', 'notifications', 'attachments', 'balance_transactions', 'payments',
  'order_items', 'orders', 'expenses', 'customers', 'services', 'users',
]

const ORDER_STATUS = { baru: 'baru', proses: 'proses', selesai: 'selesai', batal: 'dibatalkan', dibatalkan: 'dibatalkan' }
const PAY_STATUS = { verified: 'diverifikasi', pending: 'pending', voided: 'ditolak', rejected: 'ditolak' }
const METHOD = { cash: 'tunai', transfer: 'transfer', qris: 'qris', saldo: 'saldo' }
const EXPENSE_CATEGORY = {
  bahan: 'Bahan Baku', bahan_baku: 'Bahan Baku',
  listrik: 'Listrik & Gas', listrik_gas: 'Listrik & Gas',
  gaji: 'Gaji Operator', tenaga_kerja: 'Gaji Operator',
  perawatan: 'Perawatan Mesin', perawatan_mesin: 'Perawatan Mesin',
  transportasi: 'Transportasi',
  sewa: 'Sewa Tempat', sewa_tempat: 'Sewa Tempat',
  operasional: 'Operasional', lain_lain: 'Operasional', lain: 'Operasional',
}
const PRIORITY = { 1: 'normal', 2: 'tinggi', 3: 'tinggi', rendah: 'rendah', normal: 'normal', tinggi: 'tinggi' }
const AUDIT_ACTION = {
  'customer.create': 'create', 'customer.update': 'update',
  'order.create': 'create', 'order.update': 'update', 'order.status': 'status_change', 'order.delete': 'delete',
  'service.create': 'create', 'service.update': 'update',
  'user.create': 'create', 'user.update': 'update',
  'payment.batch_create': 'batch_payment', 'payment.verify': 'payment_status',
  'payment.void': 'payment_status', 'payment.evidence_upload': 'attachment',
  'production_target.create': 'update', 'production_target.update': 'update',
}
const NOTIF_TYPE = { order_completed: 'order_selesai', receivable_upcoming: 'piutang_jatuh_tempo' }

function isoDate(v) {
  const s = v == null ? '' : String(v).trim()
  return s ? s : null
}

function withTime(dateOnly, fallback) {
  const d = isoDate(dateOnly)
  if (!d) return fallback || null
  if (d.length > 10) return d
  const time = fallback && String(fallback).length > 10 ? String(fallback).slice(11) : '00:00:00'
  return `${d} ${time}`
}

function restore(backupPath) {
  if (!fs.existsSync(backupPath)) throw new Error(`Backup tidak ditemukan: ${backupPath}`)
  const tmp = `${TARGET}.restore.tmp`
  fs.copyFileSync(backupPath, tmp)
  fs.renameSync(tmp, TARGET)
  for (const suffix of ['-wal', '-shm']) {
    const f = `${TARGET}${suffix}`
    if (fs.existsSync(f)) fs.unlinkSync(f)
  }
  console.log(`Database tujuan dipulihkan dari ${backupPath}`)
}

function main() {
  const args = process.argv.slice(2)
  if (args[0] === '--restore') return restore(args[1])

  const sourcePath = args[0]
  if (!sourcePath) {
    console.error('Pemakaian: node server/import-real-data.js <path-db-lama>')
    process.exit(1)
  }
  if (!fs.existsSync(sourcePath)) throw new Error(`Database sumber tidak ditemukan: ${sourcePath}`)

  fs.mkdirSync(BACKUP_DIR, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const backupPath = path.join(BACKUP_DIR, `backup-sebelum-import-${stamp}.db`)
  const target = new Database(TARGET)
  target.pragma('journal_mode = WAL')
  target.exec(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`)
  console.log(`Backup database tujuan: ${backupPath}`)

  const src = new Database(sourcePath, { readonly: true })
  const all = (sql, ...p) => src.prepare(sql).all(...p)
  const stats = {}

  const run = target.transaction(() => {
    for (const t of TABLES) target.prepare(`DELETE FROM ${t}`).run()
    for (const t of TABLES) target.prepare('DELETE FROM sqlite_sequence WHERE name = ?').run(t)

    const insUser = target.prepare(`INSERT INTO users (id, username, name, password_hash, role, active, created_at)
      VALUES (@id, @username, @name, @password_hash, @role, @active, @created_at)`)
    for (const u of all('SELECT * FROM users ORDER BY id')) {
      insUser.run({
        id: u.id, username: u.username, name: u.name, password_hash: u.password_hash,
        role: u.role || 'staff', active: u.is_active === 0 ? 0 : 1,
        created_at: isoDate(u.created_at) || new Date().toISOString().slice(0, 19).replace('T', ' '),
      })
    }
    stats.users = target.prepare('SELECT COUNT(*) c FROM users').get().c

    const insCustomer = target.prepare(`INSERT INTO customers (id, code, name, phone, address, notes, balance, active, created_at)
      VALUES (@id, @code, @name, @phone, @address, @notes, 0, @active, @created_at)`)
    for (const c of all('SELECT * FROM customers ORDER BY id')) {
      insCustomer.run({
        id: c.id, code: c.code, name: c.name, phone: c.phone || '', address: c.address || '',
        notes: c.notes || '', active: c.is_active === 0 ? 0 : 1,
        created_at: isoDate(c.created_at) || isoDate(c.updated_at) || null,
      })
    }
    stats.customers = target.prepare('SELECT COUNT(*) c FROM customers').get().c

    const insService = target.prepare(`INSERT INTO services (id, name, unit, price, active, created_at)
      VALUES (@id, @name, @unit, @price, @active, @created_at)`)
    for (const s of all('SELECT * FROM services ORDER BY id')) {
      insService.run({
        id: s.id, name: s.name, unit: s.unit || 'meter', price: Math.round(s.price || 0),
        active: s.is_active === 0 ? 0 : 1, created_at: isoDate(s.created_at),
      })
    }
    stats.services = target.prepare('SELECT COUNT(*) c FROM services').get().c

    const doneAt = new Map()
    for (const l of all("SELECT order_id, MAX(created_at) AS at FROM order_status_logs WHERE to_status = 'selesai' GROUP BY order_id")) {
      doneAt.set(l.order_id, l.at)
    }

    const insOrder = target.prepare(`INSERT INTO orders (id, order_no, customer_id, design, material, status, priority,
        discount, deadline, production_date, operator_id, production_notes, notes, created_by, created_at, updated_at, completed_at)
      VALUES (@id, @order_no, @customer_id, @design, @material, @status, @priority, @discount, @deadline,
        @production_date, @operator_id, @production_notes, @notes, @created_by, @created_at, @updated_at, @completed_at)`)
    for (const o of all('SELECT * FROM orders ORDER BY id')) {
      const status = ORDER_STATUS[String(o.status || '').toLowerCase()] || 'baru'
      const createdAt = isoDate(o.created_at) || withTime(o.order_date, null)
      const completed = status === 'selesai' ? (doneAt.get(o.id) || isoDate(o.updated_at) || createdAt) : null
      insOrder.run({
        id: o.id, order_no: o.code, customer_id: o.customer_id,
        design: o.design_name || '', material: o.fabric || '', status,
        priority: PRIORITY[o.priority] || 'normal', discount: Math.round(o.discount || 0),
        deadline: isoDate(o.due_date), production_date: isoDate(o.production_date),
        operator_id: o.operator_id || null, production_notes: o.production_note || '',
        notes: o.notes || '', created_by: o.created_by || null,
        created_at: createdAt, updated_at: isoDate(o.updated_at), completed_at: completed,
      })
    }
    stats.orders = target.prepare('SELECT COUNT(*) c FROM orders').get().c

    const insItem = target.prepare(`INSERT INTO order_items (id, order_id, service_id, design, description, qty, unit, unit_price, subtotal)
      VALUES (@id, @order_id, @service_id, @design, @description, @qty, @unit, @unit_price, @subtotal)`)
    for (const i of all('SELECT * FROM order_items ORDER BY id')) {
      insItem.run({
        id: i.id, order_id: i.order_id, service_id: i.service_id || null,
        design: i.design_name || '', description: i.description || '',
        qty: Number(i.qty) || 0, unit: i.unit || 'meter',
        unit_price: Math.round(i.price || 0), subtotal: Math.round(i.subtotal || 0),
      })
    }
    stats.order_items = target.prepare('SELECT COUNT(*) c FROM order_items').get().c

    const txById = new Map(all('SELECT * FROM payment_transactions').map((t) => [t.id, t]))
    const proofByTx = new Map()
    for (const e of all('SELECT * FROM payment_evidence ORDER BY id')) {
      if (!proofByTx.has(e.transaction_id)) proofByTx.set(e.transaction_id, e)
    }
    const orderCustomer = new Map(all('SELECT id, customer_id FROM orders').map((o) => [o.id, o.customer_id]))

    const insPayment = target.prepare(`INSERT INTO payments (id, code, batch_ref, order_id, customer_id, amount, method,
        reference, status, notes, credit_used, overpay_credit, proof_name, proof_mime, proof_data, paid_at, created_by, created_at)
      VALUES (@id, @code, @batch_ref, @order_id, @customer_id, @amount, @method, @reference, @status, @notes,
        @credit_used, @overpay_credit, @proof_name, @proof_mime, @proof_data, @paid_at, @created_by, @created_at)`)
    for (const p of all('SELECT * FROM payments ORDER BY id')) {
      const tx = p.transaction_id ? txById.get(p.transaction_id) : null
      const proof = p.transaction_id ? proofByTx.get(p.transaction_id) : null
      const creditUsed = Math.round(tx?.credit_used || 0)
      const overpay = Math.round(tx?.credit_issued || 0)
      let method = METHOD[String(p.method || '').toLowerCase()] || 'tunai'
      if (method === 'saldo' || (creditUsed > 0 && creditUsed === Math.round(p.amount || 0))) method = 'saldo'
      insPayment.run({
        id: p.id, code: `KWT-${String(p.id).padStart(5, '0')}`, batch_ref: p.batch_ref || null,
        order_id: p.order_id, customer_id: tx?.customer_id || orderCustomer.get(p.order_id) || null,
        amount: Math.round(p.amount || 0), method,
        reference: tx?.transaction_ref || tx?.reference || '',
        status: PAY_STATUS[String(tx?.verification_status || '').toLowerCase()] || 'diverifikasi',
        notes: p.notes || '', credit_used: creditUsed, overpay_credit: overpay,
        proof_name: proof?.file_name || null, proof_mime: proof?.mime_type || null,
        proof_data: proof?.data || null,
        paid_at: withTime(p.pay_date, p.created_at), created_by: p.created_by || null,
        created_at: isoDate(p.created_at) || withTime(p.pay_date, null),
      })
    }
    stats.payments = target.prepare('SELECT COUNT(*) c FROM payments').get().c
    stats.payment_proofs = target.prepare('SELECT COUNT(*) c FROM payments WHERE proof_data IS NOT NULL').get().c

    // Saldo customer dari entri kredit lama (kelebihan bayar).
    const insBalanceTx = target.prepare(`INSERT INTO balance_transactions (customer_id, type, amount, balance_after, payment_id, order_id, notes, created_by, created_at)
      VALUES (@customer_id, @type, @amount, @balance_after, @payment_id, @order_id, @notes, @created_by, @created_at)`)
    let balanceRows = 0
    for (const e of all('SELECT * FROM customer_credit_entries ORDER BY id')) {
      const amount = Math.round(e.amount || 0) * (e.kind === 'reversal' ? -1 : 1)
      const payment = e.transaction_id ? target.prepare('SELECT id, order_id FROM payments WHERE id = ?').get(e.transaction_id) : null
      target.prepare('UPDATE customers SET balance = COALESCE(balance,0) + ? WHERE id = ?').run(amount, e.customer_id)
      const bal = target.prepare('SELECT COALESCE(balance,0) b FROM customers WHERE id = ?').get(e.customer_id).b
      insBalanceTx.run({
        customer_id: e.customer_id,
        type: e.kind === 'reversal' ? 'adjustment' : 'overpay_credit',
        amount, balance_after: bal, payment_id: payment?.id || null, order_id: payment?.order_id || null,
        notes: e.kind === 'reversal' ? 'Pembatalan saldo dari database lama' : 'Kelebihan bayar dari database lama',
        created_by: e.created_by || null, created_at: isoDate(e.created_at),
      })
      balanceRows += 1
    }
    stats.balance_transactions = balanceRows
    stats.total_balance = target.prepare('SELECT COALESCE(SUM(balance),0) s FROM customers').get().s

    const insExpense = target.prepare(`INSERT INTO expenses (id, description, category, amount, method, order_id, spent_at, created_by, created_at)
      VALUES (@id, @description, @category, @amount, @method, @order_id, @spent_at, @created_by, @created_at)`)
    for (const e of all('SELECT * FROM expenses ORDER BY id')) {
      insExpense.run({
        id: e.id, description: e.description || '', category: EXPENSE_CATEGORY[String(e.category || '').toLowerCase()] || 'Operasional',
        amount: Math.round(e.amount || 0), method: METHOD[String(e.method || '').toLowerCase()] || 'tunai',
        order_id: e.order_id || null, spent_at: withTime(e.expense_date, e.created_at),
        created_by: e.created_by || null, created_at: isoDate(e.created_at) || withTime(e.expense_date, null),
      })
    }
    stats.expenses = target.prepare('SELECT COUNT(*) c FROM expenses').get().c

    const insLog = target.prepare(`INSERT INTO activity_logs (actor_id, actor_name, actor_role, action, entity, entity_id, summary, before_json, after_json, created_at)
      VALUES (@actor_id, @actor_name, @actor_role, @action, @entity, @entity_id, @summary, @before_json, @after_json, @created_at)`)
    let logRows = 0
    for (const a of all('SELECT * FROM audit_logs ORDER BY id')) {
      // Perubahan status order sudah tercatat di order_status_logs; lewati agar riwayat tidak ganda.
      if (a.action === 'order.status') continue
      insLog.run({
        actor_id: a.actor_id || null, actor_name: a.actor_name || a.actor_username || 'Sistem',
        actor_role: a.actor_role || '', action: AUDIT_ACTION[a.action] || a.action || 'update',
        entity: a.entity_type || '', entity_id: a.entity_id || null,
        summary: [a.entity_ref, a.note].filter(Boolean).join(' — ') || a.action,
        before_json: a.before_json || null, after_json: a.after_json || null,
        created_at: isoDate(a.created_at),
      })
      logRows += 1
    }
    const userName = new Map(all('SELECT id, name, role FROM users').map((u) => [u.id, u]))
    for (const l of all('SELECT * FROM order_status_logs ORDER BY id')) {
      const u = userName.get(l.changed_by)
      insLog.run({
        actor_id: l.changed_by || null, actor_name: u?.name || 'Sistem', actor_role: u?.role || '',
        action: 'status_change', entity: 'order', entity_id: l.order_id,
        summary: `Status ${l.from_status || '-'} → ${l.to_status}${l.note ? ` — ${l.note}` : ''}`,
        before_json: JSON.stringify({ status: l.from_status || null }),
        after_json: JSON.stringify({ status: l.to_status }),
        created_at: isoDate(l.created_at),
      })
      logRows += 1
    }
    stats.activity_logs = logRows

    const insNotif = target.prepare(`INSERT INTO notifications (type, title, body, entity, entity_id, read_at, created_at)
      VALUES (@type, @title, @body, @entity, @entity_id, @read_at, @created_at)`)
    for (const n of all('SELECT * FROM notifications ORDER BY id')) {
      insNotif.run({
        type: NOTIF_TYPE[n.type] || n.type, title: n.title, body: n.message || '',
        entity: n.order_id ? 'order' : n.customer_id ? 'customer' : null,
        entity_id: n.order_id || n.customer_id || null,
        read_at: n.is_read ? (isoDate(n.read_at) || isoDate(n.created_at)) : null,
        created_at: isoDate(n.created_at),
      })
    }
    stats.notifications = target.prepare('SELECT COUNT(*) c FROM notifications').get().c

    const srcSettings = Object.fromEntries(all('SELECT key, value FROM settings').map((r) => [r.key, r.value]))
    const map = {
      business_name: srcSettings.company_name,
      business_address: srcSettings.address,
      business_phone: srcSettings.phone,
      business_email: srcSettings.email,
      receipt_footer: srcSettings.invoice_note,
      logo: srcSettings.logo,
      tagline: srcSettings.tagline,
      bank_info: srcSettings.bank_info,
    }
    const setSetting = target.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
    for (const [k, v] of Object.entries(map)) {
      if (v != null && String(v).trim() !== '') setSetting.run(k, String(v))
    }

    for (const t of TABLES) {
      const max = target.prepare(`SELECT COALESCE(MAX(id),0) m FROM ${t}`).get().m
      target.prepare('UPDATE sqlite_sequence SET seq = ? WHERE name = ?').run(max, t)
    }

    const integrity = target.prepare('PRAGMA foreign_key_check').all()
    if (integrity.length) throw new Error(`Masih ada pelanggaran foreign key: ${JSON.stringify(integrity.slice(0, 5))}`)
  })

  run()
  src.close()

  const check = target.prepare('PRAGMA integrity_check').get()
  target.close()
  console.log('Hasil impor:', stats)
  console.log(`integrity_check: ${check.integrity_check}`)
  console.log(`Rollback bila perlu: node server/import-real-data.js --restore ${backupPath}`)
}

main()
