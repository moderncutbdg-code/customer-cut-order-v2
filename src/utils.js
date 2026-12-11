export function rupiah(n, compact = false) {
  const v = Number(n) || 0
  if (compact) {
    if (Math.abs(v) >= 1e9) return `Rp ${(v / 1e9).toFixed(1).replace('.', ',')} M`
    if (Math.abs(v) >= 1e6) return `Rp ${(v / 1e6).toFixed(1).replace('.', ',')} jt`
    if (Math.abs(v) >= 1e3) return `Rp ${Math.round(v / 1e3)} rb`
  }
  return 'Rp ' + v.toLocaleString('id-ID')
}

export function num(n, digits = 0) {
  return (Number(n) || 0).toLocaleString('id-ID', { maximumFractionDigits: digits })
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

export function formatDate(value) {
  if (!value) return '-'
  const d = parseDb(value)
  if (!d) return '-'
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

export function formatDateTime(value) {
  if (!value) return '-'
  const d = parseDb(value)
  if (!d) return '-'
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function parseDb(value) {
  if (value instanceof Date) return value
  if (typeof value !== 'string') return null
  const iso = value.includes('T') ? value : value.replace(' ', 'T')
  const d = new Date(iso.length <= 10 ? iso + 'T00:00:00' : iso)
  return isNaN(d.getTime()) ? null : d
}

export function daysBetween(a, b = new Date()) {
  const d = parseDb(a)
  if (!d) return 0
  return Math.round((parseDb(b) - d) / 86400000)
}

export function todayISO() {
  const d = new Date()
  return d.toISOString().slice(0, 10)
}

export function monthStartISO() {
  return todayISO().slice(0, 8) + '01'
}

export const ORDER_STATUS = {
  baru: { label: 'Baru', cls: 'bg-sky-100 text-sky-800' },
  proses: { label: 'Produksi', cls: 'bg-amber-100 text-amber-800' },
  selesai: { label: 'Selesai', cls: 'bg-emerald-100 text-emerald-800' },
  dibatalkan: { label: 'Dibatalkan', cls: 'bg-slate-200 text-slate-600' },
}

export const PAYMENT_STATUS = {
  lunas: { label: 'Lunas', cls: 'bg-emerald-100 text-emerald-800' },
  sebagian: { label: 'DP / Sebagian', cls: 'bg-amber-100 text-amber-800' },
  belum: { label: 'Belum bayar', cls: 'bg-rose-100 text-rose-700' },
}

export const PAYMENT_STATE = {
  diverifikasi: { label: 'Terverifikasi', cls: 'bg-emerald-100 text-emerald-800' },
  pending: { label: 'Perlu ditinjau', cls: 'bg-amber-100 text-amber-800' },
  ditolak: { label: 'Ditolak', cls: 'bg-rose-100 text-rose-700' },
}

export const PRIORITY = {
  rendah: { label: 'Rendah', cls: 'bg-slate-100 text-slate-600' },
  normal: { label: 'Normal', cls: 'bg-sky-50 text-sky-700' },
  tinggi: { label: 'Tinggi', cls: 'bg-rose-100 text-rose-700' },
}

export const METHOD = { tunai: 'Tunai', transfer: 'Transfer', qris: 'QRIS', saldo: 'Saldo' }

export const UNIT_LABEL = { meter: 'meter', pcs: 'pcs', cm2: 'cm²', lusin: 'lusin', kodi: 'kodi' }

export function waLink(phone, text) {
  const clean = String(phone || '').replace(/[^\d]/g, '').replace(/^0/, '62')
  return `https://wa.me/${clean}?text=${encodeURIComponent(text || '')}`
}

export const DEFAULT_WA = {
  reminder: 'Halo {nama}, order {order} masih memiliki sisa tagihan {sisa} dari total {total}. Mohon konfirmasi pembayaran. Terima kasih — {usaha}.',
  ready: 'Halo {nama}, order {order} sudah selesai dan siap diambil. Total {total}, sisa {sisa}. Terima kasih — {usaha}.',
  general: 'Halo {nama}, kami dari {usaha}. Ada yang bisa kami bantu terkait order Anda?',
}

// Isi penanda {nama}, {order}, {total}, {sisa}, {usaha} pada template pesan.
export function fillTemplate(template, vars) {
  return String(template || '').replace(/\{(\w+)\}/g, (whole, key) =>
    vars[key] === undefined || vars[key] === null ? whole : String(vars[key]))
}

export function downloadCsv(path, filename) {
  const token = localStorage.getItem('lasercut_token')
  fetch(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
    .then(async (res) => {
      if (!res.ok) throw new Error('Gagal mengunduh laporan.')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
      URL.revokeObjectURL(url)
    })
    .catch((e) => alert(e.message))
}
