import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Scissors, Store, ShieldCheck, Sparkles, Check, ArrowRight, ArrowLeft, CircleCheck } from 'lucide-react'
import { api, setToken } from '../api'
import { useAuth } from '../auth'
import { LoadingBlock, useToast } from '../components/ui'
import ThemeToggle from '../components/ThemeToggle'

const STEPS = ['Profil usaha', 'Akun admin', 'Opsi awal']

export default function Setup() {
  const navigate = useNavigate()
  const { refresh } = useAuth()
  const toast = useToast()
  const [step, setStep] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState(null)
  const [form, setForm] = useState({
    business_name: '',
    business_address: '',
    business_phone: '',
    business_email: '',
    receipt_footer: 'Terima kasih atas kepercayaan Anda.',
    monthly_target: '40',
    admin_name: '',
    username: '',
    password: '',
    password2: '',
    services: true,
  })

  useEffect(() => {
    api('/setup/status')
      .then((s) => setStatus(s))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const toggle = (key) => () => setForm((f) => ({ ...f, [key]: !f[key] }))

  function validateStep() {
    if (step === 0 && form.business_name.trim().length < 2) return 'Nama usaha minimal 2 karakter.'
    if (step === 1) {
      if (form.admin_name.trim().length < 2) return 'Nama admin minimal 2 karakter.'
      if (!/^[a-z0-9._-]{3,32}$/.test(form.username.trim().toLowerCase())) {
        return 'Username 3-32 karakter: huruf kecil, angka, titik, garis bawah, atau strip.'
      }
      if (form.password.length < 8) return 'Password minimal 8 karakter.'
      if (form.password !== form.password2) return 'Konfirmasi password tidak sama.'
    }
    return ''
  }

  function next() {
    const msg = validateStep()
    if (msg) {
      setError(msg)
      return
    }
    setError('')
    setStep((s) => Math.min(s + 1, STEPS.length - 1))
  }

  async function install() {
    const msg = validateStep()
    if (msg) {
      setError(msg)
      return
    }
    setSaving(true)
    setError('')
    try {
      const res = await api('/setup', {
        method: 'POST',
        body: {
          business: {
            name: form.business_name,
            address: form.business_address,
            phone: form.business_phone,
            email: form.business_email,
            receipt_footer: form.receipt_footer,
            monthly_target: Number(form.monthly_target) || 40,
          },
          admin: {
            username: form.username.trim().toLowerCase(),
            name: form.admin_name,
            password: form.password,
          },
          services: form.services,
        },
      })
      setToken(res.token)
      await refresh()
      toast.success('Instalasi selesai. Selamat datang!')
      navigate('/', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="w-full max-w-2xl">
          <LoadingBlock variant="form" label="Memeriksa status instalasi…" />
        </div>
      </div>
    )
  }

  if (status?.installed) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="card p-6 max-w-md text-center">
          <CircleCheck className="mx-auto text-emerald-600" size={36} />
          <h1 className="mt-3 text-lg font-bold text-ink-900">Aplikasi sudah terpasang</h1>
          <p className="mt-1 text-sm text-ink-500">
            Instalasi hanya bisa dijalankan sekali pada database kosong. Silakan masuk dengan akun Anda.
          </p>
          <button className="btn-primary mt-5 w-full justify-center" onClick={() => navigate('/login', { replace: true })}>
            Ke halaman masuk
          </button>
        </div>
      </div>
    )
  }

  const counts = status?.counts || {}

  return (
    <div className="min-h-screen">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-xl bg-brand-600 text-white flex items-center justify-center">
            <Scissors size={22} />
          </span>
          <div>
            <p className="text-lg font-extrabold text-ink-900">Instalasi LaserCut Manager</p>
            <p className="text-xs text-ink-500">Database masih kosong — siapkan akun admin dan profil usaha.</p>
          </div>
        </div>

        <ol className="mt-6 flex items-center gap-2 text-xs font-semibold">
          {STEPS.map((label, i) => (
            <li key={label} className="flex items-center gap-2">
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center ${
                  i < step ? 'bg-emerald-600 text-white' : i === step ? 'bg-brand-600 text-white' : 'bg-slate-200 text-ink-500'
                }`}
              >
                {i < step ? <Check size={13} /> : i + 1}
              </span>
              <span className={i === step ? 'text-ink-900' : 'text-ink-500'}>{label}</span>
              {i < STEPS.length - 1 && <span className="w-6 h-px bg-slate-300" />}
            </li>
          ))}
        </ol>

        <div className="card p-5 sm:p-7 mt-4">
          {step === 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-ink-900">
                <Store size={16} /> Profil usaha
              </div>
              <p className="text-xs text-ink-500">
                Data ini dipakai di kuitansi, nota, dan laporan. Bisa diubah kapan saja di menu Pengaturan.
              </p>
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="label">Nama usaha *</label>
                  <input className="input" value={form.business_name} onChange={set('business_name')} placeholder="mis. LaserCut Studio" autoFocus />
                </div>
                <div className="sm:col-span-2">
                  <label className="label">Alamat</label>
                  <textarea className="input" rows={2} value={form.business_address} onChange={set('business_address')} placeholder="Jalan, nomor, kota" />
                </div>
                <div>
                  <label className="label">Telepon / WhatsApp</label>
                  <input className="input" value={form.business_phone} onChange={set('business_phone')} placeholder="0812-…" />
                </div>
                <div>
                  <label className="label">Email</label>
                  <input className="input" type="email" value={form.business_email} onChange={set('business_email')} placeholder="halo@usaha.id" />
                </div>
                <div>
                  <label className="label">Target order per bulan</label>
                  <input className="input" type="number" min="1" value={form.monthly_target} onChange={set('monthly_target')} />
                </div>
                <div className="sm:col-span-2">
                  <label className="label">Catatan kaki kuitansi</label>
                  <textarea className="input" rows={2} value={form.receipt_footer} onChange={set('receipt_footer')} />
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-ink-900">
                <ShieldCheck size={16} /> Akun admin pertama
              </div>
              <p className="text-xs text-ink-500">
                Akun ini punya akses penuh. Admin dapat menambah kasir, operator, dan supervisor setelah masuk.
              </p>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="label">Nama lengkap *</label>
                  <input className="input" value={form.admin_name} onChange={set('admin_name')} placeholder="mis. Andi Pratama" autoFocus />
                </div>
                <div>
                  <label className="label">Username *</label>
                  <input
                    className="input" value={form.username} autoComplete="username"
                    onChange={(e) => setForm((f) => ({ ...f, username: e.target.value.toLowerCase().replace(/\s+/g, '') }))}
                    placeholder="mis. admin"
                  />
                </div>
                <div>
                  <label className="label">Password *</label>
                  <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} placeholder="Minimal 8 karakter" />
                </div>
                <div>
                  <label className="label">Ulangi password *</label>
                  <input className="input" type="password" autoComplete="new-password" value={form.password2} onChange={set('password2')} />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-ink-900">
                <Sparkles size={16} /> Opsi awal
              </div>
              <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 cursor-pointer">
                <input type="checkbox" className="mt-1" checked={form.services} onChange={toggle('services')} />
                <span>
                  <span className="block text-sm font-semibold text-ink-900">Tambahkan daftar layanan awal</span>
                  <span className="block text-xs text-ink-500 mt-0.5">
                    8 layanan umum (potong per meter, satuan, cm², lusin, kodian, burning tepi, jahit tepi, bahan kain) —
                    harga bisa diubah di menu Layanan.
                  </span>
                </span>
              </label>
              <div className="rounded-lg bg-slate-50 border border-slate-100 p-3 text-xs text-ink-500">
                Database tetap bersih: tidak ada customer, order, pembayaran, atau data contoh. Data contoh untuk latihan
                bisa dimuat kapan saja lewat perintah <code className="font-mono">npm run seed</code>.
              </div>
              <div className="grid sm:grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[11px] uppercase tracking-wide text-ink-500">Profil usaha</p>
                  <p className="font-semibold text-ink-900 mt-0.5">{form.business_name || '—'}</p>
                  <p className="text-xs text-ink-500">{form.business_phone || form.business_email || 'Tanpa kontak'}</p>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[11px] uppercase tracking-wide text-ink-500">Admin</p>
                  <p className="font-semibold text-ink-900 mt-0.5">{form.admin_name || '—'}</p>
                  <p className="text-xs text-ink-500">@{form.username || '—'}</p>
                </div>
              </div>
              {counts.customers === 0 && counts.orders === 0 && (
                <p className="text-xs text-emerald-600 flex items-center gap-1">
                  <CircleCheck size={13} /> Tabel customer, order, dan pembayaran masih kosong.
                </p>
              )}
            </div>
          )}

          {error && <p className="mt-4 text-sm text-rose-600">{error}</p>}

          <div className="mt-6 flex items-center justify-between gap-3">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => { setError(''); setStep((s) => Math.max(0, s - 1)) }}
              disabled={step === 0 || saving}
            >
              <ArrowLeft size={15} /> Kembali
            </button>
            {step < STEPS.length - 1 ? (
              <button type="button" className="btn-primary" onClick={next}>
                Lanjut <ArrowRight size={15} />
              </button>
            ) : (
              <button type="button" className="btn-primary" onClick={install} disabled={saving}>
                {saving ? 'Memasang…' : 'Selesaikan instalasi'} <Check size={15} />
              </button>
            )}
          </div>
        </div>

        <p className="text-[11px] text-ink-500 mt-4 text-center">
          Setelah instalasi, halaman ini tidak bisa dipakai lagi selama database berisi akun.
        </p>
      </div>
    </div>
  )
}
