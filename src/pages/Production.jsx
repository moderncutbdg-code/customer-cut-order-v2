import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Clock, Factory, Play, Target, Timer, TriangleAlert, CalendarDays, ListChecks } from 'lucide-react'
import { api } from '../api'
import { BadgeFor, EmptyState, KpiCard, LoadingBlock, PageHeader, Spinner, useToast } from '../components/ui'
import { GroupedBars, ProgressBar } from '../components/Chart'
import { ORDER_STATUS, PRIORITY, UNIT_LABEL, formatDate, num, rupiah, todayISO, monthStartISO } from '../utils'
import { useAuth } from '../auth'

export default function Production() {
  const { can } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState('daily')
  const [date, setDate] = useState(todayISO())
  const [priority, setPriority] = useState('')
  const [showDone, setShowDone] = useState(false)
  const [work, setWork] = useState(null)
  const [perf, setPerf] = useState(null)
  const [range, setRange] = useState({ from: monthStartISO(), to: todayISO() })
  const [busyId, setBusyId] = useState(null)
  const [operators, setOperators] = useState([])

  const loadWork = async () => {
    try {
      const p = new URLSearchParams({ date })
      if (priority) p.set('priority', priority)
      p.set('status', showDone ? 'baru,proses,selesai' : 'baru,proses')
      setWork(await api(`/production?${p}`))
    } catch (e) { toast.error(e.message) }
  }
  const loadPerf = async () => {
    try {
      setPerf(await api(`/production/performance?from=${range.from}&to=${range.to}`))
    } catch (e) { toast.error(e.message) }
  }

  useEffect(() => { if (tab === 'daily') loadWork() }, [date, priority, showDone, tab])
  useEffect(() => { if (tab === 'performance') loadPerf() }, [range, tab])
  useEffect(() => {
    if (can('production.write')) api('/users').then((us) => setOperators(us.filter((u) => u.active))).catch(() => {})
  }, [])

  const setStatus = async (o, status) => {
    setBusyId(o.id)
    try {
      await api(`/orders/${o.id}/status`, { method: 'PATCH', body: { status } })
      toast.success(`${o.order_no} → ${ORDER_STATUS[status].label}.`)
      loadWork()
    } catch (e) { toast.error(e.message) } finally { setBusyId(null) }
  }

  const assignOperator = async (o, operatorId) => {
    try {
      await api(`/production/${o.id}/assign`, { method: 'PATCH', body: { operator_id: operatorId || null } })
      toast.success('Operator diperbarui.')
      loadWork()
    } catch (e) { toast.error(e.message) }
  }

  const totalQty = (work || []).reduce((s, o) => s + (o.qty || 0), 0)

  return (
    <div>
      <PageHeader title="Produksi" subtitle="Rekap kerja operator harian dan performa penyelesaian order." />

      <div className="flex gap-1 mb-4 bg-white p-1 rounded-xl border border-slate-200 w-fit">
        <button onClick={() => setTab('daily')} className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${tab === 'daily' ? 'tab-active' : 'text-ink-700 hover:bg-slate-50'}`}>
          Jadwal kerja
        </button>
        <button onClick={() => setTab('performance')} className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${tab === 'performance' ? 'tab-active' : 'text-ink-700 hover:bg-slate-50'}`}>
          Performa produksi
        </button>
      </div>

      {tab === 'daily' && (
        <>
          <div className="card p-3 sm:p-4 mb-4 flex flex-col sm:flex-row gap-2 sm:items-center">
            <div className="flex items-center gap-2">
              <CalendarDays size={16} className="text-ink-500" />
              <input type="date" className="input !w-auto" aria-label="Tanggal jadwal kerja" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <select className="input sm:!w-40" aria-label="Filter prioritas" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="">Semua prioritas</option>
              {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
            <label className="flex items-center gap-2 text-sm text-ink-700 select-none">
              <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="rounded border-slate-300 text-brand-600" />
              Tampilkan yang selesai
            </label>
            <div className="sm:ml-auto text-xs text-ink-500">
              {work ? `${work.length} order · ${num(totalQty)} total qty` : '…'}
            </div>
          </div>

          {!work ? <LoadingBlock variant="cards" /> : work.length === 0 ? (
            <div className="card"><EmptyState title="Tidak ada order pada tanggal ini" description="Order masuk jadwal bila tanggal produksi, tenggat, atau tanggal order dibuat sama dengan tanggal yang dipilih. Coba pilih tanggal lain." /></div>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {work.map((o) => {
                const late = o.is_late
                return (
                  <div key={o.id} className={`card p-4 border-l-4 ${late ? 'border-l-rose-400' : o.priority === 'tinggi' ? 'border-l-amber-400' : 'border-l-brand-300'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link to={`/orders/${o.id}`} className="font-bold text-brand-700 hover:underline">{o.order_no}</Link>
                          <BadgeFor map={ORDER_STATUS} value={o.status} />
                          <BadgeFor map={PRIORITY} value={o.priority} />
                        </div>
                        <p className="text-sm font-medium text-ink-900 mt-1">{o.customer_name}</p>
                        <p className="text-[11px] text-ink-500">{o.design || 'Tanpa desain'} · {o.material || '—'}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className={`text-xs font-semibold ${late ? 'text-rose-600' : 'text-ink-500'}`}>
                          <Clock size={12} className="inline mr-0.5" />
                          {o.production_date ? 'Produksi ' : o.deadline ? 'Deadline ' : 'Dibuat '}
                          {formatDate(o.production_date || o.deadline || o.created_at)}
                        </p>
                        <p className="text-[11px] text-ink-500">{num(o.qty)} {o.units || ''}</p>
                      </div>
                    </div>

                    <div className="mt-2.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-ink-700">
                      {o.items.map((it) => (
                        <span key={it.id} className="inline-block mr-3">
                          {it.service_name || 'Item'}: <b>{num(it.qty)}</b> {UNIT_LABEL[it.unit] || it.unit}
                        </span>
                      ))}
                    </div>

                    <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-2">
                      {can('production.write') ? (
                        <select className="input !py-1.5 !text-xs sm:!w-44" aria-label={`Operator untuk ${o.order_no}`} value={o.operator_id || ''} onChange={(e) => assignOperator(o, e.target.value)}>
                          <option value="">Belum ditugaskan</option>
                          {operators.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                        </select>
                      ) : (
                        <span className="text-xs text-ink-500">Operator: {o.operator_name || '—'}</span>
                      )}
                      {can('order.status') && (
                        <div className="flex gap-1.5 sm:ml-auto">
                          {o.status === 'baru' && (
                            <button className="btn-secondary btn-sm" disabled={busyId === o.id} onClick={() => setStatus(o, 'proses')}>
                              <Play size={13} /> Mulai
                            </button>
                          )}
                          {o.status !== 'selesai' && (
                            <button className="btn-primary btn-sm" disabled={busyId === o.id} onClick={() => setStatus(o, 'selesai')}>
                              {busyId === o.id ? <Spinner size={12} /> : <CheckCircle2 size={13} />} Selesai
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}

      {tab === 'performance' && !perf && <LoadingBlock variant="page" />}
      {tab === 'performance' && perf && (
        <div className="space-y-4">
          <div className="card p-3 sm:p-4 flex flex-col sm:flex-row gap-2 sm:items-center">
            <div className="flex items-center gap-2">
              <input type="date" className="input !w-auto" aria-label="Dari tanggal performa" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
              <span className="text-ink-500 text-sm">s/d</span>
              <input type="date" className="input !w-auto" aria-label="Sampai tanggal performa" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
            </div>
            <div className="sm:ml-auto flex gap-1.5">
              <button className="btn-secondary btn-sm" onClick={() => setRange({ from: monthStartISO(), to: todayISO() })}>Bulan ini</button>
              <button className="btn-secondary btn-sm" onClick={() => {
                const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1)
                const from = d.toISOString().slice(0, 10)
                const end = new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10)
                setRange({ from, to: end })
              }}>Bulan lalu</button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Order selesai" value={perf.completion.completed} icon={CheckCircle2} tone="green" />
            <KpiCard label="Rata-rata penyelesaian" value={`${perf.completion.avg_days} hari`} icon={Timer} tone="brand" />
            <KpiCard label="Tepat waktu" value={`${perf.completion.on_time_rate}%`} icon={Target} tone="sky"
              hint={`${perf.completion.on_time} dari ${perf.completion.completed} order`} />
            <KpiCard label="Terlambat" value={perf.overdue.length} icon={TriangleAlert} tone={perf.overdue.length ? 'rose' : 'slate'} hint="Sedang berjalan" />
          </div>

          <div className="grid lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 card p-5">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-bold text-ink-900">Order selesai per hari</h2>
                  <p className="text-xs text-ink-500">{formatDate(range.from)} – {formatDate(range.to)}</p>
                </div>
              </div>
              {perf.completedByDay.length ? (
                <GroupedBars data={perf.completedByDay.map((d) => ({ ...d, label: d.date.slice(8, 10) + '/' + d.date.slice(5, 7) }))}
                  keys={[{ key: 'count', label: 'Order selesai', color: '#1b6ef5' }]} valueFormat={(v) => `${v} order`} />
              ) : (
                <p className="text-sm text-ink-500 py-10 text-center">Belum ada order selesai pada periode ini.</p>
              )}
            </div>

            <div className="card p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-ink-900">Target bulan ini</h2>
                <Target size={18} className="text-ink-500" />
              </div>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="text-3xl font-extrabold">{perf.target.completed_this_month}</span>
                <span className="text-sm text-ink-500">/ {perf.target.monthly} order</span>
              </div>
              <div className="mt-3"><ProgressBar value={perf.target.completed_this_month} max={perf.target.monthly}
                tone={perf.target.percent >= 100 ? 'bg-emerald-500' : 'bg-brand-600'} /></div>
              <p className="text-xs text-ink-500 mt-1.5">{perf.target.percent}% tercapai</p>
              <div className="mt-4 pt-3 border-t border-slate-100">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-500 mb-2">Desain terbanyak</p>
                {perf.topDesigns.map((d) => (
                  <div key={d.design} className="flex justify-between text-sm py-0.5">
                    <span className="text-ink-700 truncate">{d.design}</span><span className="font-semibold">{d.count}</span>
                  </div>
                ))}
                {perf.topDesigns.length === 0 && <p className="text-sm text-ink-500">—</p>}
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-500 mb-2">Layanan terlaris</p>
                {(perf.topServices || []).map((s) => (
                  <div key={s.name} className="py-0.5">
                    <div className="flex justify-between text-sm gap-2">
                      <span className="text-ink-700 truncate">{s.name}</span>
                      <span className="font-semibold shrink-0">{s.orders} order</span>
                    </div>
                    <p className="text-[11px] text-ink-500">{s.qty} jumlah · {rupiah(s.total)}</p>
                  </div>
                ))}
                {(perf.topServices || []).length === 0 && <p className="text-sm text-ink-500">—</p>}
              </div>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="px-5 py-4"><h2 className="font-bold text-ink-900">Produktivitas operator</h2></div>
            <div className="table-wrap">
              <table className="w-full min-w-[640px]">
                <thead className="bg-slate-50/80 border-y border-slate-100">
                  <tr>
                    <th className="th">Operator</th>
                    <th className="th text-center">Selesai</th>
                    <th className="th text-center">Tepat waktu</th>
                    <th className="th text-center">Rata-rata hari</th>
                    <th className="th text-center">Sedang dikerjakan</th>
                    <th className="th text-right">Nilai selesai</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {perf.operators.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/60">
                      <td className="td font-medium">{u.name}<p className="text-[11px] text-ink-500">{u.role}</p></td>
                      <td className="td text-center font-semibold">{u.completed}</td>
                      <td className="td text-center">{u.completed ? `${Math.round((u.on_time / u.completed) * 100)}%` : '—'}</td>
                      <td className="td text-center">{u.avg_days ? u.avg_days.toFixed(1) : '—'}</td>
                      <td className="td text-center">{u.active}</td>
                      <td className="td text-right tabular-nums">{rupiah(u.value_done)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {perf.unassigned > 0 && (
              <p className="px-5 py-3 text-xs text-amber-700 bg-amber-50 border-t border-amber-100">
                {perf.unassigned} order aktif belum memiliki operator.
              </p>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="px-5 py-4 flex items-center justify-between">
              <h2 className="font-bold text-ink-900">Order terlambat</h2>
              <span className="badge bg-rose-100 text-rose-700">{perf.overdue.length}</span>
            </div>
            {perf.overdue.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-ink-500">Tidak ada order yang melewati deadline.</p>
            ) : (
              <div className="table-wrap">
                <table className="w-full min-w-[620px]">
                  <thead className="bg-slate-50/80 border-y border-slate-100">
                    <tr>
                      <th className="th">Order</th>
                      <th className="th">Customer</th>
                      <th className="th">Desain</th>
                      <th className="th">Operator</th>
                      <th className="th">Deadline</th>
                      <th className="th text-right">Terlambat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {perf.overdue.map((o) => (
                      <tr key={o.id}>
                        <td className="td"><Link to={`/orders/${o.id}`} className="font-semibold text-brand-700 hover:underline">{o.order_no}</Link></td>
                        <td className="td">{o.customer_name}</td>
                        <td className="td text-ink-500">{o.design || '—'}</td>
                        <td className="td">{o.operator_name || '—'}</td>
                        <td className="td">{formatDate(o.deadline)}</td>
                        <td className="td text-right font-semibold text-rose-600">{o.days_late} hari</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
