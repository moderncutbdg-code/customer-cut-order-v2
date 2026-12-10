const bcrypt = require('bcryptjs')

const DESIGNS = [
  'Bunga Matahari', 'Monogram Inisial', 'Daun Tropis', 'Motif Batik Parang', 'Kupu-kupu Laser',
  'Nama Custom', 'Bintang Geometris', 'Pita Kado', 'Motif Daun Monstera', 'Kaligrafi Arab',
  'Logo Komunitas', 'Pola Grid Minimalis', 'Motif Awan', 'Bunga Mawar', 'Siluet Kucing',
]
const MATERIALS = ['Katun Toyobo', 'Satin Silk', 'Diamond Crinkle', 'Ceruty Babydoll', 'Voal Premium', 'Linen', 'Sifon']
const CUSTOMERS = [
  ['Ayu Craft', '081234567801', 'Jl. Merdeka No. 12, Bandung'],
  ['Batik Sekar', '081234567802', 'Jl. Diponegoro 45, Solo'],
  ['Hijab Nabila', '081234567803', 'Jl. Pahlawan 8, Surabaya'],
  ['Toko Kain Murah', '081234567804', 'Pasar Tanah Abang Blok A, Jakarta'],
  ['Dewi Konveksi', '081234567805', 'Jl. Cendrawasih 21, Yogyakarta'],
  ['Koperasi Bina Karya', '081234567806', 'Jl. Industri Raya 3, Tangerang'],
  ['Rumah Bordir Sari', '081234567807', 'Jl. Kartini 17, Semarang'],
  ['UMKM Kriya Nusantara', '081234567808', 'Jl. Raya Ubud 9, Bali'],
  ['Butik Zahra', '081234567809', 'Jl. Sudirman 200, Makassar'],
  ['Sanggar Tari Lestari', '081234567810', 'Jl. Gajah Mada 77, Malang'],
]
const SERVICES = [
  ['Potong Pola per Meter', 'meter', 15000],
  ['Potong Satuan', 'pcs', 5000],
  ['Laser Cutting per cm²', 'cm2', 350],
  ['Potong Lusinan', 'lusin', 48000],
  ['Potong Kodian', 'kodi', 90000],
  ['Burning Tepi', 'meter', 12000],
  ['Jahit Tepi', 'meter', 18000],
  ['Bahan Kain Katun', 'meter', 45000],
]
const EXPENSE_CATEGORIES = ['Bahan Baku', 'Listrik & Gas', 'Gaji Operator', 'Perawatan Mesin', 'Transportasi', 'Sewa Tempat', 'Operasional']

function mulberry32(a) {
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function iso(d) {
  return d.toISOString().slice(0, 19).replace('T', ' ')
}

function applyBusinessSettings(db, business = {}) {
  const defaults = {
    business_name: '',
    business_address: '',
    business_phone: '',
    business_email: '',
    receipt_footer: 'Terima kasih atas kepercayaan Anda.',
    monthly_target: '40',
    logo: '',
  }
  const upsert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
  for (const [key, def] of Object.entries(defaults)) {
    upsert.run(key, String(business[key] ?? def))
  }
}

// Instalasi bersih: hanya akun admin pertama, profil usaha, dan (opsional) daftar layanan awal.
// Tidak ada customer, order, pembayaran, atau data contoh.
function seedClean(db, { admin, business = {}, services = false } = {}) {
  if (!admin || !admin.username || !admin.password) {
    throw new Error('Username dan password admin wajib diisi.')
  }
  const run = db.transaction(() => {
    if (db.prepare('SELECT COUNT(*) AS c FROM users').get().c > 0) {
      const err = new Error('Instalasi sudah pernah dijalankan.')
      err.status = 409
      throw err
    }
    const hash = bcrypt.hashSync(admin.password, 10)
    const info = db
      .prepare('INSERT INTO users (username, name, password_hash, role, active) VALUES (?, ?, ?, ?, 1)')
      .run(admin.username, admin.name || admin.username, hash, 'admin')
    applyBusinessSettings(db, business)
    const addService = db.prepare('INSERT INTO services (name, unit, price, active) VALUES (?, ?, ?, 1)')
    let serviceCount = 0
    if (services) {
      for (const [name, unit, price] of SERVICES) {
        addService.run(name, unit, price)
        serviceCount += 1
      }
    }
    return { userId: Number(info.lastInsertRowid), serviceCount }
  })
  return run()
}

function seed(db, options = {}) {
  if (options.clean) return seedClean(db, options)
  const rnd = mulberry32(20260217)
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)]
  const int = (min, max) => Math.floor(rnd() * (max - min + 1)) + min

  const insertUser = db.prepare(
    'INSERT INTO users (username, name, password_hash, role, active) VALUES (?, ?, ?, ?, 1)'
  )
  const users = [
    ['admin', 'Andi Pratama', 'admin123', 'admin'],
    ['supervisor', 'Siti Rahma', 'supervisor123', 'supervisor'],
    ['kasir', 'Budi Santoso', 'kasir123', 'kasir'],
    ['operator', 'Eko Wijaya', 'operator123', 'operator'],
    ['operator2', 'Rina Lestari', 'operator123', 'operator'],
    ['viewer', 'Dewi Anggraini', 'viewer123', 'viewer'],
    ['staff', 'Agus Salim', 'staff123', 'staff'],
  ]
  const userIds = {}
  for (const [username, name, pass, role] of users) {
    const info = insertUser.run(username, name, bcrypt.hashSync(pass, 10), role)
    userIds[username] = info.lastInsertRowid
  }
  const operators = [userIds.operator, userIds.operator2]
  const cashiers = [userIds.admin, userIds.supervisor, userIds.kasir]

  const insertCustomer = db.prepare(
    'INSERT INTO customers (code, name, phone, address, notes, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
  const customerIds = []
  CUSTOMERS.forEach(([name, phone, address], i) => {
    const createdAt = iso(new Date(Date.now() - (200 - i * 8) * 86400000))
    const info = insertCustomer.run(
      `CUST-${String(i + 1).padStart(4, '0')}`,
      name,
      phone,
      address,
      i === 3 ? 'Pelanggan langganan, minta nota setiap bulan.' : '',
      i === 9 ? 0 : 1,
      createdAt
    )
    customerIds.push(info.lastInsertRowid)
  })

  const insertService = db.prepare('INSERT INTO services (name, unit, price, active) VALUES (?, ?, ?, 1)')
  const serviceRows = SERVICES.map(([name, unit, price]) => {
    const info = insertService.run(name, unit, price)
    return { id: info.lastInsertRowid, unit, price }
  })

  const insertOrder = db.prepare(`
    INSERT INTO orders (order_no, customer_id, design, material, status, priority, discount, deadline,
      production_date, operator_id, production_notes, notes, created_by, created_at, updated_at, completed_at)
    VALUES (@order_no, @customer_id, @design, @material, @status, @priority, @discount, @deadline,
      @production_date, @operator_id, @production_notes, @notes, @created_by, @created_at, @updated_at, @completed_at)
  `)
  const insertItem = db.prepare(`
    INSERT INTO order_items (order_id, service_id, design, description, qty, unit, unit_price, subtotal)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const insertPayment = db.prepare(`
    INSERT INTO payments (code, batch_ref, order_id, customer_id, amount, method, reference, status,
      notes, paid_at, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const insertExpense = db.prepare(`
    INSERT INTO expenses (description, category, amount, method, order_id, spent_at, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)

  const now = Date.now()
  let counter = 0
  let receiptCounter = 0
  const totalOrders = []

  // 6 months of history plus some upcoming deadlines
  for (let d = 185; d >= -6; d -= 1) {
    const ordersToday = rnd() < 0.35 ? int(1, 2) : 0
    for (let k = 0; k < ordersToday; k++) {
      counter += 1
      const created = new Date(now - d * 86400000)
      created.setHours(int(8, 17), int(0, 59), 0, 0)
      const customerId = pick(customerIds)
      const isFuture = d < 0
      let status
      if (isFuture) status = 'baru'
      else if (d <= 4) status = pick(['baru', 'proses', 'proses', 'selesai'])
      else if (d <= 12) status = pick(['proses', 'selesai', 'selesai'])
      else status = rnd() < 0.05 ? 'dibatalkan' : 'selesai'
      const priority = pick(['normal', 'normal', 'normal', 'tinggi', 'rendah'])
      const design = pick(DESIGNS)
      const deadline = new Date(created.getTime() + int(3, 14) * 86400000)
      const completed = status === 'selesai' ? new Date(created.getTime() + int(1, 9) * 86400000) : null
      const operatorId = status === 'baru' && isFuture ? null : pick(operators)
      const createdBy = pick(cashiers)

      const info = insertOrder.run({
        order_no: `ORD-${created.getFullYear()}-${String(counter).padStart(4, '0')}`,
        customer_id: customerId,
        design,
        material: pick(MATERIALS),
        status,
        priority,
        discount: rnd() < 0.2 ? int(1, 5) * 5000 : 0,
        deadline: iso(deadline),
        production_date: iso(created),
        operator_id: operatorId,
        production_notes: status === 'proses' ? 'Menunggu pengecekan hasil potong.' : '',
        notes: rnd() < 0.25 ? 'Minta packing rapi untuk pengiriman.' : '',
        created_by: createdBy,
        created_at: iso(created),
        updated_at: iso(created),
        completed_at: completed ? iso(completed) : null,
      })
      const orderId = info.lastInsertRowid

      let total = 0
      const itemCount = int(1, 3)
      const used = new Set()
      for (let i = 0; i < itemCount; i++) {
        const svc = pick(serviceRows)
        if (used.has(svc.id)) continue
        used.add(svc.id)
        const qty = svc.unit === 'cm2' ? int(200, 1200) : svc.unit === 'pcs' ? int(5, 40) : int(1, 6)
        const price = Math.round((svc.price * int(90, 110)) / 100 / 500) * 500
        const subtotal = qty * price
        total += subtotal
        insertItem.run(orderId, svc.id, design, '', qty, svc.unit, price, subtotal)
      }
      totalOrders.push({ id: orderId, customerId, total, created, status, completed })
    }
  }

  function finishSeed() {
    // Payments
    for (const o of totalOrders) {
      if (o.status === 'dibatalkan') continue
      const roll = rnd()
      const createdStr = iso(o.created)
      if (roll < 0.62) {
        receiptCounter += 1
        insertPayment.run(
          `KWT-${String(receiptCounter).padStart(5, '0')}`,
          null,
          o.id,
          o.customerId,
          o.total,
          pick(['tunai', 'transfer', 'qris']),
          roll < 0.2 ? `TRX${int(100000, 999999)}` : null,
          'diverifikasi',
          '',
          createdStr,
          pick(cashiers),
          createdStr
        )
      } else if (roll < 0.86) {
        receiptCounter += 1
        insertPayment.run(
          `KWT-${String(receiptCounter).padStart(5, '0')}`,
          null,
          o.id,
          o.customerId,
          Math.round((o.total * 0.5) / 500) * 500,
          pick(['transfer', 'qris']),
          `TRX${int(100000, 999999)}`,
          rnd() < 0.1 ? 'pending' : 'diverifikasi',
          'DP 50%',
          createdStr,
          pick(cashiers),
          createdStr
        )
      }
    }
    // Expenses per month
    for (let m = 0; m < 7; m++) {
      const base = new Date(now)
      base.setMonth(base.getMonth() - m)
      for (let i = 0; i < int(5, 9); i++) {
        const day = int(1, 26)
        const dt = new Date(base.getFullYear(), base.getMonth(), day, int(9, 18), 0, 0)
        if (dt.getTime() > now) continue
        const category = pick(EXPENSE_CATEGORIES)
        const amount =
          category === 'Gaji Operator' ? 2500000 + int(0, 4) * 100000
            : category === 'Sewa Tempat' ? 1800000
              : category === 'Bahan Baku' ? int(20, 60) * 50000
                : int(5, 40) * 25000
        insertExpense.run(
          `${category} — ${base.toLocaleString('id-ID', { month: 'long' })}`,
          category,
          amount,
          pick(['tunai', 'transfer']),
          null,
          iso(dt),
          userIds.admin
        )
      }
    }
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('business_name', 'LaserCut Studio')
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
      'business_address',
      'Jl. Kreatif No. 21, Ruko Blok B, Bandung 40123'
    )
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('business_phone', '0812-3456-7890')
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('business_email', 'halo@lasercut.studio')
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(
      'receipt_footer',
      'Terima kasih atas kepercayaan Anda. Barang yang sudah dipotong tidak dapat dikembalikan.'
    )
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('logo', '')
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('monthly_target', '40')
  }

  finishSeed()
}

if (require.main === module) {
  const db = require('./db')
  console.log('Seed selesai. Login: admin / admin123')
  db.close()
}

module.exports = { seed, seedClean, applyBusinessSettings }
