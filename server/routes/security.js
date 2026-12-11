const express = require('express')
const db = require('../db')

const router = express.Router()

// Riwayat login pernah ditulis ke activity_logs, jadi cukup dibaca dari sana (read-only).
router.get('/login-logs', (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200)
  const isAdmin = req.user.role === 'admin'
  const rows = db.prepare(`
    SELECT id, actor_id, actor_name, actor_role, action, summary, created_at
    FROM activity_logs
    WHERE action IN ('login', 'logout', 'logout_all', 'login_failed')
      ${isAdmin ? '' : 'AND actor_id = ?'}
    ORDER BY id DESC
    LIMIT ?
  `).all(...(isAdmin ? [limit] : [req.user.id, limit]))
  res.json(rows)
})

module.exports = router
