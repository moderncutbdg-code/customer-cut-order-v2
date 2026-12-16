import React, { useEffect, useMemo, useState } from 'react'
import { BarChart3, CalendarRange, FileDown, Printer, TrendingDown, TrendingUp, Wallet } from 'lucide-react'
import { api, downloadFile } from '../api'
import { EmptyState, KpiCard, LoadingBlock, PageHeader, useToast } from '../components/ui'
import { ProgressBar } from '../components/Chart'
import { formatDate, monthStartISO, rupiah, todayISO, num } from '../utils'

function DailyTrend({ data }) {
  const w = 800
  const h = 190
  const pad = { t: 12, r: 8, b: 22, l: 8 }
  const rows = data.length ? data : []
  const max = Math.max(1, ...rows.flatMap((d) => [d.revenue, d.expense]))
  const x = (i) => pad.l + (i / Math.max(rows.length - 1, 1)) * (w - pad.l - pad.r)
  const y = (v) => pad.t + (1 - v / max) * (h - pad.t - pad.b)
  const line = (key) => rows.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(d[key])}`).join(' ')
  const area = rows.length
    ? `${line('revenue')} L${x(rows.length - 1)},${h - pad.b} L${x(0)},${h - pad.b} Z`
    : ''
  const labelIdx = rows.length > 2 ? [0, Math.floor(rows.length / 2), rows.length - 1] : rows.map((_, i) => i)
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-48" preserveAspectRatio="none" role="img" aria-label="Grafik pendapatan harian">
      <defs>
        <linearGradient id="revfill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1b6ef5" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#1b6ef5" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <line key={f} x1={pad.l} x2={w - pad.r} y1={pad.t + f * (h - pad.t - pad.b)} y2={pad.t + f * (h - pad.t - pad.b)}
          stroke="#e2e8f0" strokeWidth="1" />
      ))}
      {rows.length > 0 && <path d={area} fill="url(#revfill)" />}
      {rows.length > 0 && <path d={line('revenue')} fill="none" stroke="#1b6ef5" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
      {rows.length > 0 && <path d={line('expense')} fill="none" stroke="#f59e0b" strokeWidth="2" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />}
      {labelIdx.map((i) => rows[i] && (
        <text key={i} x={x(i)} y={h - 6} fontSize="10" fill="#667085"
          textAnchor={i === 0 ? 'start' : i === rows.length - 1 ? 'end' : 'middle'}>
          {rows[i].date.slice(8, 10)}/{rows[i].date.slice(5, 7)}
        </text>
      ))}
    </svg>
  )
}

export default function Reports() {
  const toast = useToast()
  const [range, setRange] = useState({ from: monthStartISO(), to: todayISO() })
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      setData(await api(`/reports/summary?from=${range.from}&to=${range.to}`))
    } catch (e) { toast.error(e.message) } finally { setLoading(false) }
  }

  useEffect(() => { load() }, [range])

  const presets = [
    { label: 'Bulan ini', get: () => ({ from: monthStartISO(), to: todayISO() }) },
    { label: 'Bulan lalu', get: () => {
      const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1)
      return { from: d.toISOString().slice(0, 10), to: new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10) }
    } },
    { label: '30 hari', get: () => ({ from: new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10), to: todayISO() }) },
    { label: 'Tahun ini', get: () => ({ from: new Date().getFullYear() + '-01-01', to: todayISO() }) },
  ]

  const exportCsv = (type) => {
    const names = { orders: 'order', payments: 'pembayaran', expenses: 'pengeluaran', summary: 'laba-rugi' }
    downloadFile(`/reports/export?type=${type}&from=${range.from}&to=${range.to}`, `${names[type]}-${range.from}-${range.to}.csv`)
  }

  const methodTotal = (data?.byMethod || []).reduce((s, m) => s + m.total, 0)
  const maxService = Math.max(1, ...(data?.topServices || []).map((s) => s.total))

  return (
    <div>
      <PageHeader title="Laporan" subtitle="Pendapatan, pengeluaran, laba, dan rekap layanan."
        actions={<button className="btn-secondary no-print" onClick={() => window.print()}><Printer size={16} /> Cetak</button>} />

      <div className="card p-3 sm:p-4 mb-4 no-print">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center">
          <div className="flex items-center gap-2 flex-wrap">
            <CalendarRange size={16} className="text-ink-500" />
            <input type="date" className="input !w-auto" aria-label="Dari tanggal laporan" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
            <span className="text-sm text-ink-500">s/d</span>
            <input type="date" className="input !w-auto" aria-label="Sampai tanggal laporan" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {presets.map((p) => (
              <button key={p.label} className="btn-secondary btn-sm" onClick={() => setRange(p.get())}>{p.label}</button>
            ))}
          </div>
          <div className="lg:ml-auto flex gap-1.5 flex-wrap">
            <button className="btn-secondary btn-sm" onClick={() => exportCsv('summary')}><FileDown size={13} /> Laba rugi</button>
            <button className="btn-secondary btn-sm" onClick={() => exportCsv('orders')}><FileDown size={13} /> Order</button>
            <button className="btn-secondary btn-sm" onClick={() => exportCsv('payments')}><FileDown size={13} /> Pembayaran</button>
            <button className="btn-secondary btn-sm" onClick={() => exportCsv('expenses')}><FileDown size={13} /> Pengeluaran</button>
          </div>
        </div>
      </div>

      {loading || !data ? <LoadingBlock variant="page" /> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
            <KpiCard label="Pendapatan" value={rupiah(data.revenue)} icon={TrendingUp} tone="green"
              hint={`${data.revenue_count} transaksi terverifikasi`} />
            <KpiCard label="Pengeluaran" value={rupiah(data.expenses)} icon={TrendingDown} tone="rose"
              hint={`${data.expense_count} catatan`} />
            <KpiCard label="Laba bersih" value={rupiah(data.profit)} icon={Wallet} tone={data.profit >= 0 ? 'brand' : 'rose'}
              hint={`Margin ${data.margin}%`} />
            <KpiCard label="Piutang s/d periode" value={rupiah(data.total_receivable)} icon={BarChart3} tone="amber" hint="Belum dibayar" />
          </div>

          <div className="grid lg:grid-cols-3 gap-4 mb-4">
            <div className="lg:col-span-2 card p-5">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h2 className="font-bold text-ink-900">Arus pendapatan harian</h2>
                  <p className="text-xs text-ink-500">{formatDate(range.from)} – {formatDate(range.to)}</p>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-ink-500">
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-brand-600" /> Pendapatan</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Pengeluaran</span>
                </div>
              </div>
              {data.daily.length ? <DailyTrend data={data.daily} /> : <EmptyState title="Tidak ada data" />}
            </div>

            <div className="card p-5">
              <h2 className="font-bold text-ink-900 mb-3">Metode pembayaran</h2>
              <div className="space-y-3">
                {data.byMethod.map((m) => (
                  <div key={m.method}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="capitalize text-ink-700">{m.method === 'qris' ? 'QRIS' : m.method}</span>
                      <span className="font-semibold tabular-nums">{rupiah(m.total)}</span>
                    </div>
                    <ProgressBar value={m.total} max={methodTotal} tone={m.method === 'tunai' ? 'bg-emerald-500' : m.method === 'transfer' ? 'bg-brand-600' : 'bg-violet-500'} />
                  </div>
                ))}
                {data.byMethod.length === 0 && <p className="text-sm text-ink-500">Belum ada pembayaran.</p>}
              </div>
              <div className="mt-5 pt-4 border-t border-slate-100">
                <h3 className="font-bold text-ink-900 mb-2">Pengeluaran per kategori</h3>
                <div className="space-y-2">
                  {data.byCategory.slice(0, 6).map((c) => (
                    <div key={c.category} className="flex justify-between text-sm">
                      <span className="text-ink-700 truncate">{c.category}</span>
                      <span className="font-semibold tabular-nums">{rupiah(c.total)}</span>
                    </div>
                  ))}
                  {data.byCategory.length === 0 && <p className="text-sm text-ink-500">Belum ada pengeluaran.</p>}
                </div>
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-4 mb-4">
            <div className="card p-5">
              <h2 className="font-bold text-ink-900 mb-3">Ringkasan order</h2>
              <div className="grid grid-cols-2 gap-3 text-sm">
                {[
                  ['Order dibuat', data.orderStats.created],
                  ['Order selesai', data.orderStats.completed],
                  ['Dibatalkan', data.orderStats.cancelled],
                  ['Nilai order dibuat', rupiah(data.orderStats.value_created)],
                  ['Rata-rata penyelesaian', `${(data.orderStats.avg_days || 0).toFixed(1)} hari`],
                  ['Selesai terlambat', data.orderStats.late],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-slate-50 px-3 py-2.5">
                    <p className="text-[11px] text-ink-500">{label}</p>
                    <p className="font-bold text-ink-900">{value}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="card p-5">
              <h2 className="font-bold text-ink-900 mb-3">Layanan terlaris</h2>
              <div className="space-y-2.5">
                {data.topServices.slice(0, 6).map((s) => (
                  <div key={s.name}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-ink-700 truncate pr-2">{s.name}</span>
                      <span className="font-semibold tabular-nums shrink-0">{rupiah(s.total)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <ProgressBar value={s.total} max={maxService} tone="bg-brand-500" />
                      <span className="text-[11px] text-ink-500 whitespace-nowrap">{num(s.qty)} {s.unit || ''}</span>
                    </div>
                  </div>
                ))}
                {data.topServices.length === 0 && <p className="text-sm text-ink-500">Belum ada item.</p>}
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <div className="card overflow-hidden">
              <div className="px-5 py-4"><h2 className="font-bold text-ink-900">Customer teratas</h2></div>
              <div className="table-wrap">
                <table className="w-full">
                  <thead className="bg-slate-50/80 border-y border-slate-100">
                    <tr><th className="th">Customer</th><th className="th text-center">Order</th><th className="th text-right">Pembayaran</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.topCustomers.map((c) => (
                      <tr key={c.id}>
                        <td className="td font-medium">{c.name}</td>
                        <td className="td text-center">{c.orders}</td>
                        <td className="td text-right tabular-nums font-semibold">{rupiah(c.paid)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {data.topCustomers.length === 0 && <p className="px-5 pb-5 text-sm text-ink-500">Belum ada data.</p>}
              </div>
            </div>

            <div className="card overflow-hidden">
              <div className="px-5 py-4 flex items-center justify-between">
                <h2 className="font-bold text-ink-900">Piutang per customer</h2>
                <span className="badge bg-amber-100 text-amber-800">{rupiah(data.total_receivable)}</span>
              </div>
              <div className="table-wrap">
                <table className="w-full">
                  <thead className="bg-slate-50/80 border-y border-slate-100">
                    <tr><th className="th">Customer</th><th className="th">Telepon</th><th className="th text-right">Sisa</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.receivables.map((r) => (
                      <tr key={r.name}>
                        <td className="td font-medium">{r.name}</td>
                        <td className="td text-ink-500">{r.phone || '—'}</td>
                        <td className="td text-right font-semibold text-rose-600 tabular-nums">{rupiah(r.due)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {data.receivables.length === 0 && <p className="px-5 pb-5 text-sm text-emerald-700">Tidak ada piutang.</p>}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-ink-500 mt-4">
            Laporan dibuat {formatDate(data.generated_at)} · Pendapatan dihitung dari pembayaran terverifikasi; pengeluaran dari tanggal catat.
          </p>
        </>
      )}
    </div>
  )
}
