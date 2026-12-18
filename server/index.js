const express = require('express')
const cors = require('cors')
const path = require('path')
const fs = require('fs')

const db = require('./db')
const { authRequired } = require('./auth')
const { ensureDailyBackup } = require('./routes/admin')

const app = express()
const PORT = Number(process.env.PORT) || 3000

app.use(cors())
app.use(express.json({ limit: '2mb' }))

app.get('/api/health', (req, res) => {
  res.json({ ok: true, time: new Date().toISOString(), version: '1.0.0' })
})

app.use('/api/setup', require('./routes/setup'))
app.use('/api/auth', require('./routes/auth'))
app.use('/api/business', require('./routes/admin').publicRouter)
app.use('/api/customers', authRequired, require('./routes/customers'))
app.use('/api/services', authRequired, require('./routes/services'))
const orders = require('./routes/orders')
app.use('/api/orders', authRequired, orders.router)
app.use('/api/attachments', authRequired, orders.attachmentsRouter)
app.use('/api/payments', authRequired, require('./routes/payments'))
app.use('/api/expenses', authRequired, require('./routes/expenses'))
app.use('/api/dashboard', authRequired, require('./routes/dashboard'))
app.use('/api/production', authRequired, require('./routes/production'))
app.use('/api/reports', authRequired, require('./routes/reports'))
app.use('/api/receivables', authRequired, require('./routes/receivables'))
app.use('/api/security', authRequired, require('./routes/security'))
app.use('/api/push', authRequired, require('./routes/push'))
app.use('/api', authRequired, require('./routes/admin').router)

// Serve frontend build when it exists
const dist = path.join(__dirname, '..', 'dist')
if (fs.existsSync(dist)) {
  app.use(express.static(dist))
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next()
    res.sendFile(path.join(dist, 'index.html'))
  })
}

app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }))

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && (err.code === 'LIMIT_FILE_SIZE')) {
    return res.status(400).json({ error: 'Ukuran file maksimal 5 MB.' })
  }
  if (err && err.message && /Hanya gambar/.test(err.message)) {
    return res.status(400).json({ error: err.message })
  }
  console.error(err)
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Terjadi kesalahan pada server.' })
})

ensureDailyBackup()

app.listen(PORT, () => {
  console.log(`LaserCut Manager berjalan di http://localhost:${PORT}`)
  console.log(`Database: ${path.join(__dirname, 'data', 'app.db')}`)
})
