#!/usr/bin/env node
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const ENV_FILE = path.join(ROOT, '.env')
const DEFAULT_PORT = 3000
const HEALTH_TIMEOUT_MS = 90_000

function fail(message) {
  console.error(`\nGagal: ${message}`)
  process.exit(1)
}

function usage() {
  console.log(`Pemakaian: npm run setup:vps -- [--port <angka>]

Menyiapkan .env (JWT_SECRET acak bila belum ada), membangun image Docker,
lalu menjalankan aplikasi dengan docker compose.

Opsi:
  --port, -p <angka>   Port publik di VPS (default: 3000 atau APP_PORT di .env)
  --help, -h           Tampilkan bantuan ini

Contoh:
  npm run setup:vps
  npm run setup:vps -- --port 8080
`)
}

function parsePort(raw) {
  if (!/^\d+$/.test(String(raw))) return null
  const port = Number(raw)
  return port >= 1 && port <= 65535 ? port : null
}

function parseArgs(argv) {
  const opts = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      opts.help = true
    } else if (arg === '--port' || arg === '-p') {
      const value = argv[i + 1]
      if (value === undefined || value.startsWith('-')) fail('Opsi --port membutuhkan nomor port.')
      opts.port = value
      i += 1
    } else if (arg.startsWith('--port=')) {
      opts.port = arg.slice('--port='.length)
    } else {
      fail(`Opsi tidak dikenal: ${arg}\nGunakan --help untuk bantuan.`)
    }
  }
  return opts
}

function readEnvFile() {
  if (!fs.existsSync(ENV_FILE)) return { text: '', values: {} }
  const text = fs.readFileSync(ENV_FILE, 'utf8')
  const values = {}
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/)
    if (match) values[match[1]] = match[2].trim()
  }
  return { text, values }
}

function setEnvValue(text, key, value) {
  const lines = text ? text.replace(/\r\n/g, '\n').split('\n') : []
  const pattern = new RegExp(`^\\s*${key}\\s*=`)
  const index = lines.findIndex((line) => pattern.test(line))
  if (index >= 0) {
    lines[index] = `${key}=${value}`
  } else {
    while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
    lines.push(`${key}=${value}`)
  }
  return `${lines.join('\n')}\n`
}

function runDocker(args, options = {}) {
  return spawnSync('docker', args, { cwd: ROOT, encoding: 'utf8', ...options })
}

function checkDocker() {
  const version = runDocker(['--version'])
  if (version.error || version.status !== 0) {
    fail('Docker tidak ditemukan. Pasang Docker Engine terlebih dahulu, lalu jalankan ulang perintah ini.')
  }
  const compose = runDocker(['compose', 'version'])
  if (compose.error || compose.status !== 0) {
    fail('Plugin Docker Compose tidak tersedia. Pasang docker-compose-plugin terlebih dahulu.')
  }
  const daemon = runDocker(['info'], { stdio: 'ignore' })
  if (daemon.error || daemon.status !== 0) {
    fail('Docker daemon tidak dapat diakses. Pastikan Docker berjalan dan pengguna ini punya izin (grup docker atau sudo).')
  }
}

async function fetchJson(url) {
  try {
    const response = await fetch(url)
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  }
}

async function waitForHealth(port) {
  const url = `http://127.0.0.1:${port}/api/health`
  const deadline = Date.now() + HEALTH_TIMEOUT_MS
  while (Date.now() < deadline) {
    const health = await fetchJson(url)
    if (health && health.ok) return true
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  return false
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    usage()
    return
  }

  const existing = readEnvFile()
  let port
  if (opts.port !== undefined) {
    port = parsePort(opts.port)
    if (!port) fail(`Port tidak valid: ${opts.port}. Gunakan angka 1-65535.`)
  } else {
    port = parsePort(existing.values.APP_PORT) || DEFAULT_PORT
  }

  checkDocker()

  let envText = existing.text
  const secret = existing.values.JWT_SECRET
  envText = setEnvValue(envText, 'APP_PORT', String(port))
  if (!secret) {
    envText = setEnvValue(envText, 'JWT_SECRET', crypto.randomBytes(48).toString('hex'))
  }
  fs.writeFileSync(ENV_FILE, envText, { mode: 0o600 })
  fs.chmodSync(ENV_FILE, 0o600)

  console.log(`Port publik: ${port}`)
  console.log(`Konfigurasi: ${path.relative(ROOT, ENV_FILE) || '.env'}${secret ? ' (JWT_SECRET lama dipertahankan)' : ' (JWT_SECRET baru dibuat)'}`)
  console.log('Membangun image dan menjalankan container...\n')

  const up = runDocker(['compose', '--env-file', ENV_FILE, 'up', '-d', '--build'], { stdio: 'inherit' })
  if (up.error || up.status !== 0) {
    fail('docker compose gagal dijalankan. Periksa pesan di atas.')
  }

  console.log('\nMenunggu aplikasi sehat...')
  const healthy = await waitForHealth(port)
  if (!healthy) {
    runDocker(['compose', '--env-file', ENV_FILE, 'logs', '--tail=60', 'app'], { stdio: 'inherit' })
    fail(`Aplikasi belum sehat dalam ${HEALTH_TIMEOUT_MS / 1000} detik. Periksa log di atas.`)
  }

  const setup = await fetchJson(`http://127.0.0.1:${port}/api/setup/status`)
  const needsSetup = setup && setup.installed === false
  const url = `http://<IP-VPS>:${port}`

  console.log('\nAplikasi berjalan dan sehat.')
  if (needsSetup) {
    console.log(`Buka ${url}/setup untuk instalasi pertama (database masih kosong).`)
  } else {
    console.log(`Buka ${url}`)
  }
  console.log(`Cek kesehatan: ${url}/api/health`)
  console.log('Perintah lanjutan:')
  console.log('  docker compose ps')
  console.log('  docker compose logs -f app')
  console.log('  docker compose down        # hentikan tanpa menghapus data')
}

main().catch((err) => fail(err.message))
