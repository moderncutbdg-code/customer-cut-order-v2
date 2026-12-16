const express = require('express')
const db = require('../db')
const push = require('../push')
const { logActivity } = require('../helpers')

const router = express.Router()

router.get('/key', (req, res) => {
  try {
    const { publicKey } = push.ensureVapid()
    res.json({ publicKey, enabled: push.isEnabled(), devices: push.countForUser(req.user.id) })
  } catch (err) {
    console.error('Gagal menyiapkan kunci push:', err.message)
    res.status(500).json({ error: 'Notifikasi push belum dapat disiapkan di server.' })
  }
})

router.get('/status', (req, res) => {
  res.json({ enabled: push.isEnabled(), devices: push.countForUser(req.user.id) })
})

router.post('/subscribe', (req, res) => {
  const error = push.validateSubscription(req.body)
  if (error) return res.status(400).json({ error })
  push.saveSubscription(req.user.id, req.body, req.headers['user-agent'])
  res.status(201).json({ ok: true, devices: push.countForUser(req.user.id) })
})

router.post('/unsubscribe', (req, res) => {
  const endpoint = String(req.body?.endpoint || '')
  if (!endpoint) return res.status(400).json({ error: 'Endpoint langganan wajib diisi.' })
  push.removeSubscription(req.user.id, endpoint)
  res.json({ ok: true, devices: push.countForUser(req.user.id) })
})

router.post('/test', async (req, res) => {
  if (!push.countForUser(req.user.id)) {
    return res.status(400).json({ error: 'Aktifkan notifikasi push di perangkat ini terlebih dahulu.' })
  }
  if (!push.isEnabled()) {
    return res.status(400).json({ error: 'Notifikasi push sedang dinonaktifkan admin.' })
  }
  const business = db.prepare("SELECT value FROM settings WHERE key = 'business_name'").get()?.value || 'LaserCut Manager'
  const result = await push.sendTestToUser(req.user.id, business)
  if (!result.sent) {
    const reason = result.errors[0] || 'langganan perangkat sudah tidak berlaku'
    console.error('Tes notifikasi push gagal untuk pengguna', req.user.id, ':', reason)
    return res.status(502).json({ error: `Gagal mengirim notifikasi push (${reason}).` })
  }
  logActivity(req.user, 'update', 'push', null, 'Mengirim tes notifikasi push ke perangkat sendiri')
  res.json({ ok: true, sent: result.sent, failed: result.failed })
})

module.exports = router
