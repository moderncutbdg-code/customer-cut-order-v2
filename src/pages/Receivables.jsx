import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Clock, MessageCircle, RotateCcw, Search, Users, Wallet } from 'lucide-react'
import { api } from '../api'
import { Badge, EmptyState, KpiCard, LoadingBlock, PageHeader, useToast } from '../components/ui'
import { DEFAULT_WA, fillTemplate, formatDate, rupiah, waLink } from '../utils'
import { useBusiness } from '../business'

const BUCKETS = [
  { key: 'd0_30', label: '0–30 hari', tone: 'amber' },
  { key: 'd31_60', label: '31–60 hari', tone: 'amber' },
  { key: 'd61_90', label: '61–90 hari', tone: 'rose' },
  { key: 'd90', label: '> 90 hari', tone: 'rose' },
]
const DEFAULT_FILTERS = { bucket: 'semua', sort: 'oldest', view: 'order' }

function ageBadge(days) {
  if (days > 90) return <Badge tone="rose">{days} hari</Badge>
  if (days > 30) return <Badge tone="amber">{days} hari</Badge>
  return <Badge tone="slate">{days} hari</Badge>
}

export default function Receivables() {
  const [data, setData] = useState(null)
  const [q, setQ] = useState('')
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const toast = useToast()
  const biz = useBusiness()
  const reminderTemplate = biz.templates?.reminder || DEFAULT_WA.reminder

  useEffect(() => {
    let alive = true
    api('/receivables')
      .then((res) => { if (alive) setData(res) })
      .catch((e) => toast.error(e.message))
    return () => { alive = false }
  }, [])

  const setFilter = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }))
  const isDefault = Object.keys(DEFAULT_FILTERS).every((k) => filters[k] === DEFAULT_FILTERS[k]) && !q

  const rows = useMemo(() => {
    if (!data) return []
    const term = q.trim().toLowerCase()
    const list = data.rows.filter((r) => {
      if (filters.bucket !== 'semua' && r.bucket !== filters.bucket) return false
      if (term && !(`${r.customer_name} ${r.order_no} ${r.design || ''} ${r.customer_phone || ''}`.toLowerCase().includes(term))) return false
      return true
    })
    const byName = (a, b) => a.customer_name.localeCompare(b.customer_name, 'id', { sensitivity: 'base' })
    return [...list].sort((a, b) => {
      if (filters.sort === 'largest') return b.due - a.due || b.age_days - a.age_days
      if (filters.sort === 'newest') return a.age_days - b.age_days
      if (filters.sort === 'name') return byName(a, b)
      return b.age_days - a.age_days || b.due - a.due
    })
  }, [data, q, filters])

  const customers = useMemo(() => {
    if (!data) return []
    const term = q.trim().toLowerCase()
    return data.customers.filter((c) => !term || `${c.customer_name} ${c.customer_phone || ''}`.toLowerCase().includes(term))
  }, [data, q])

  const waForOrder = (r) => waLink(r.customer_phone, fillTemplate(reminderTemplate, {
    nama: r.customer_name, usaha: biz.name, order: r.order_no, total: rupiah(r.total), sisa: rupiah(r.due),
  }))
  const waForCustomer = (c) => waLink(c.customer_phone, fillTemplate(reminderTemplate, {
    nama: c.customer_name, usaha: biz.name, order: `${c.order_count} order`, total: rupiah(c.total), sisa: rupiah(c.total),
  }))

  return (
    <div>
      <PageHeader title="Piutang" subtitle="Daftar tagihan customer yang belum lunas beserta umur piutangnya." />

      {!data ? <LoadingBlock variant="page" /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard label="Total piutang" value={rupiah(data.summary.total)} icon={Wallet} tone="rose" hint="Sisa tagihan belum lunas" />
            <KpiCard label="Order belum lunas" value={data.summary.order_count} icon={Clock} tone="amber" hint="Belum dibayar penuh" />
            <KpiCard label="Customer menunggak" value={data.summary.customer_count} icon={Users} tone="brand" hint="Punya sisa tagihan" />
            <KpiCard label="Lewat 90 hari" value={rupiah(data.summary.overdue_90)} icon={AlertTriangle} tone="rose" hint="Prioritas penagihan" />
          </div>

          <div className="card p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-500 mb-3">Umur piutang</p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {BUCKETS.map((b) => (
                <button key={b.key} type="button"
                  onClick={() => setFilters((f) => ({ ...f, bucket: f.bucket === b.key ? 'semua' : b.key }))}
                  className={`text-left rounded-xl border p-3 transition ${
                    filters.bucket === b.key ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:bg-slate-50'
                  }`}>
                  <p className="text-[11px] font-semibold text-ink-500">{b.label}</p>
                  <p className={`text-sm font-bold tabular-nums mt-0.5 ${b.tone === 'rose' ? 'text-rose-600' : 'text-amber-700'}`}>
                    {rupiah(data.aging[b.key])}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div className="card p-3 sm:p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="label" htmlFor="receivable-search">Cari piutang</label>
                <div className="relative">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
                  <input id="receivable-search" className="input pl-9" placeholder="Nama, order, desain…" value={q} onChange={(e) => setQ(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="receivable-bucket">Umur piutang</label>
                <select id="receivable-bucket" className="input" value={filters.bucket} onChange={setFilter('bucket')}>
                  <option value="semua">Semua umur</option>
                  {BUCKETS.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="receivable-view">Tampilan</label>
                <select id="receivable-view" className="input" value={filters.view} onChange={setFilter('view')}>
                  <option value="order">Per order</option>
                  <option value="customer">Per customer</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="receivable-sort">Urutkan</label>
                <select id="receivable-sort" className="input" value={filters.sort} onChange={setFilter('sort')} disabled={filters.view === 'customer'}>
                  <option value="oldest">Paling lama</option>
                  <option value="newest">Paling baru</option>
                  <option value="largest">Sisa terbesar</option>
                  <option value="name">Nama A–Z</option>
                </select>
              </div>
            </div>
            {!isDefault && (
              <div className="mt-3">
                <button type="button" className="btn-secondary" onClick={() => { setFilters(DEFAULT_FILTERS); setQ('') }}>
                  <RotateCcw size={14} /> Reset filter
                </button>
              </div>
            )}
          </div>

          {filters.view === 'customer' ? (
            customers.length === 0 ? (
              <EmptyState title="Tidak ada piutang" description="Tidak ada tagihan customer yang cocok dengan filter ini." />
            ) : (
              <div className="table-wrap max-w-full">
                <p className="px-3 sm:px-4 pt-3 pb-2 text-xs text-ink-500">Menampilkan {customers.length} customer menunggak</p>
                <table className="w-full">
                  <thead className="bg-slate-50/80 border-b border-slate-100">
                    <tr>
                      <th className="th">Customer</th>
                      <th className="th text-center hidden sm:table-cell">Order belum lunas</th>
                      <th className="th text-right">Sisa piutang</th>
                      <th className="th text-right hidden sm:table-cell">Umur tertua</th>
                      <th className="th"><span className="sr-only">Aksi</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customers.map((c) => (
                      <tr key={c.customer_id} className="hover:bg-slate-50/60">
                        <td className="td">
                          <Link to={`/customers/${c.customer_id}`} className="font-semibold text-brand-700 hover:underline">{c.customer_name}</Link>
                          <p className="text-[11px] text-ink-500">{c.customer_phone || 'Tanpa nomor telepon'}</p>
                          <p className="sm:hidden mt-1 text-[11px] text-ink-500">{c.order_count} order · {c.age_days} hari</p>
                        </td>
                        <td className="td text-center hidden sm:table-cell">{c.order_count}</td>
                        <td className="td text-right tabular-nums font-semibold text-rose-600">{rupiah(c.total)}</td>
                        <td className="td text-right hidden sm:table-cell">{ageBadge(c.age_days)}</td>
                        <td className="td">
                          <div className="flex items-center justify-end">
                            {c.customer_phone && (
                              <a href={waForCustomer(c)} target="_blank" rel="noreferrer"
                                className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50" title="Tagih via WhatsApp" aria-label={`Tagih ${c.customer_name} via WhatsApp`}>
                                <MessageCircle size={16} />
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : rows.length === 0 ? (
            <EmptyState title="Tidak ada piutang"
              description={data.rows.length === 0 ? 'Semua order sudah lunas.' : 'Tidak ada tagihan yang cocok dengan filter ini.'}
              action={!isDefault && <button type="button" className="btn-secondary" onClick={() => { setFilters(DEFAULT_FILTERS); setQ('') }}>
                <RotateCcw size={14} /> Reset filter</button>} />
          ) : (
            <div className="table-wrap max-w-full">
              <p className="px-3 sm:px-4 pt-3 pb-2 text-xs text-ink-500">Menampilkan {rows.length} dari {data.rows.length} order belum lunas</p>
              <table className="w-full">
                <thead className="bg-slate-50/80 border-b border-slate-100">
                  <tr>
                    <th className="th">Order</th>
                    <th className="th hidden sm:table-cell">Customer</th>
                    <th className="th hidden md:table-cell">Tanggal</th>
                    <th className="th text-right hidden md:table-cell">Total</th>
                    <th className="th text-right hidden md:table-cell">Dibayar</th>
                    <th className="th text-right">Sisa</th>
                    <th className="th text-right hidden sm:table-cell">Umur</th>
                    <th className="th"><span className="sr-only">Aksi</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className="td">
                        <Link to={`/orders/${r.id}`} className="font-semibold text-brand-700 hover:underline">{r.order_no}</Link>
                        <p className="text-[11px] text-ink-500">{r.design || '-'}</p>
                        <p className="sm:hidden mt-0.5 text-[11px] text-ink-500">
                          <Link to={`/customers/${r.customer_id}`} className="hover:underline">{r.customer_name}</Link> · {r.age_days} hari
                        </p>
                      </td>
                      <td className="td hidden sm:table-cell">
                        <Link to={`/customers/${r.customer_id}`} className="hover:underline">{r.customer_name}</Link>
                        <p className="text-[11px] text-ink-500">{r.customer_phone || '—'}</p>
                      </td>
                      <td className="td hidden md:table-cell whitespace-nowrap">{formatDate(r.created_at)}</td>
                      <td className="td text-right tabular-nums hidden md:table-cell">{rupiah(r.total)}</td>
                      <td className="td text-right tabular-nums hidden md:table-cell">{rupiah(r.paid)}</td>
                      <td className="td text-right tabular-nums font-semibold text-rose-600">{rupiah(r.due)}</td>
                      <td className="td text-right hidden sm:table-cell">{ageBadge(r.age_days)}</td>
                      <td className="td">
                        <div className="flex items-center justify-end">
                          {r.customer_phone && (
                            <a href={waForOrder(r)} target="_blank" rel="noreferrer"
                              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50" title="Tagih via WhatsApp" aria-label={`Tagih ${r.order_no} via WhatsApp`}>
                              <MessageCircle size={16} />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
