const test = require('node:test')
const assert = require('node:assert/strict')
const { freshDb, seed, startServer, client } = require('./helpers')

const ADMIN = { username: 'qaadmin', password: 'qa-pass-123', name: 'QA Admin' }
let srv, api, token

test.before(async () => {
  const { dbPath } = freshDb()
  seed(dbPath, { admin: ADMIN, services: true })
  srv = await startServer({ dbPath, port: 3210 })
  api = client(srv.base)
  const r = await api('/auth/login', { method: 'POST', body: { username: ADMIN.username, password: ADMIN.password } })
  token = r.json.token
})

test.after(() => srv?.stop())

test('health dan penjaga autentikasi', async (t) => {
  const health = await api('/health')
  assert.equal(health.status, 200)
  assert.equal(health.json.ok, true)
  for (const p of ['/orders', '/customers', '/payments', '/dashboard', '/reports/summary', '/audit', '/settings', '/production']) {
    await t.test(`tanpa token ${p} -> 401`, async () => {
      assert.equal((await api(p)).status, 401)
    })
  }
  assert.equal((await api('/orders', { token: 'token-palsu' })).status, 401)
})

test('login: validasi input dan pesan error', async () => {
  const kosong = await api('/auth/login', { method: 'POST', body: {} })
  assert.equal(kosong.status, 400)

  const salah = await api('/auth/login', { method: 'POST', body: { username: ADMIN.username, password: 'salah' } })
  assert.equal(salah.status, 401)
  assert.match(salah.json.error, /password|salah/i)

  const benar = await api('/auth/login', { method: 'POST', body: { username: 'QAADMIN', password: ADMIN.password } })
  assert.equal(benar.status, 200)
  assert.ok(benar.json.token)
  assert.ok(Array.isArray(benar.json.user.permissions))
})

test('order: pembuatan dan batas validasi', async (t) => {
  const c = await api('/customers', { method: 'POST', token, body: { name: 'QA Customer', phone: '0800' } })
  assert.equal(c.status, 201)
  const customerId = c.json.id

  const order = await api('/orders', { method: 'POST', token, body: { customer_id: customerId, items: [{ qty: 2, unit_price: 50000, unit: 'meter' }] } })
  assert.equal(order.status, 201)
  assert.equal(order.json.items_total, 100000)

  const cases = [
    ['jumlah 0', { customer_id: customerId, items: [{ qty: 0, unit_price: 1000 }] }],
    ['tanpa customer', { items: [{ qty: 1, unit_price: 1000 }] }],
    ['customer tidak ada', { customer_id: 999999, items: [{ qty: 1, unit_price: 1000 }] }],
    ['diskon melebihi total', { customer_id: customerId, discount: 200000, items: [{ qty: 1, unit_price: 1000 }] }],
    ['tanpa item', { customer_id: customerId, items: [] }],
  ]
  for (const [nama, body] of cases) {
    await t.test(`${nama} -> 400`, async () => {
      const r = await api('/orders', { method: 'POST', token, body })
      assert.equal(r.status, 400)
      assert.ok(r.json.error)
    })
  }
})

test('pembayaran: lebih bayar masuk saldo lalu dipakai bertahap', async (t) => {
  const c = await api('/customers', { method: 'POST', token, body: { name: 'QA Saldo', phone: '0811' } })
  const customerId = c.json.id
  const order = await api('/orders', { method: 'POST', token, body: { customer_id: customerId, items: [{ qty: 1, unit_price: 100000 }] } })
  const orderId = order.json.id

  await t.test('lebih bayar: nilai dibatasi sisa tagihan, sisanya jadi saldo', async () => {
    const p = await api('/payments', { method: 'POST', token, body: { order_id: orderId, amount: 120000, method: 'tunai' } })
    assert.equal(p.status, 201)
    assert.equal(p.json.amount, 100000)
    assert.equal(p.json.customer_balance, 20000)
  })

  await t.test('order lunas tidak bisa dibayar lagi', async () => {
    const p = await api('/payments', { method: 'POST', token, body: { order_id: orderId, amount: 1000 } })
    assert.equal(p.status, 400)
    assert.match(p.json.error, /lunas/i)
  })

  const order2 = (await api('/orders', { method: 'POST', token, body: { customer_id: customerId, items: [{ qty: 1, unit_price: 30000 }] } })).json.id

  await t.test('pakai saldo melebihi tersedia -> 400', async () => {
    const p = await api('/payments', { method: 'POST', token, body: { order_id: order2, use_balance: 50000 } })
    assert.equal(p.status, 400)
    assert.match(p.json.error, /saldo/i)
  })

  await t.test('bayar sebagian dengan saldo', async () => {
    const p = await api('/payments', { method: 'POST', token, body: { order_id: order2, use_balance: 5000, amount: 0 } })
    assert.equal(p.status, 201)
    assert.equal(p.json.amount, 5000)
    assert.equal(p.json.credit_used, 5000)
    assert.equal(p.json.customer_balance, 15000)
  })

  await t.test('lunasi sisa dengan saldo + tunai', async () => {
    const p = await api('/payments', { method: 'POST', token, body: { order_id: order2, use_balance: 15000, amount: 10000 } })
    assert.equal(p.status, 201)
    assert.equal(p.json.amount, 25000)
    assert.equal(p.json.customer_balance, 0)
    const detail = await api(`/orders/${order2}`, { token })
    assert.equal(detail.json.balance, 0)
  })
})

test('pembayaran: input tidak valid ditolak', async (t) => {
  const c = await api('/customers', { method: 'POST', token, body: { name: 'QA Invalid', phone: '0812' } })
  const orderId = (await api('/orders', { method: 'POST', token, body: { customer_id: c.json.id, items: [{ qty: 1, unit_price: 5000 }] } })).json.id
  const cases = [
    ['nominal negatif', { order_id: orderId, amount: -5 }],
    ['order tidak ada', { order_id: 999999, amount: 1000 }],
    ['nominal nol', { order_id: orderId, amount: 0 }],
    ['metode tidak dikenal', { order_id: orderId, amount: 1, method: 'bitcoin' }],
  ]
  for (const [nama, body] of cases) {
    await t.test(`${nama} -> 400`, async () => {
      assert.equal((await api('/payments', { method: 'POST', token, body })).status, 400)
    })
  }
})

test('pembayaran dibatalkan: bisa diedit dan dihapus', async (t) => {
  const c = await api('/customers', { method: 'POST', token, body: { name: 'QA Batal', phone: '0813' } })
  const orderId = (await api('/orders', { method: 'POST', token, body: { customer_id: c.json.id, items: [{ qty: 1, unit_price: 50000 }] } })).json.id
  const bayar = (await api('/payments', { method: 'POST', token, body: { order_id: orderId, amount: 20000, method: 'tunai' } })).json

  await t.test('pembayaran terverifikasi bisa diedit langsung', async () => {
    const r = await api(`/payments/${bayar.id}`, { method: 'PUT', token, body: { amount: 25000 } })
    assert.equal(r.status, 200)
    assert.equal(r.json.amount, 25000)
    assert.equal(r.json.status, 'diverifikasi')
    const detail = await api(`/orders/${orderId}`, { token })
    assert.equal(detail.json.balance, 25000)
  })

  await t.test('setelah ditolak bisa diedit dan diverifikasi ulang', async () => {
    const tolak = await api(`/payments/${bayar.id}/status`, { method: 'PATCH', token, body: { status: 'ditolak' } })
    assert.equal(tolak.status, 200)
    const edit = await api(`/payments/${bayar.id}`, {
      method: 'PUT', token,
      body: { amount: 30000, method: 'transfer', reference: 'TRX-EDIT', status: 'diverifikasi', notes: 'koreksi nominal', paid_at: String(bayar.paid_at).slice(0, 10) },
    })
    assert.equal(edit.status, 200)
    assert.equal(edit.json.amount, 30000)
    assert.equal(edit.json.method, 'transfer')
    assert.equal(edit.json.status, 'diverifikasi')
    assert.equal(edit.json.paid_at, bayar.paid_at)
    const detail = await api(`/orders/${orderId}`, { token })
    assert.equal(detail.json.balance, 20000)
  })

  await t.test('edit nominal melebihi sisa tagihan -> 400', async () => {
    await api(`/payments/${bayar.id}/status`, { method: 'PATCH', token, body: { status: 'ditolak' } })
    const r = await api(`/payments/${bayar.id}`, { method: 'PUT', token, body: { amount: 999999, status: 'diverifikasi' } })
    assert.equal(r.status, 400)
    assert.match(r.json.error, /melebihi sisa tagihan/i)
  })

  await t.test('hapus pembayaran dibatalkan', async () => {
    const r = await api(`/payments/${bayar.id}`, { method: 'DELETE', token })
    assert.equal(r.status, 200)
    assert.equal((await api(`/payments/${bayar.id}`, { token })).status, 404)
    const detail = await api(`/orders/${orderId}`, { token })
    assert.equal(detail.json.balance, 50000)
  })
})

test('hak akses: viewer hanya boleh membaca', async () => {
  const uname = 'qaviewer' + Date.now().toString(36)
  const dibuat = await api('/users', { method: 'POST', token, body: { username: uname, password: 'viewer-123', name: 'QA Viewer', role: 'viewer' } })
  assert.equal(dibuat.status, 201)

  const masuk = await api('/auth/login', { method: 'POST', body: { username: uname, password: 'viewer-123' } })
  assert.equal(masuk.status, 200)
  const vt = masuk.json.token

  assert.equal((await api('/orders', { token: vt })).status, 200)

  const c = await api('/customers', { method: 'POST', token, body: { name: 'QA RBAC', phone: '0813' } })
  assert.equal((await api('/orders', { method: 'POST', token: vt, body: { customer_id: c.json.id, items: [{ qty: 1, unit_price: 1000 }] } })).status, 403)
  assert.equal((await api('/payments', { method: 'POST', token: vt, body: { amount: 1000, order_id: 1 } })).status, 403)
})

test('laporan, dashboard dan jejak perubahan', async (t) => {
  const summary = await api('/reports/summary?from=2020-01-01&to=2030-01-01', { token })
  assert.equal(summary.status, 200)

  const csv = await api('/reports/export?type=orders&from=2020-01-01&to=2030-01-01&format=csv', { token })
  assert.equal(csv.status, 200)
  assert.match(csv.text, /No Order/)

  assert.equal((await api('/dashboard', { token })).status, 200)
  assert.equal((await api('/production', { token })).status, 200)

  const c = await api('/customers', { method: 'POST', token, body: { name: 'QA Audit', phone: '0814' } })
  const orderId = (await api('/orders', { method: 'POST', token, body: { customer_id: c.json.id, items: [{ qty: 1, unit_price: 7000 }] } })).json.id

  await t.test('status valid tersimpan di riwayat order', async () => {
    const upd = await api(`/orders/${orderId}`, { method: 'PUT', token, body: { status: 'proses', items: [{ qty: 1, unit_price: 7000 }] } })
    assert.equal(upd.status, 200)
    const detail = await api(`/orders/${orderId}`, { token })
    assert.ok(Array.isArray(detail.json.timeline))
    assert.match(JSON.stringify(detail.json.timeline), /proses/)
  })

  await t.test('status tidak dikenal -> 400', async () => {
    const upd = await api(`/orders/${orderId}`, { method: 'PUT', token, body: { status: 'ngawur', items: [{ qty: 1, unit_price: 7000 }] } })
    assert.equal(upd.status, 400)
  })
})
