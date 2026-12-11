import React, { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Scissors, Eye, EyeOff, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react'
import { useAuth } from '../auth'
import { api } from '../api'
import { useBusiness, refreshBusiness } from '../business'
import { Spinner } from '../components/ui'
import ThemeToggle from '../components/ThemeToggle'

export default function Login() {
  const { login } = useAuth()
  const { name: businessName, logo: businessLogo } = useBusiness()
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state?.from && location.state.from !== '/login' ? location.state.from : '/'
  const [notInstalled, setNotInstalled] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api('/setup/status')
      .then((s) => setNotInstalled(!s.installed))
      .catch(() => {})
  }, [])

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await login(username, password)
      refreshBusiness()
      navigate(from, { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div role="main" className="min-h-screen grid lg:grid-cols-2">
      <div className="relative hidden lg:flex flex-col justify-between bg-ink-900 text-white p-10 overflow-hidden">
        <div className="absolute -top-32 -right-24 w-96 h-96 rounded-full bg-brand-600/30 blur-3xl" />
        <div className="absolute bottom-0 left-0 w-80 h-80 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="absolute -bottom-24 right-16 w-96 h-96 rounded-full bg-brand-400/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          {businessLogo ? (
            <span className="w-10 h-10 rounded-xl bg-white flex items-center justify-center overflow-hidden shrink-0">
              <img src={businessLogo} alt={businessName} className="w-full h-full object-contain" />
            </span>
          ) : (
            <span className="w-10 h-10 rounded-xl bg-brand-600 flex items-center justify-center shrink-0">
              <Scissors size={20} />
            </span>
          )}
          <div>
            <p className="text-sm font-extrabold tracking-tight">{businessName}</p>
            <p className="text-[11px] text-white/60">Manajemen customer & order</p>
          </div>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-3xl xl:text-4xl font-extrabold leading-tight tracking-tight">
            Kelola order laser cutting, tagihan, dan produksi dalam satu tempat.
          </h1>
          <p className="mt-4 text-white/70 text-sm leading-relaxed">
            Catat order multi-item, pantau sisa tagihan, kirim pengingat WhatsApp, dan lihat performa operator
            tanpa file Excel yang tercecer.
          </p>
          <div className="mt-8 space-y-3 text-sm">
            {[
              [TrendingUp, 'Laporan pendapatan dan laba harian, bisa diekspor CSV'],
              [ShieldCheck, 'Hak akses per role: admin, kasir, operator, viewer'],
              [Sparkles, 'Riwayat perubahan order dan pembayaran yang bisa diaudit'],
            ].map(([Icon, text]) => (
              <div key={text} className="flex items-start gap-3">
                <span className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                  <Icon size={15} />
                </span>
                <span className="text-white/80 leading-snug pt-1.5">{text}</span>
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-[11px] text-white/40">© {new Date().getFullYear()} LaserCut Studio. Data tersimpan lokal di server Anda.</p>
      </div>

      <div className="relative flex items-center justify-center p-6 bg-slate-100">
        <div className="absolute top-4 right-4">
          <ThemeToggle />
        </div>
        <div className="w-full max-w-sm">
          <div className="lg:hidden flex items-center gap-2.5 mb-8 justify-center">
            {businessLogo ? (
              <img src={businessLogo} alt={businessName} className="w-10 h-10 rounded-xl object-contain bg-white" />
            ) : (
              <span className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center">
                <Scissors size={20} />
              </span>
            )}
            <div>
              <p className="text-sm font-extrabold text-ink-900">{businessName}</p>
              <p className="text-[11px] text-ink-500">Manajemen customer & order</p>
            </div>
          </div>
          <div className="card p-6 sm:p-7">
            <h2 className="text-xl font-bold text-ink-900">Masuk ke akun Anda</h2>
            <p className="text-sm text-ink-500 mt-1">Gunakan akun yang diberikan admin.</p>
            {notInstalled && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-700">
                Database masih kosong. <button type="button" className="font-semibold underline" onClick={() => navigate('/setup')}>Jalankan instalasi awal</button> untuk membuat admin pertama.
              </div>
            )}
            <form onSubmit={submit} className="mt-6 space-y-4">
              <div>
                <label className="label" htmlFor="login-username">Username</label>
                <input
                  id="login-username" name="username"
                  className="input" autoComplete="username" autoFocus
                  value={username} onChange={(e) => setUsername(e.target.value)}
                  placeholder="mis. admin"
                />
              </div>
              <div>
                <label className="label" htmlFor="login-password">Password</label>
                <div className="relative">
                  <input
                    id="login-password" name="password"
                    className="input pr-10" type={show ? 'text' : 'password'} autoComplete="current-password"
                    value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••"
                  />
                  <button
                    type="button" onClick={() => setShow((v) => !v)}
                    className="absolute inset-y-0 right-0 px-3 text-ink-500 hover:text-ink-700"
                    aria-label={show ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {show ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>
              {error && <p className="text-sm text-rose-600 bg-rose-50 rounded-lg px-3 py-2">{error}</p>}
              <button type="submit" className="btn-primary w-full py-2.5" disabled={busy}>
                {busy ? <><Spinner size={16} /> Memeriksa…</> : 'Masuk'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  )
}
