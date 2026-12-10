const express = require('express')
const db = require('../db')
const { requirePerm } = require('../auth')
const { logActivity } = require('../helpers')

const router = express.Router()
const UNITS = ['meter', 'pcs', 'cm2', 'lusin', 'kodi']

router.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM services ORDER BY active DESC, name COLLATE NOCASE').all()
  res.json(rows)
})

router.post('/', requirePerm('service.write'), (req, res) => {
  const { name, unit, price, active } = req.body
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Nama layanan wajib diisi.' })
  if (!UNITS.includes(unit)) return res.status(400).json({ error: 'Satuan tidak valid.' })
  const p = Math.round(Number(price))
  if (!Number.isFinite(p) || p < 0) return res.status(400).json({ error: 'Harga tidak valid.' })
  const info = db
    .prepare('INSERT INTO services (name, unit, price, active) VALUES (?, ?, ?, ?)')
    .run(String(name).trim(), unit, p, active === 0 ? 0 : 1)
  const row = db.prepare('SELECT * FROM services WHERE id = ?').get(info.lastInsertRowid)
  logActivity(req.user, 'create', 'service', row.id, `Menambah layanan ${row.name}`, null, row)
  res.status(201).json(row)
})

router.put('/:id', requirePerm('service.write'), (req, res) => {
  const before = db.prepare('SELECT * FROM services WHERE id = ?').get(req.params.id)
  if (!before) return res.status(404).json({ error: 'Layanan tidak ditemukan.' })
  const { name, unit, price, active } = req.body
  const p = Math.round(Number(price))
  if (!UNITS.includes(unit)) return res.status(400).json({ error: 'Satuan tidak valid.' })
  if (!Number.isFinite(p) || p < 0) return res.status(400).json({ error: 'Harga tidak valid.' })
  db.prepare('UPDATE services SET name = ?, unit = ?, price = ?, active = ? WHERE id = ?').run(
    String(name || before.name).trim(), unit, p, active === 0 ? 0 : 1, before.id
  )
  const after = db.prepare('SELECT * FROM services WHERE id = ?').get(before.id)
  logActivity(req.user, 'update', 'service', after.id, `Mengubah layanan ${after.name}`, before, after)
  res.json(after)
})

module.exports = router
