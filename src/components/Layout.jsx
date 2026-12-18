import React, { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, ClipboardList, Factory, Wallet, ReceiptText, Users, Settings, ShieldCheck,
  Scissors, LogOut, Menu, Bell, ChevronDown, CreditCard, Package, BarChart3, UserCog, X, Search,
  BookOpen, Info, Download, BellRing, Clock,
} from 'lucide-react'
import { useAuth } from '../auth'
import { useInstallPrompt } from '../pwa'
import { enablePush, disablePush, getPushState, syncPushSubscription } from '../push'
import { useToast } from './ui'
import { api, apiPost } from '../api'
import { formatDateTime } from '../utils'
import ThemeToggle from './ThemeToggle'
import { useBusiness } from '../business'

const NAV = [
  { section: 'Operasional', items: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/orders', label: 'Order', icon: ClipboardList, perm: 'order.write', readable: true },
    { to: '/production', label: 'Produksi', icon: Factory, perm: 'production.write', readable: true },
    { to: '/customers', label: 'Customer', icon: Users, perm: 'customer.write', readable: true },
    { to: '/services', label: 'Layanan', icon: Package, perm: 'service.write', readable: true },
  ] },
  { section: 'Keuangan', items: [
    { to: '/payments', label: 'Pembayaran', icon: CreditCard, perm: 'payment.write', readable: true },
    { to: '/receivables', label: 'Piutang', icon: Clock, perm: 'payment.write', readable: true },
    { to: '/expenses', label: 'Pengeluaran', icon: Wallet, perm: 'expense.write', readable: true },
    { to: '/reports', label: 'Laporan', icon: BarChart3 },
  ] },
  { section: 'Sistem', items: [
    { to: '/docs', label: 'Dokumentasi', icon: BookOpen },
    { to: '/about', label: 'Tentang', icon: Info },
    { to: '/audit', label: 'Audit Aktivitas', icon: ShieldCheck, perm: 'audit.read' },
    { to: '/users', label: 'Pengguna', icon: UserCog, perm: 'user.read' },
    { to: '/settings', label: 'Pengaturan', icon: Settings },
  ] },
]

function Logo() {
  const { name, logo } = useBusiness()
  return (
    <Link to="/" className="flex items-center gap-2.5 px-5 h-16 shrink-0">
      {logo ? (
        <span className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
          <img src={logo} alt={name} className="w-full h-full object-contain" />
        </span>
      ) : (
        <span className="w-9 h-9 rounded-xl bg-brand-600 text-white flex items-center justify-center shadow-sm shadow-brand-600/30 shrink-0">
          <Scissors size={19} />
        </span>
      )}
      <span className="leading-tight min-w-0">
        <span className="block text-sm font-extrabold tracking-tight text-ink-900 truncate max-w-[9.5rem]">{name}</span>
        <span className="block text-[11px] font-medium text-ink-500">LaserCut Manager</span>
      </span>
    </Link>
  )
}

function NavItems({ onNavigate }) {
  const { can, user } = useAuth()
  return (
    <nav className="flex-1 overflow-y-auto scrollbar-thin px-3 pb-6">
      {NAV.map((group) => {
        const items = group.items.filter((it) => {
          if (!it.perm) return true
          return can(it.perm) || it.readable || it.perm === 'user.read'
        })
        if (!items.length) return null
        return (
          <div key={group.section} className="mt-4 first:mt-2">
            <p className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-widest text-ink-500">{group.section}</p>
            <div className="space-y-0.5">
              {items.map((it) => (
                <NavLink
                  key={it.to}
                  to={it.to}
                  end={it.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                      isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-700 hover:bg-slate-100'
                    }`
                  }
                >
                  <it.icon size={18} className="shrink-0" />
                  {it.label}
                </NavLink>
              ))}
            </div>
          </div>
        )
      })}
      <div className="mt-6 mx-1 rounded-xl bg-slate-50 border border-slate-200 p-3">
        <p className="text-[11px] font-semibold text-ink-700">{user?.name}</p>
        <p className="text-[11px] text-ink-500">{user?.role_label}</p>
      </div>
    </nav>
  )
}

function MobileTabBar() {
  const { can, user } = useAuth()
  const items = NAV[0].items.filter((it) => {
    if (!it.perm) return true
    return can(it.perm) || it.readable || it.perm === 'user.read'
  })
  if (!user || !items.length) return null
  return (
    <nav aria-label="Navigasi utama" className="no-print lg:hidden bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="flex overflow-x-auto">
        {items.map((it) => (
          <NavLink
            key={it.to}
            to={it.to}
            end={it.end}
            className={({ isActive }) =>
              `flex flex-1 min-w-[72px] items-center justify-center gap-1.5 px-2 py-2.5 text-xs font-medium whitespace-nowrap transition ${
                isActive ? 'text-brand-700 border-b-2 border-brand-600' : 'text-ink-600'
              }`
            }
          >
            <it.icon size={16} />
            {it.label}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

export default function Layout() {
  const { user, logout } = useAuth()
  const [drawer, setDrawer] = useState(false)
  const { canInstall, install } = useInstallPrompt()
  const [menu, setMenu] = useState(false)
  const [notif, setNotif] = useState({ open: false, data: [], unread: 0 })
  const [quick, setQuick] = useState('')
  const [pushState, setPushState] = useState({ supported: false, available: false, permission: 'default', subscribed: false })
  const [pushBusy, setPushBusy] = useState(false)
  const toast = useToast()
  const location = useLocation()
  const navigate = useNavigate()
  const menuRef = useRef(null)
  const notifRef = useRef(null)
  const notifPanelRef = useRef(null)

  const submitQuickSearch = (e) => {
    e.preventDefault()
    const term = quick.trim()
    if (!term) return
    navigate(`/orders?q=${encodeURIComponent(term)}`)
    setQuick('')
  }

  useEffect(() => {
    let alive = true
    getPushState().then((s) => { if (alive) setPushState(s) })
    syncPushSubscription()
    return () => { alive = false }
  }, [user?.id])

  const togglePush = async () => {
    setPushBusy(true)
    try {
      const wasSubscribed = pushState.subscribed
      const next = wasSubscribed ? await disablePush() : await enablePush()
      setPushState(next)
      if (!wasSubscribed && next.subscribed) toast.success('Notifikasi push diaktifkan di perangkat ini.')
      if (wasSubscribed && !next.subscribed) toast.success('Notifikasi push dimatikan di perangkat ini.')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setPushBusy(false)
    }
  }

  useEffect(() => {
    setDrawer(false)
    setMenu(false)
    setNotif((n) => ({ ...n, open: false }))
  }, [location.pathname])

  useEffect(() => {
    const onClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenu(false)
      const inNotif = (notifRef.current && notifRef.current.contains(e.target)) ||
        (notifPanelRef.current && notifPanelRef.current.contains(e.target))
      if (!inNotif) setNotif((n) => ({ ...n, open: false }))
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [])

  const loadNotif = async () => {
    try {
      const res = await api('/dashboard/notifications')
      setNotif((n) => ({ ...n, data: res.data, unread: res.unread, open: true }))
    } catch {
      /* ignore */
    }
  }

  const markRead = async () => {
    await apiPost('/dashboard/notifications/read', {})
    setNotif((n) => ({ ...n, unread: 0, data: n.data.map((d) => ({ ...d, read_at: d.read_at || 'now' })) }))
  }

  const doLogout = async () => {
    await logout()
    navigate('/login')
  }

  return (
    <div className="min-h-screen">
      {/* Sidebar desktop */}
      <aside className="hidden lg:flex no-print fixed inset-y-0 left-0 w-60 bg-white/85 backdrop-blur-md border-r border-slate-200/80 flex-col z-30">
        <Logo />
        <NavItems />
      </aside>

      {/* Drawer mobile */}
      {drawer && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setDrawer(false)} />
          <aside className="relative w-64 max-w-[80vw] h-full bg-white shadow-2xl flex flex-col">
            <div className="flex items-center justify-between pr-3">
              <Logo />
              <button className="p-2 text-ink-500" onClick={() => setDrawer(false)} aria-label="Tutup menu">
                <X size={20} />
              </button>
            </div>
            <NavItems onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <div className={`lg:pl-60 ${drawer ? 'hidden lg:block' : ''}`}>
        <header className="no-print sticky top-0 z-20 h-16 bg-white/90 backdrop-blur border-b border-slate-200 flex items-center gap-2 px-4 sm:px-6">
          <button className="lg:hidden p-2 -ml-2 rounded-lg text-ink-700 hover:bg-slate-100" onClick={() => setDrawer(true)} aria-label="Buka menu">
            <Menu size={22} />
          </button>
          <div className="flex-1" />
          <form onSubmit={submitQuickSearch} className="relative hidden md:block" role="search">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none" />
            <input
              className="input !pl-9 !py-2 w-52 lg:w-72"
              placeholder="Cari no. order atau customer…"
              aria-label="Pencarian cepat order"
              value={quick}
              onChange={(e) => setQuick(e.target.value)}
            />
          </form>
          <Link to="/orders" className="md:hidden p-2 rounded-lg text-ink-700 hover:bg-slate-100" aria-label="Cari order">
            <Search size={20} />
          </Link>
          {canInstall && (
            <button
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100 border border-brand-100"
              onClick={install}
            >
              <Download size={15} /> Pasang aplikasi
            </button>
          )}
          {canInstall && (
            <button className="sm:hidden p-2 rounded-lg text-brand-700 hover:bg-slate-100" onClick={install} aria-label="Pasang aplikasi">
              <Download size={20} />
            </button>
          )}
          <ThemeToggle />
          <div className="relative" ref={notifRef}>
            <button
              className="relative p-2 rounded-lg text-ink-700 hover:bg-slate-100"
              onClick={() => (notif.open ? setNotif((n) => ({ ...n, open: false })) : loadNotif())}
              aria-label="Notifikasi"
            >
              <Bell size={20} />
              {notif.unread > 0 && (
                <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {notif.unread > 9 ? '9+' : notif.unread}
                </span>
              )}
            </button>
          </div>

          <div className="relative" ref={menuRef}>
            <button
              className="flex items-center gap-2 pl-2 pr-1.5 py-1.5 rounded-xl hover:bg-slate-100"
              onClick={() => setMenu((v) => !v)}
            >
              <span className="w-8 h-8 rounded-full bg-brand-100 text-brand-700 font-bold text-xs flex items-center justify-center">
                {(user?.name || '?').split(' ').map((s) => s[0]).slice(0, 2).join('')}
              </span>
              <span className="hidden sm:block text-left leading-tight">
                <span className="block text-xs font-semibold text-ink-900">{user?.name}</span>
                <span className="block text-[11px] text-ink-500">{user?.role_label}</span>
              </span>
              <ChevronDown size={14} className="text-ink-500 hidden sm:block" />
            </button>
            {menu && (
              <div className="absolute right-0 mt-2 w-52 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5">
                <Link to="/settings" className="flex items-center gap-2 px-4 py-2 text-sm text-ink-700 hover:bg-slate-50">
                  <Settings size={16} /> Pengaturan
                </Link>
                <button onClick={doLogout} className="w-full flex items-center gap-2 px-4 py-2 text-sm text-rose-600 hover:bg-rose-50">
                  <LogOut size={16} /> Keluar
                </button>
              </div>
            )}
          </div>
        </header>

        {notif.open && (
          <div ref={notifPanelRef} className="no-print border-b border-slate-200 bg-white/90 backdrop-blur px-4 py-3 sm:px-6">
            <div className="mx-auto flex max-w-[1400px] justify-end">
              <div className="w-80 max-w-full bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                  <p className="text-sm font-bold">Notifikasi</p>
                  <button className="text-xs text-brand-700 hover:underline" onClick={markRead}>Tandai dibaca</button>
                </div>
                <div className="max-h-80 overflow-y-auto">
                  {notif.data.length === 0 && <p className="px-4 py-8 text-center text-sm text-ink-500">Tidak ada notifikasi.</p>}
                  {notif.data.map((n) => (
                    <div key={n.id} className={`px-4 py-3 border-b border-slate-50 ${!n.read_at ? 'bg-brand-50/40' : ''}`}>
                      <p className="text-sm font-semibold text-ink-900">{n.title}</p>
                      {n.body && <p className="text-xs text-ink-500 mt-0.5">{n.body}</p>}
                      <p className="text-[11px] text-ink-500 mt-1">{formatDateTime(n.created_at)}</p>
                    </div>
                  ))}
                </div>
                <div className="border-t border-slate-100 px-4 py-3 bg-slate-50/70 dark:bg-slate-50">
                  {pushState.available ? (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink-900 flex items-center gap-1.5">
                          <span className={`inline-block w-2 h-2 rounded-full ${pushState.subscribed ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                          Notifikasi push {pushState.subscribed ? 'aktif' : 'mati'}
                        </p>
                        <p className="text-[11px] text-ink-500 mt-0.5 leading-snug">
                          {pushState.subscribed
                            ? 'Perangkat ini menerima pemberitahuan meski aplikasi tertutup.'
                            : 'Terima pemberitahuan meski aplikasi sedang tertutup.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        className={`btn ${pushState.subscribed ? 'btn-secondary' : 'btn-primary'} !px-3 !py-2 text-xs shrink-0`}
                        onClick={togglePush}
                        disabled={pushBusy}
                      >
                        <BellRing size={14} /> {pushBusy ? 'Memproses…' : pushState.subscribed ? 'Matikan' : 'Aktifkan'}
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-ink-500 flex items-center gap-1.5">
                      <BellRing size={13} /> Notifikasi push aktif setelah aplikasi diakses lewat HTTPS (versi produksi).
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {!drawer && <MobileTabBar />}
        <main data-page className="p-4 sm:p-6 pb-24 lg:pb-8 max-w-[1400px] mx-auto overflow-x-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
