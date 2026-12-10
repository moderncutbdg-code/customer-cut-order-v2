const test = require('node:test')
const assert = require('node:assert/strict')
const { freshDb, startServer, client } = require('./helpers')

// Database kosong sama sekali: jalur pemasangan pertama kali.
let srv, api

test.before(async () => {
  const { dbPath } = freshDb()
  srv = await startServer({ dbPath, port: 3211 })
  api = client(srv.base)
})

test.after(() => srv?.stop())

test('database kosong: aplikasi belum terpasang dan API tetap terkunci', async () => {
  const status = await api('/setup/status')
  assert.equal(status.status, 200)
  assert.equal(status.json.installed, false)
  assert.equal((await api('/orders')).status, 401)
})

test('pemasangan pertama: validasi, akun admin, layanan awal', async (t) => {
  const pendek = await api('/setup', { method: 'POST', body: { business: { name: 'X' }, admin: { username: 'ab', name: 'A', password: 'short' } } })
  assert.equal(pendek.status, 400)
  assert.ok(pendek.json.error)

  const ok = await api('/setup', { method: 'POST', body: { business: { name: 'QA Laser Baru' }, admin: { username: 'owner', name: 'Pemilik', password: 'rahasia-123' }, services: true } })
  assert.ok([200, 201].includes(ok.status))
  assert.ok(ok.json.token)

  await t.test('status berubah jadi terpasang', async () => {
    assert.equal((await api('/setup/status')).json.installed, true)
  })

  await t.test('pemasangan kedua ditolak 409', async () => {
    const kedua = await api('/setup', { method: 'POST', body: { business: { name: 'Lagi' }, admin: { username: 'dua', name: 'Dua', password: 'rahasia-123' } } })
    assert.equal(kedua.status, 409)
  })

  await t.test('admin baru bisa masuk dan aplikasi siap dipakai', async () => {
    const masuk = await api('/auth/login', { method: 'POST', body: { username: 'owner', password: 'rahasia-123' } })
    assert.equal(masuk.status, 200)
    const token = masuk.json.token
    const layanan = await api('/services', { token })
    assert.equal(layanan.status, 200)
    assert.equal(layanan.json.length, 8)
    assert.equal((await api('/dashboard', { token })).status, 200)
  })
})
