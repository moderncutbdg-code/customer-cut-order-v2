const test = require('node:test')
const assert = require('node:assert/strict')
const { freshDb, seed, startServer, client } = require('./helpers')

const ADMIN = { username: 'qaadmin', password: 'qa-pass-123', name: 'QA Admin' }
let srv, api, token

test.before(async () => {
  const { dbPath } = freshDb()
  seed(dbPath, { admin: ADMIN, services: true })
  srv = await startServer({ dbPath })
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

test('halaman login: nama dan logo usaha tampil tanpa login', async () => {
  const pub = await api('/business/settings')
  assert.equal(pub.status, 200)
  assert.ok('business_name' in pub.json)
  assert.ok(!('wa_template_reminder' in pub.json), 'template WA tidak boleh bocor tanpa login')
  assert.ok(!('monthly_target' in pub.json), 'target bulanan tidak boleh bocor tanpa login')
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

test('lunasi penuh dengan saldo lewat tombol "Lunasi dengan saldo" (nominal 250)', async (t) => {
  const fs = require('node:fs')
  const path = require('node:path')

  await t.test('modal tidak mengirim metode "saldo" ke server', () => {
    const text = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'PaymentModal.jsx'), 'utf8')
    assert.ok(!text.includes("? 'saldo' : form.method"),
      'PaymentModal masih mengirim method "saldo" yang ditolak server')
  })

  const c = await api('/customers', { method: 'POST', token, body: { name: 'QA Lunasi Saldo', phone: '0822' } })
  const customerId = c.json.id
  const big = await api('/orders', { method: 'POST', token, body: { customer_id: customerId, items: [{ qty: 1, unit_price: 1000 }] } })
  const over = await api('/payments', { method: 'POST', token, body: { order_id: big.json.id, amount: 1750, method: 'tunai' } })
  assert.equal(over.status, 201)
  assert.equal(over.json.customer_balance, 750)

  const small = (await api('/orders', { method: 'POST', token, body: { customer_id: customerId, items: [{ qty: 1, unit_price: 250 }] } })).json.id

  await t.test('tagihan 250 dilunasi murni dengan saldo', async () => {
    const p = await api('/payments', { method: 'POST', token, body: { order_id: small, amount: 0, use_balance: 250, method: 'tunai' } })
    assert.equal(p.status, 201, JSON.stringify(p.json))
    assert.equal(p.json.amount, 250)
    assert.equal(p.json.credit_used, 250)
    assert.equal(p.json.method, 'saldo')
    assert.equal(p.json.customer_balance, 500)
    const detail = await api(`/orders/${small}`, { token })
    assert.equal(detail.json.balance, 0)
  })

  await t.test('pembayaran berlabel saldo tetap bisa diedit', async () => {
    const list = await api(`/payments?order_id=${small}`, { token })
    const pay = list.json.data[0]
    assert.equal(pay.method, 'saldo')
    const edit = await api(`/payments/${pay.id}`, { method: 'PUT', token, body: { method: 'saldo', amount: 250 } })
    assert.equal(edit.status, 200, JSON.stringify(edit.json))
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

test('bukti pembayaran: foto dikirim lewat endpoint, tidak ikut di daftar', async (t) => {
  const c = await api('/customers', { method: 'POST', token, body: { name: 'QA Bukti', phone: '0814' } })
  const order = (await api('/orders', { method: 'POST', token, body: { customer_id: c.json.id, items: [{ qty: 1, unit_price: 50000 }] } })).json
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

  const fd = new FormData()
  fd.append('order_id', String(order.id))
  fd.append('amount', '20000')
  fd.append('method', 'transfer')
  fd.append('status', 'pending')
  fd.append('proof', new Blob([png], { type: 'image/png' }), 'bukti-transfer.png')
  const res = await fetch(`${srv.base}/payments`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd })
  const created = await res.json()
  assert.equal(res.status, 201)
  assert.equal(created.has_proof, true)
  assert.equal(created.proof_name, 'bukti-transfer.png')

  await t.test('daftar dan detail pembayaran tidak membawa isi blob bukti', async () => {
    const list = await api('/payments?limit=100', { token })
    assert.equal(list.status, 200)
    assert.ok(list.json.data.length > 0)
    for (const row of list.json.data) assert.ok(!('proof_data' in row), 'isi bukti tidak boleh ikut daftar')
    const detail = await api(`/payments/${created.id}`, { token })
    assert.ok(!('proof_data' in detail.json))
    assert.equal(detail.json.has_proof, 1)
  })

  await t.test('endpoint bukti mengirim gambar utuh dengan tipe yang benar', async () => {
    const r = await fetch(`${srv.base}/payments/${created.id}/proof`, { headers: { Authorization: `Bearer ${token}` } })
    assert.equal(r.status, 200)
    assert.match(r.headers.get('content-type'), /image\/png/)
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), png)
  })

  await t.test('endpoint bukti butuh login', async () => {
    assert.equal((await fetch(`${srv.base}/payments/${created.id}/proof`)).status, 401)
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

test('nominal bebas seperti 250 diterima form dan tersimpan apa adanya', async (t) => {
  const fs = require('node:fs')
  const path = require('node:path')
  const dir = path.join(__dirname, '..', 'src')

  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])
  const files = walk(dir).filter((f) => f.endsWith('.jsx'))

  await t.test('tidak ada input angka yang menolak 250 lewat atribut step', () => {
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8')
      for (const tag of text.match(/<input[^>]*type="number"[^>]*>/g) || []) {
        const step = (tag.match(/step="([^"]+)"/) || [])[1]
        if (step === undefined || step === 'any') continue
        const ratio = 250 / Number(step)
        assert.ok(Math.abs(ratio - Math.round(ratio)) < 1e-9,
          `${path.relative(dir, file)}: step="${step}" menolak nominal 250 pada ${tag.trim()}`)
      }
    }
  })

  await t.test('order dengan harga 250 tersimpan sebagai 250', async () => {
    const c = await api('/customers', { method: 'POST', token, body: { name: 'Nominal 250', phone: '0899' } })
    const created = await api('/orders', { method: 'POST', token, body: { customer_id: c.json.id, items: [{ qty: 1, unit_price: 250 }] } })
    assert.equal(created.status, 201)
    const detail = await api(`/orders/${created.json.id}`, { token })
    assert.equal(detail.json.items[0].unit_price, 250)
    assert.equal(detail.json.items[0].subtotal, 250)
  })
})

test('edit saldo customer: hanya admin, tercatat di riwayat transaksi', async (t) => {
  const c = await api('/customers', { method: 'POST', token, body: { name: 'QA Edit Saldo', phone: '0814' } })
  const cid = c.json.id

  await t.test('kasir ditolak 403', async () => {
    await api('/users', { method: 'POST', token, body: { username: 'qa-kasir-saldo', name: 'QA Kasir Saldo', password: 'kasir-123', role: 'kasir' } })
    const ktok = (await api('/auth/login', { method: 'POST', body: { username: 'qa-kasir-saldo', password: 'kasir-123' } })).json.token
    const r = await api(`/customers/${cid}/balance`, { method: 'PUT', token: ktok, body: { mode: 'adjust', amount: 1000 } })
    assert.equal(r.status, 403)
  })

  await t.test('admin: mode adjust menambah saldo', async () => {
    const r = await api(`/customers/${cid}/balance`, { method: 'PUT', token, body: { mode: 'adjust', amount: 5000, notes: 'top up manual' } })
    assert.equal(r.status, 200)
    assert.equal(r.json.balance, 5000)
  })

  await t.test('admin: mode set menetapkan nilai pasti', async () => {
    const r = await api(`/customers/${cid}/balance`, { method: 'PUT', token, body: { mode: 'set', amount: 1200 } })
    assert.equal(r.status, 200)
    assert.equal(r.json.balance, 1200)
    const detail = await api(`/customers/${cid}`, { token })
    const adjustments = detail.json.balanceTransactions.filter((b) => b.type === 'adjustment')
    assert.ok(adjustments.length >= 2, `harus ada catatan adjustment, dapat ${adjustments.length}`)
  })

  await t.test('saldo akhir negatif ditolak', async () => {
    const r = await api(`/customers/${cid}/balance`, { method: 'PUT', token, body: { mode: 'adjust', amount: -5000 } })
    assert.equal(r.status, 400)
    assert.equal((await api(`/customers/${cid}`, { token })).json.balance, 1200)
  })

  await t.test('mode tidak dikenal ditolak dan saldo tidak berubah', async () => {
    const r = await api(`/customers/${cid}/balance`, { method: 'PUT', token, body: { mode: 'hapus', amount: 3000 } })
    assert.equal(r.status, 400)
    assert.match(r.json.error, /mode/i)
    assert.equal((await api(`/customers/${cid}`, { token })).json.balance, 1200)
  })

  await t.test('mode set tidak boleh menghasilkan saldo negatif', async () => {
    const r = await api(`/customers/${cid}/balance`, { method: 'PUT', token, body: { mode: 'set', amount: -100 } })
    assert.equal(r.status, 400)
    assert.equal((await api(`/customers/${cid}`, { token })).json.balance, 1200)
  })
})

test('halaman Tentang: isi dapat disimpan admin dan hanya admin', async () => {
  const isi = 'Modern Cut melayani laser cutting kain sejak 2020.'
  const simpan = await api('/settings', { method: 'PUT', token, body: { about_content: isi } })
  assert.equal(simpan.status, 200)
  const baca = await api('/settings', { token })
  assert.equal(baca.json.about_content, isi)

  const kasir = await api('/users', { method: 'POST', token, body: { username: 'qa-kasir-about', name: 'QA Kasir About', password: 'kasir-123', role: 'kasir' } })
  assert.equal(kasir.status, 201)
  const login = await api('/auth/login', { method: 'POST', body: { username: 'qa-kasir-about', password: 'kasir-123' } })
  const tolak = await api('/settings', { method: 'PUT', token: login.json.token, body: { about_content: 'diubah kasir' } })
  assert.equal(tolak.status, 403)
  assert.equal((await api('/settings', { token })).json.about_content, isi)
})

test('halaman layanan: pencarian, urutan, dan pilihan tampilan', async () => {
  const text = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'pages', 'Services.jsx'), 'utf8')
  assert.ok(text.includes('Cari layanan'), 'kolom pencarian layanan harus ada')
  assert.ok(text.includes('Urutkan layanan'), 'pilihan urutan harus ada')
  assert.ok(text.includes("changeView('table')") && text.includes("changeView('card')"), 'toggle kartu/tabel harus ada')
  assert.ok(text.includes("price_desc") && text.includes("name_desc"), 'opsi urutan harga dan nama harus ada')
})

test('login kembali ke halaman yang diminta sebelum masuk', () => {
  const fs = require('node:fs')
  const path = require('node:path')
  const login = fs.readFileSync(path.join(__dirname, '..', 'src', 'pages', 'Login.jsx'), 'utf8')
  const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'App.jsx'), 'utf8')
  assert.ok(app.includes('state={{ from: location.pathname }}'), 'Protected harus menyimpan halaman asal')
  assert.ok(login.includes('useLocation'), 'Login harus membaca halaman asal dari state')
  assert.ok(login.includes('location.state?.from'), 'Login harus memakai halaman asal sebagai tujuan')
  assert.ok(login.includes('navigate(from, { replace: true })'), 'setelah login harus membuka halaman asal, bukan dashboard')
})

test('edit dan hapus pembayaran hanya untuk admin', async (t) => {
  // kasir punya izin payment.write/delete dari role, tetapi bukan admin
  const buat = await api('/users', {
    method: 'POST', token,
    body: { username: 'qa-kasir-pay', name: 'QA Kasir Pay', password: 'kasir-123', role: 'kasir' },
  })
  assert.equal(buat.status, 201)
  const login = await api('/auth/login', { method: 'POST', body: { username: 'qa-kasir-pay', password: 'kasir-123' } })
  const ktok = login.json.token
  assert.equal((await api('/auth/me', { token: ktok })).json.role, 'kasir')

  const c = await api('/customers', { method: 'POST', token, body: { name: 'QA Admin Only', phone: '0813' } })
  const o = await api('/orders', { method: 'POST', token, body: { customer_id: c.json.id, items: [{ qty: 1, unit_price: 500 }] } })
  const pay = await api('/payments', { method: 'POST', token, body: { order_id: o.json.id, amount: 100, method: 'tunai' } })
  assert.equal(pay.status, 201)
  const pid = pay.json.id

  await t.test('kasir: edit ditolak 403', async () => {
    const r = await api(`/payments/${pid}`, { method: 'PUT', token: ktok, body: { amount: 150, method: 'tunai', status: 'belum' } })
    assert.equal(r.status, 403)
  })
  await t.test('kasir: hapus ditolak 403', async () => {
    const r = await api(`/payments/${pid}`, { method: 'DELETE', token: ktok })
    assert.equal(r.status, 403)
  })
  await t.test('kasir: ubah status ditolak 403', async () => {
    const r = await api(`/payments/${pid}/status`, { method: 'PATCH', token: ktok, body: { status: 'diverifikasi' } })
    assert.equal(r.status, 403)
  })
  await t.test('kasir: tetap bisa mencatat pembayaran baru', async () => {
    const r = await api('/payments', { method: 'POST', token: ktok, body: { order_id: o.json.id, amount: 50, method: 'tunai' } })
    assert.equal(r.status, 201)
  })
  await t.test('admin: edit dan hapus tetap jalan', async () => {
    const r = await api(`/payments/${pid}`, { method: 'PUT', token, body: { amount: 150, method: 'tunai', status: 'pending' } })
    assert.equal(r.status, 200)
    const d = await api(`/payments/${pid}`, { method: 'DELETE', token })
    assert.equal(d.status, 200)
  })
  await t.test('tombol edit/hapus hanya dirender untuk admin', async () => {
    const text = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'pages', 'Payments.jsx'), 'utf8')
    assert.ok(text.includes('isAdmin && can(\'payment.write\')'), 'tombol edit harus bergantung pada isAdmin')
    assert.ok(text.includes('isAdmin && can(\'payment.delete\')'), 'tombol hapus harus bergantung pada isAdmin')
  })
})

test('hak akses rinci per pengguna menggantikan izin role', async (t) => {
  const buat = await api('/users', {
    method: 'POST', token,
    body: { username: 'qa-viewer', name: 'QA Viewer', password: 'qa-pass-123', role: 'viewer' },
  })
  assert.equal(buat.status, 201)
  assert.equal(buat.json.permissions, null)

  const login = await api('/auth/login', { method: 'POST', body: { username: 'qa-viewer', password: 'qa-pass-123' } })
  const vtok = login.json.token
  assert.equal((await api('/customers', { method: 'POST', token: vtok, body: { name: 'Ditolak' } })).status, 403)

  const ubah = await api(`/users/${buat.json.id}`, {
    method: 'PUT', token, body: { permissions: ['customer.write', 'report.read'] },
  })
  assert.equal(ubah.status, 200)
  assert.deepEqual([...ubah.json.permissions].sort(), ['customer.write', 'report.read'])
  // izin baru berlaku tanpa login ulang
  assert.equal((await api('/customers', { method: 'POST', token: vtok, body: { name: 'Diizinkan' } })).status, 201)

  const balik = await api(`/users/${buat.json.id}`, { method: 'PUT', token, body: { permissions: null } })
  assert.equal(balik.status, 200)
  assert.equal(balik.json.permissions, null)
  assert.equal((await api('/customers', { method: 'POST', token: vtok, body: { name: 'Ditolak lagi' } })).status, 403)

  await t.test('izin tidak dikenal diabaikan', async () => {
    const r = await api(`/users/${buat.json.id}`, { method: 'PUT', token, body: { permissions: ['customer.write', 'bukan.izin'] } })
    assert.deepEqual(r.json.permissions, ['customer.write'])
  })
})

test('logout semua perangkat mengakhiri token lama', async () => {
  const login = await api('/auth/login', { method: 'POST', body: { username: 'qa-viewer', password: 'qa-pass-123' } })
  const t1 = login.json.token
  assert.equal((await api('/auth/me', { token: t1 })).status, 200)
  assert.equal((await api('/auth/logout-all', { method: 'POST', token: t1 })).status, 200)
  assert.equal((await api('/auth/me', { token: t1 })).status, 401)

  const login2 = await api('/auth/login', { method: 'POST', body: { username: 'qa-viewer', password: 'qa-pass-123' } })
  assert.equal((await api('/auth/me', { token: login2.json.token })).status, 200)
})

test('riwayat login tercatat, non-admin hanya melihat miliknya', async () => {
  const admin = await api('/security/login-logs', { token })
  assert.equal(admin.status, 200)
  assert.ok(admin.json.some((l) => l.action === 'login'))
  assert.ok(admin.json.some((l) => l.action === 'login_failed' || l.action === 'logout_all'))

  const login = await api('/auth/login', { method: 'POST', body: { username: 'qa-viewer', password: 'qa-pass-123' } })
  const own = await api('/security/login-logs', { token: login.json.token })
  assert.equal(own.status, 200)
  assert.ok(own.json.length > 0)
  assert.ok(own.json.every((l) => l.actor_name === 'QA Viewer'))
})

test('audit bersifat hanya-baca', async () => {
  const list = await api('/audit', { token })
  assert.equal(list.status, 200)
  assert.equal(list.json.read_only, true)
  assert.equal((await api('/audit', { method: 'PUT', token, body: { summary: 'diubah' } })).status, 405)
  assert.equal((await api('/audit', { method: 'DELETE', token })).status, 405)
})

test('piutang berumur dan layanan terlaris tersedia', async () => {
  const list = await api('/customers', { token })
  assert.equal(list.status, 200)
  assert.ok(list.json.every((c) => 'debt_age_days' in c && 'debt_since' in c))
  assert.equal((await api('/customers?overdue=30', { token })).status, 200)

  const perf = await api('/production/performance', { token })
  assert.equal(perf.status, 200)
  assert.ok(Array.isArray(perf.json.topServices))
})

test('jadwal produksi harian memuat order pada tanggal dibuat walau tanpa deadline', async () => {
  const c = await api('/customers', { method: 'POST', token, body: { name: 'QA Jadwal', phone: '0811' } })
  assert.equal(c.status, 201)
  const order = await api('/orders', { method: 'POST', token, body: { customer_id: c.json.id, items: [{ qty: 1, unit_price: 25000, unit: 'meter' }] } })
  assert.equal(order.status, 201)

  const today = new Date().toISOString().slice(0, 10)
  const hariIni = await api(`/production?date=${today}`, { token })
  assert.equal(hariIni.status, 200)
  assert.ok(hariIni.json.some((o) => o.id === order.json.id), 'order tanpa deadline harus muncul di jadwal tanggal dibuat')

  const hariLain = await api('/production?date=2020-01-01', { token })
  assert.equal(hariLain.status, 200)
  assert.ok(!hariLain.json.some((o) => o.id === order.json.id), 'order tidak boleh muncul di tanggal lain')

  const terjadwal = await api('/orders', { method: 'POST', token, body: { customer_id: c.json.id, production_date: '2030-05-04', items: [{ qty: 1, unit_price: 1000 }] } })
  assert.equal(terjadwal.status, 201)
  const padaTanggalProduksi = await api('/production?date=2030-05-04', { token })
  assert.ok(padaTanggalProduksi.json.some((o) => o.id === terjadwal.json.id), 'order dengan tanggal produksi harus muncul di tanggal itu')
})

test('server produksi menolak jalan tanpa JWT_SECRET', () => {
  const { spawnSync } = require('node:child_process')
  const path = require('node:path')
  const { dbPath } = freshDb()
  const env = { ...process.env, NODE_ENV: 'production', DB_PATH: dbPath, PORT: '3212' }
  delete env.JWT_SECRET
  const r = spawnSync(process.execPath, ['server/index.js'], {
    cwd: path.resolve(__dirname, '..'), env, encoding: 'utf8', timeout: 20000,
  })
  assert.notEqual(r.status, 0, 'server harus gagal start tanpa JWT_SECRET')
  assert.match(r.stderr + r.stdout, /JWT_SECRET/)
})

// Sengaja di akhir: pemulihan menimpa isi database dan mengakhiri semua sesi.
test('pemulihan database dari backup', async () => {
  const cadangan = await api('/backup', { method: 'POST', token })
  assert.equal(cadangan.status, 201)
  const file = cadangan.json.file

  const setelah = await api('/customers', { method: 'POST', token, body: { name: 'Setelah backup' } })
  assert.equal(setelah.status, 201)

  const salah = await api(`/backup/${file}/restore`, { method: 'POST', token, body: { confirm: 'salah' } })
  assert.equal(salah.status, 400)

  const asing = await api('/backup/%2E%2E%2Fpackage.json/restore', { method: 'POST', token, body: { confirm: 'PULIHKAN' } })
  assert.equal(asing.status, 400)

  const ok = await api(`/backup/${file}/restore`, { method: 'POST', token, body: { confirm: 'PULIHKAN' } })
  assert.equal(ok.status, 200)
  assert.equal(ok.json.restored, file)
  assert.ok(ok.json.safety)

  // semua sesi lama tidak berlaku
  assert.equal((await api('/customers', { token })).status, 401)

  const login = await api('/auth/login', { method: 'POST', body: { username: ADMIN.username, password: ADMIN.password } })
  assert.equal(login.status, 200)
  const hasil = await api('/customers?q=Setelah backup', { token: login.json.token })
  assert.equal(hasil.json.length, 0, 'customer setelah backup harus hilang')
})


test('pengaturan notifikasi Telegram hanya untuk admin dan token disembunyikan', async () => {
  const loginAdmin = await api('/auth/login', { method: 'POST', body: { username: ADMIN.username, password: ADMIN.password } })
  const { token } = loginAdmin.json
  const tokenBot = '123456789:' + 'A'.repeat(30)

  const salahToken = await api('/settings', { method: 'PUT', token, body: { telegram_bot_token: 'bukan-token' } })
  assert.equal(salahToken.status, 400)
  const salahChat = await api('/settings', { method: 'PUT', token, body: { telegram_chat_id: 'chat salah!' } })
  assert.equal(salahChat.status, 400)

  const simpan = await api('/settings', {
    method: 'PUT', token,
    body: { telegram_enabled: true, telegram_bot_token: tokenBot, telegram_chat_id: '-1001234567890' },
  })
  assert.equal(simpan.status, 200)
  assert.equal(simpan.json.telegram_enabled, '1')
  assert.equal(simpan.json.telegram_bot_token, tokenBot)

  const adminSettings = await api('/settings', { token })
  assert.equal(adminSettings.json.telegram_bot_token, tokenBot)

  const uname = 'qa-viewer-telegram'
  await api('/users', { method: 'POST', token, body: { username: uname, password: 'viewer-123', name: 'QA Viewer Telegram', role: 'viewer' } })
  const vtok = (await api('/auth/login', { method: 'POST', body: { username: uname, password: 'viewer-123' } })).json.token
  const viewerSettings = await api('/settings', { token: vtok })
  assert.equal(viewerSettings.status, 200)
  assert.equal(viewerSettings.json.telegram_bot_token, '')
  assert.equal(viewerSettings.json.telegram_token_set, true)
  const ubah = await api('/settings', { method: 'PUT', token: vtok, body: { telegram_enabled: false } })
  assert.equal(ubah.status, 403)
  const kirim = await api('/settings/telegram/test', { method: 'POST', token: vtok, body: { token: tokenBot, chat_id: '-1001234567890' } })
  assert.equal(kirim.status, 403)
})

test('notifikasi push: langganan, validasi, dan pengaturan admin', async () => {
  const loginAdmin = await api('/auth/login', { method: 'POST', body: { username: ADMIN.username, password: ADMIN.password } })
  const atok = loginAdmin.json.token

  assert.equal((await api('/push/key')).status, 401)
  assert.equal((await api('/push/status')).status, 401)

  const key = await api('/push/key', { token: atok })
  assert.equal(key.status, 200)
  assert.equal(typeof key.json.publicKey, 'string')
  assert.ok(key.json.publicKey.length > 60)
  assert.equal(key.json.enabled, true)

  const good = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
    keys: { p256dh: 'B'.repeat(87), auth: 'C'.repeat(22) },
  }
  const http = await api('/push/subscribe', { method: 'POST', token: atok, body: { ...good, endpoint: 'http://fcm.googleapis.com/x' } })
  assert.equal(http.status, 400)
  const unknown = await api('/push/subscribe', { method: 'POST', token: atok, body: { ...good, endpoint: 'https://evil.example.com/push' } })
  assert.equal(unknown.status, 400)
  const badKeys = await api('/push/subscribe', { method: 'POST', token: atok, body: { ...good, keys: { p256dh: 'x', auth: 'y' } } })
  assert.equal(badKeys.status, 400)

  const sub1 = await api('/push/subscribe', { method: 'POST', token: atok, body: good })
  assert.equal(sub1.status, 201)
  assert.equal(sub1.json.devices, 1)
  const again = await api('/push/subscribe', { method: 'POST', token: atok, body: good })
  assert.equal(again.json.devices, 1, 'endpoint yang sama tidak boleh dihitung dua kali')

  const good2 = { ...good, endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/abc' }
  assert.equal((await api('/push/subscribe', { method: 'POST', token: atok, body: good2 })).json.devices, 2)

  // pengguna lain tidak bisa menghapus langganan milik admin
  const uname = 'qa-viewer-push'
  await api('/users', { method: 'POST', token: atok, body: { username: uname, password: 'viewer-123', name: 'QA Viewer Push', role: 'viewer' } })
  const vtok = (await api('/auth/login', { method: 'POST', body: { username: uname, password: 'viewer-123' } })).json.token
  const vDel = await api('/push/unsubscribe', { method: 'POST', token: vtok, body: { endpoint: good.endpoint } })
  assert.equal(vDel.status, 200)
  assert.equal(vDel.json.devices, 0)
  const adminStatus = await api('/push/status', { token: atok })
  assert.equal(adminStatus.json.devices, 2)

  const vTest = await api('/push/test', { method: 'POST', token: vtok })
  assert.equal(vTest.status, 400, 'tanpa perangkat terdaftar, tes push ditolak')

  const del = await api('/push/unsubscribe', { method: 'POST', token: atok, body: { endpoint: good2.endpoint } })
  assert.equal(del.json.devices, 1)

  // kunci VAPID privat tidak boleh bocor ke klien, bahkan admin
  const settings = await api('/settings', { token: atok })
  assert.equal(settings.json.vapid_private_key, undefined)
  assert.equal(settings.json.vapid_public_key, undefined)
  assert.equal(settings.json.push_devices, 1)

  // non-admin tidak bisa mengubah pengaturan push
  assert.equal((await api('/settings', { method: 'PUT', token: vtok, body: { push_enabled: false } })).status, 403)

  // admin menonaktifkan push -> tes ditolak, lalu aktifkan lagi
  const off = await api('/settings', { method: 'PUT', token: atok, body: { push_enabled: false } })
  assert.equal(off.status, 200)
  assert.equal(off.json.push_enabled, '0')
  const keyOff = await api('/push/key', { token: atok })
  assert.equal(keyOff.json.enabled, false)
  const testOff = await api('/push/test', { method: 'POST', token: atok })
  assert.equal(testOff.status, 400)
  const on = await api('/settings', { method: 'PUT', token: atok, body: { push_enabled: true } })
  assert.equal(on.json.push_enabled, '1')
  assert.equal((await api('/push/key', { token: atok })).json.enabled, true)

  // bersihkan langganan admin agar tes lain tidak mengirim push
  await api('/push/unsubscribe', { method: 'POST', token: atok, body: { endpoint: good.endpoint } })
})

test('filter halaman customer: kontrol tersedia dan data API mendukung semua filter', async (t) => {
  const fs = require('node:fs')
  const path = require('node:path')

  await t.test('halaman Customer punya kontrol pencarian, status, piutang, saldo, urutan, dan reset', () => {
    const text = fs.readFileSync(path.join(__dirname, '..', 'src', 'pages', 'Customers.jsx'), 'utf8')
    for (const id of ['customer-search', 'customer-status', 'customer-debt', 'customer-balance', 'customer-sort']) {
      assert.ok(text.includes(`id="${id}"`), `kontrol filter ${id} tidak ditemukan`)
      assert.ok(text.includes(`htmlFor="${id}"`), `label untuk ${id} tidak terhubung`)
    }
    assert.ok(text.includes("filters.debt === '30'"), 'filter piutang > 30 hari tidak ada')
    assert.ok(text.includes('shown.map'), 'daftar customer belum memakai hasil filter')
    assert.ok(text.includes('Reset filter'), 'tombol reset filter tidak ada')
  })

  await t.test('daftar customer menyertakan field yang dipakai filter', async () => {
    const login = await api('/auth/login', { method: 'POST', body: ADMIN })
    const res = await api('/customers', { token: login.json.token })
    assert.equal(res.status, 200)
    for (const row of res.json) {
      for (const key of ['active', 'debt', 'debt_age_days', 'balance', 'order_count']) {
        assert.ok(key in row, `field ${key} tidak ada pada data customer`)
      }
    }
  })
})

test('pulihkan dari file .db unggahan: data kembali, pengguna dan pengaturan tetap', async () => {
  const loginAwal = await api('/auth/login', { method: 'POST', body: { username: ADMIN.username, password: ADMIN.password } })
  assert.equal(loginAwal.status, 200)
  token = loginAwal.json.token
  const made = await api('/backup', { method: 'POST', token })
  assert.equal(made.status, 201)
  const dl = await fetch(`${srv.base}/backup/${made.json.file}/download`, { headers: { Authorization: `Bearer ${token}` } })
  assert.equal(dl.status, 200)
  const backupBytes = Buffer.from(await dl.arrayBuffer())

  // Ubah data setelah backup: pengaturan dan customer baru.
  const setRes = await api('/settings', { method: 'PUT', token, body: { business_name: 'Usaha Setelah Backup' } })
  assert.equal(setRes.status, 200)
  const cust = await api('/customers', { method: 'POST', token, body: { name: 'Customer Pasca Backup' } })
  assert.equal(cust.status, 201)

  // File bukan database ditolak tanpa mengubah data.
  const bad = new FormData()
  bad.append('file', new Blob(['bukan sqlite']), 'rusak.db')
  bad.append('confirm', 'PULIHKAN')
  const badRes = await fetch(`${srv.base}/backup/restore-upload`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: bad })
  assert.equal(badRes.status, 400)
  assert.equal((await api('/customers', { token })).json.some((c) => c.name === 'Customer Pasca Backup'), true)

  // Konfirmasi salah ditolak.
  const wrong = new FormData()
  wrong.append('file', new Blob([backupBytes]), 'backup-pc.db')
  wrong.append('confirm', 'ya')
  const wrongRes = await fetch(`${srv.base}/backup/restore-upload`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: wrong })
  assert.equal(wrongRes.status, 400)

  // Unggah file backup; customer pasca backup hilang, pengaturan & password tetap.
  const fd = new FormData()
  fd.append('file', new Blob([backupBytes]), 'backup-pc.db')
  fd.append('confirm', 'PULIHKAN')
  const res = await fetch(`${srv.base}/backup/restore-upload`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd })
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.restored, 'backup-pc.db')
  assert.equal(body.reauth, false)

  const customers = await api('/customers', { token })
  assert.equal(customers.status, 200, 'sesi admin tetap berlaku setelah pemulihan')
  assert.equal(customers.json.some((c) => c.name === 'Customer Pasca Backup'), false)

  const login = await api('/auth/login', { method: 'POST', body: { username: ADMIN.username, password: ADMIN.password } })
  assert.equal(login.status, 200, 'password admin tidak berubah')
  const settings = await api('/settings', { token })
  assert.equal(settings.json.business_name, 'Usaha Setelah Backup', 'pengaturan tidak tertimpa backup')

  // Non-admin tidak boleh memakai endpoint unggah.
  const users = await api('/users', { method: 'POST', token, body: { username: 'qaop', password: 'qa-op-123', name: 'Operator QA', role: 'operator' } })
  assert.ok([200, 201].includes(users.status))
  const opLogin = await api('/auth/login', { method: 'POST', body: { username: 'qaop', password: 'qa-op-123' } })
  const opFd = new FormData()
  opFd.append('file', new Blob([backupBytes]), 'backup-pc.db')
  opFd.append('confirm', 'PULIHKAN')
  const opRes = await fetch(`${srv.base}/backup/restore-upload`, { method: 'POST', headers: { Authorization: `Bearer ${opLogin.json.token}` }, body: opFd })
  assert.equal(opRes.status, 403)
})

test('halaman piutang: API mengembalikan order belum lunas, umur, dan ringkasan', async () => {
  const login = await api('/auth/login', { method: 'POST', body: { username: ADMIN.username, password: ADMIN.password } })
  assert.equal(login.status, 200)
  const t = login.json.token
  const res = await api('/receivables', { token: t })
  assert.equal(res.status, 200)
  assert.ok(Array.isArray(res.json.rows) && Array.isArray(res.json.customers))
  for (const r of res.json.rows) {
    assert.ok(r.due > 0, 'hanya order dengan sisa tagihan')
    assert.equal(r.due, r.total - r.paid)
    assert.ok(['d0_30', 'd31_60', 'd61_90', 'd90'].includes(r.bucket))
    assert.ok(r.age_days >= 0)
  }
  const sumBucket = Object.values(res.json.aging).reduce((a, b) => a + b, 0)
  assert.equal(sumBucket, res.json.summary.total)
  assert.equal(res.json.summary.total, res.json.rows.reduce((s, r) => s + r.due, 0))
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'src', 'pages', 'Receivables.jsx'), 'utf8')
  assert.match(src, /title="Piutang"/)
  assert.match(src, /Umur piutang/)
  assert.match(src, /Cari piutang/)
})
