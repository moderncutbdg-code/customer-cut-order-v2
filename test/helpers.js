const { spawn, spawnSync } = require('node:child_process')
const fs = require('node:fs')
const net = require('node:net')
const os = require('node:os')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')

// Setiap suite memakai database baru di folder sementara supaya tidak menyentuh data asli.
function freshDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lasercut-qa-'))
  return { dir, dbPath: path.join(dir, 'app.db') }
}

function seed(dbPath, { admin, services = true } = {}) {
  const res = spawnSync(
    process.execPath,
    [
      '-e',
      `const db = require('./server/db'); const { seedClean } = require('./server/seed');
       seedClean(db, JSON.parse(process.env.QA_SEED));`,
    ],
    { cwd: ROOT, env: { ...process.env, DB_PATH: dbPath, QA_SEED: JSON.stringify({ admin, services }) }, encoding: 'utf8' }
  )
  if (res.status !== 0) throw new Error('seed gagal: ' + res.stderr + res.stdout)
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })
}

async function startServer({ dbPath, port }) {
  const listenPort = port || (await freePort())
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      DB_PATH: dbPath,
      BACKUP_DIR: path.join(path.dirname(dbPath), 'backups'),
      PORT: String(listenPort),
      NODE_ENV: 'test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let log = ''
  child.stdout.on('data', (d) => (log += d))
  child.stderr.on('data', (d) => (log += d))
  const base = `http://127.0.0.1:${listenPort}/api`
  const deadline = Date.now() + 20000
  while (Date.now() < deadline) {
    if (/EADDRINUSE/.test(log)) { child.kill(); throw new Error('port dipakai proses lain: ' + log) }
    if (child.exitCode !== null) throw new Error('server berhenti: ' + log)
    if (!/berjalan di http/.test(log)) { await new Promise((r) => setTimeout(r, 100)); continue }
    try {
      const res = await fetch(base + '/health')
      if (res.ok) return { base, child, log: () => log, stop: () => child.kill() }
    } catch { /* belum siap */ }
    await new Promise((r) => setTimeout(r, 100))
  }
  child.kill()
  throw new Error('server tidak siap dalam 20 detik: ' + log)
}

function client(base) {
  // Undici memakai keep-alive; soket idle yang sudah ditutup server bisa dipakai ulang
  // dan memicu "other side closed". Permintaan yang gagal seperti itu diulang sekali.
  return async function api(p, { method = 'GET', token, body } = {}) {
    const headers = {}
    if (token) headers.Authorization = `Bearer ${token}`
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const url = base + p
    const payload = body === undefined ? undefined : JSON.stringify(body)
    let res
    try {
      res = await fetch(url, { method, headers, body: payload })
    } catch (e) {
      if (e?.cause?.code === 'ECONNRESET' || /other side closed/i.test(String(e?.cause?.message || e?.message))) {
        res = await fetch(url, { method, headers, body: payload })
      } else throw e
    }
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch { /* bukan json */ }
    return { status: res.status, json, text }
  }
}

module.exports = { freshDb, seed, startServer, client }
