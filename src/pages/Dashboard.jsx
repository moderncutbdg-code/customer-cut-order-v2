import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight, AlertTriangle, CalendarClock, CircleDollarSign, ClipboardList, Factory, TrendingDown,
  TrendingUp, Wallet, Users, Target, MessageCircle,
} from 'lucide-react'
import { api } from '../api'
import { KpiCard, LoadingBlock, BadgeFor, useToast } from '../components/ui'
import { GroupedBars, ProgressBar } from '../components/Chart'
import { ORDER_STATUS, PAYMENT_STATE, PRIORITY, formatDate, formatDateTime, rupiah, waLink } from '../utils'
import { useAuth } from '../auth'

export default function Dashboard() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const { user } = useAuth()
  const toast = useToast()

  const load = async () => {
    try {
      setData(await api('/dashboard'))
    } catch (e) {
      setError(e.message)
    }
  }

  useEffect(() => { load() }, [])

  if (error) return <div className="card p-6 text-sm text-rose-600">{error}</div>
  if (!data) return <LoadingBlock variant="page" rows={5} />

  const { stats, series, aging, overdue, recentOrders, topCustomers, warnings, pendingPayments, monthly_target } = data
  const warningCount =
    warnings.completed_with_balance.length + warnings.no_items.length + warnings.negative_total.length
  const targetPct = monthly_target ? Math.round((stats.completed_month / monthly_target) * 100) : 0

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-600">Dashboard</p>
          <p className="text-sm text-ink-500 mt-1">{new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          <h1 className="text-xl sm:text-2xl font-bold text-ink-900 mt-0.5">Selamat datang, {user?.name?.split(' ')[0]}</h1>
        </div>
        <div className="flex gap-2">
          <Link to="/orders/new" className="btn-primary"><ClipboardList size={16} /> Order baru</Link>
          <Link to="/reports" className="btn-secondary"><TrendingUp size={16} /> Laporan</Link>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Pendapatan bulan ini" value={rupiah(stats.revenue_month)} icon={CircleDollarSign} tone="green"
          hint={`Masuk hari ini ${rupiah(stats.revenue_today)}`} />
        <KpiCard label="Piutang berjalan" value={rupiah(stats.receivables)} icon={Wallet} tone="amber"
          hint={`${stats.active_orders} order aktif · saldo customer ${rupiah(stats.customer_credit || 0)}`} />
        <KpiCard label="Order bulan ini" value={stats.orders_month} icon={ClipboardList} tone="brand"
          hint={`${stats.completed_month} selesai · ${stats.overdue_orders} terlambat`} />
        <KpiCard label="Pengeluaran bulan ini" value={rupiah(stats.expense_month)} icon={TrendingDown} tone="rose"
          hint={`Customer aktif: ${stats.customers}`} />
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 card p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-bold text-ink-900">Pendapatan vs pengeluaran</h2>
              <p className="text-xs text-ink-500">Enam bulan terakhir</p>
            </div>
            <Link to="/reports" className="text-xs text-brand-700 font-semibold flex items-center gap-1 hover:underline">
              Lihat laporan <ArrowRight size={13} />
            </Link>
          </div>
          <GroupedBars
            data={series}
            keys={[
              { key: 'revenue', label: 'Pendapatan', color: '#1b6ef5' },
              { key: 'expense', label: 'Pengeluaran', color: '#f59e0b' },
            ]}
          />
        </div>

        <div className="card p-5 flex flex-col">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-ink-900">Target produksi</h2>
            <Target size={18} className="text-ink-500" />
          </div>
          <p className="text-xs text-ink-500 mt-0.5">Order selesai bulan ini</p>
          <div className="mt-4 flex items-baseline gap-1.5">
            <span className="text-3xl font-extrabold text-ink-900">{stats.completed_month}</span>
            <span className="text-sm text-ink-500">/ {monthly_target} order</span>
          </div>
          <div className="mt-3">
            <ProgressBar value={stats.completed_month} max={monthly_target}
              tone={targetPct >= 100 ? 'bg-emerald-500' : targetPct >= 60 ? 'bg-brand-600' : 'bg-amber-500'} />
            <p className="text-xs text-ink-500 mt-1.5">{targetPct}% dari target bulan ini</p>
          </div>
          <div className="mt-auto pt-4 mt-4 border-t border-slate-100 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-ink-500">Order aktif</span>
              <span className="font-semibold">{stats.active_orders}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-500">Terlambat</span>
              <span className={`font-semibold ${stats.overdue_orders ? 'text-rose-600' : ''}`}>{stats.overdue_orders}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-500">Perlu tinjau bayar</span>
              <span className="font-semibold">{stats.pending_payments}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 card overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-4 pb-3">
            <h2 className="font-bold text-ink-900">Order terbaru</h2>
            <Link to="/orders" className="text-xs text-brand-700 font-semibold flex items-center gap-1 hover:underline">
              Semua order <ArrowRight size={13} />
            </Link>
          </div>
          <div className="table-wrap">
            <table className="w-full">
              <thead className="bg-slate-50/80 border-y border-slate-100">
                <tr>
                  <th className="th">Order</th>
                  <th className="th">Customer</th>
                  <th className="th hidden sm:table-cell">Deadline</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/60">
                    <td className="td">
                      <Link to={`/orders/${o.id}`} className="font-semibold text-brand-700 hover:underline">{o.order_no}</Link>
                      <p className="text-[11px] text-ink-500 truncate max-w-[140px]">{o.design || 'Tanpa desain'}</p>
                    </td>
                    <td className="td">{o.customer_name}</td>
                    <td className="td hidden sm:table-cell text-ink-500">{formatDate(o.deadline)}</td>
                    <td className="td"><BadgeFor map={ORDER_STATUS} value={o.status} /></td>
                    <td className="td text-right font-semibold tabular-nums">{rupiah(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-ink-900">Perlu perhatian</h2>
            {warningCount > 0 && <span className="badge bg-rose-100 text-rose-700">{warningCount}</span>}
          </div>
          <div className="space-y-2.5 text-sm">
            {warnings.completed_with_balance.slice(0, 3).map((w) => (
              <Link key={w.id} to={`/orders/${w.id}`} className="flex gap-2.5 rounded-xl bg-amber-50 p-2.5 hover:bg-amber-100/70">
                <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-semibold text-ink-900 text-[13px]">{w.order_no} selesai, masih ada tagihan</p>
                  <p className="text-[11px] text-ink-500 truncate">{w.customer_name} · sisa {rupiah(w.balance)}</p>
                </div>
              </Link>
            ))}
            {overdue.slice(0, 2).map((o) => (
              <Link key={o.id} to={`/orders/${o.id}`} className="flex gap-2.5 rounded-xl bg-rose-50 p-2.5 hover:bg-rose-100/70">
                <CalendarClock size={16} className="text-rose-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-semibold text-ink-900 text-[13px]">{o.order_no} lewat {o.days_late} hari</p>
                  <p className="text-[11px] text-ink-500 truncate">{o.customer_name} · {o.design || 'Tanpa desain'}</p>
                </div>
              </Link>
            ))}
            {pendingPayments.slice(0, 2).map((p) => (
              <Link key={p.id} to="/payments?tab=review" className="flex gap-2.5 rounded-xl bg-sky-50 p-2.5 hover:bg-sky-100/70">
                <CircleDollarSign size={16} className="text-sky-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-semibold text-ink-900 text-[13px]">Pembayaran {p.code} perlu ditinjau</p>
                  <p className="text-[11px] text-ink-500 truncate">{p.customer_name} · {rupiah(p.amount)}</p>
                </div>
              </Link>
            ))}
            {warningCount === 0 && pendingPayments.length === 0 && overdue.length === 0 && (
              <p className="text-sm text-ink-500 py-4 text-center">Semua order dalam kondisi wajar.</p>
            )}
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="card overflow-hidden">
          <div className="px-5 pt-4 pb-3 flex items-center justify-between">
            <div>
              <h2 className="font-bold text-ink-900">Umur piutang</h2>
              <p className="text-xs text-ink-500">Berdasarkan tanggal order</p>
            </div>
            <Users size={18} className="text-ink-500" />
          </div>
          <div className="table-wrap">
            <table className="w-full">
              <thead className="bg-slate-50/80 border-y border-slate-100">
                <tr>
                  <th className="th">Customer</th>
                  <th className="th text-right">0–30</th>
                  <th className="th text-right">31–60</th>
                  <th className="th text-right">&gt;60</th>
                  <th className="th text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {aging.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/60">
                    <td className="td">
                      <Link to={`/customers/${a.id}`} className="font-medium hover:text-brand-700">{a.name}</Link>
                    </td>
                    <td className="td text-right tabular-nums">{a.d0_30 ? rupiah(a.d0_30, true) : '—'}</td>
                    <td className="td text-right tabular-nums">{a.d31_60 ? rupiah(a.d31_60, true) : '—'}</td>
                    <td className={`td text-right tabular-nums ${a.d61_90 + a.d90 > 0 ? 'text-rose-600 font-semibold' : ''}`}>
                      {a.d61_90 + a.d90 ? rupiah(a.d61_90 + a.d90, true) : '—'}
                    </td>
                    <td className="td text-right font-semibold tabular-nums">{rupiah(a.total)}</td>
                  </tr>
                ))}
                {aging.length === 0 && (
                  <tr><td colSpan={5} className="td text-center text-ink-500 py-8">Tidak ada piutang tertunggak.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-4">
          <div className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-ink-900">Deadline terlewat</h2>
              <Link to="/production" className="text-xs text-brand-700 font-semibold hover:underline">Rekap produksi</Link>
            </div>
            <div className="space-y-2">
              {overdue.map((o) => (
                <div key={o.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2.5">
                  <div className="min-w-0">
                    <Link to={`/orders/${o.id}`} className="text-sm font-semibold text-brand-700 hover:underline">{o.order_no}</Link>
                    <p className="text-[11px] text-ink-500 truncate">{o.customer_name} · {o.design || 'Tanpa desain'}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <BadgeFor map={PRIORITY} value={o.priority} />
                    <span className="text-[11px] font-semibold text-rose-600">+{o.days_late}h</span>
                    {o.phone && (
                      <a href={waLink(o.phone, `Halo ${o.customer_name}, order ${o.order_no} sedang kami proses.`)} target="_blank" rel="noreferrer"
                        className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100" title="Chat WhatsApp">
                        <MessageCircle size={14} />
                      </a>
                    )}
                  </div>
                </div>
              ))}
              {overdue.length === 0 && <p className="text-sm text-ink-500 py-3">Tidak ada order yang terlambat.</p>}
            </div>
          </div>

          <div className="card p-5">
            <h2 className="font-bold text-ink-900 mb-3">Customer teratas</h2>
            <div className="space-y-2.5">
              {topCustomers.map((c, i) => (
                <div key={c.id} className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-full bg-slate-100 text-[11px] font-bold text-ink-500 flex items-center justify-center shrink-0">{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <Link to={`/customers/${c.id}`} className="text-sm font-medium hover:text-brand-700 truncate block">{c.name}</Link>
                    <p className="text-[11px] text-ink-500">{c.order_count} order</p>
                  </div>
                  <span className="text-sm font-semibold tabular-nums">{rupiah(c.total_value, true)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {warnings.no_items.length > 0 && (
        <div className="card p-4 flex items-start gap-3 border-amber-200 bg-amber-50/50">
          <AlertTriangle size={18} className="text-amber-600 mt-0.5 shrink-0" />
          <div className="text-sm">
            <p className="font-semibold text-amber-900">{warnings.no_items.length} order tanpa item</p>
            <p className="text-amber-800/80 text-xs mt-0.5">
              {warnings.no_items.map((w) => w.order_no).join(', ')} — lengkapi item agar total tagihan benar.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
