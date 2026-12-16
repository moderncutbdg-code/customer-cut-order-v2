import React, { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus, Search, SlidersHorizontal, X, ClipboardList, MessageCircle } from 'lucide-react'
import { api } from '../api'
import { BadgeFor, EmptyState, LoadingBlock, PageHeader, Pagination, useToast } from '../components/ui'
import { ORDER_STATUS, PAYMENT_STATUS, PRIORITY, formatDate, rupiah, waLink, todayISO } from '../utils'
import { useAuth } from '../auth'

const EMPTY = { q: '', customer_id: '', status: '', payment_status: '', design: '', from: '', to: '', priority: '' }

export default function Orders() {
  const [params, setParams] = useSearchParams()
  const [filters, setFilters] = useState({ ...EMPTY, ...Object.fromEntries(params) })
  const [showFilters, setShowFilters] = useState(!!(params.get('payment_status') || params.get('from') || params.get('design')))
  const [customers, setCustomers] = useState([])
  const [rows, setRows] = useState(null)
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState({ key: 'created_at', dir: 'desc' })
  const [loading, setLoading] = useState(true)
  const { can } = useAuth()
  const toast = useToast()

  useEffect(() => {
    api('/customers').then(setCustomers).catch(() => {})
  }, [])

  // Pencarian cepat dari header: /orders?q=… langsung mengisi filter.
  const urlQ = params.get('q') || ''
  useEffect(() => {
    if (!urlQ) return
    setPage(1)
    setFilters((f) => (f.q === urlQ ? f : { ...f, q: urlQ }))
  }, [urlQ])

  const query = useMemo(() => {
    const p = new URLSearchParams()
    Object.entries(filters).forEach(([k, v]) => v && p.set(k, v))
    p.set('page', page)
    p.set('limit', 20)
    p.set('sort', sort.key)
    p.set('dir', sort.dir)
    return p.toString()
  }, [filters, page, sort])

  useEffect(() => {
    let alive = true
    setLoading(true)
    api(`/orders?${query}`)
      .then((res) => {
        if (!alive) return
        setRows(res.data)
        setTotal(res.total)
      })
      .catch((e) => toast.error(e.message))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [query])

  const set = (k, v) => {
    setPage(1)
    setFilters((f) => ({ ...f, [k]: v }))
  }
  const applyNow = (next) => {
    const p = new URLSearchParams()
    Object.entries(next).forEach(([k, v]) => v && p.set(k, v))
    setParams(p)
  }
  const reset = () => {
    setFilters({ ...EMPTY })
    setPage(1)
    applyNow({})
  }

  const toggleSort = (key) => {
    setSort((s) => ({ key, dir: s.key === key && s.dir === 'desc' ? 'asc' : 'desc' }))
  }

  const activeFilterCount = Object.entries(filters).filter(([k, v]) => v && k !== 'q').length

  return (
    <div>
      <PageHeader
        title="Order"
        subtitle="Semua order laser cutting, status produksi, dan pembayaran."
        actions={can('order.write') && (
          <Link to="/orders/new" className="btn-primary"><Plus size={16} /> Order baru</Link>
        )}
      />

      <div className="card">
        <div className="p-3 sm:p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
            <input
              className="input pl-9" aria-label="Cari order" placeholder="Cari no. order, desain, bahan, customer…"
              value={filters.q}
              onChange={(e) => set('q', e.target.value)}
            />
          </div>
          <button
            className={`btn-secondary ${activeFilterCount ? '!border-brand-300 !bg-brand-50 !text-brand-700' : ''}`}
            onClick={() => setShowFilters((v) => !v)}
          >
            <SlidersHorizontal size={16} /> Filter {activeFilterCount > 0 && <span className="badge bg-brand-600 text-white">{activeFilterCount}</span>}
          </button>
        </div>

        {showFilters && (
          <div className="p-3 sm:p-4 bg-slate-50/60 border-b border-slate-100">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className="label">Customer</label>
                <select className="input" aria-label="Filter customer" value={filters.customer_id} onChange={(e) => set('customer_id', e.target.value)}>
                  <option value="">Semua customer</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Status produksi</label>
                <select className="input" aria-label="Status produksi" value={filters.status} onChange={(e) => set('status', e.target.value)}>
                  <option value="">Semua status</option>
                  {Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Status pembayaran</label>
                <select className="input" aria-label="Status pembayaran" value={filters.payment_status} onChange={(e) => set('payment_status', e.target.value)}>
                  <option value="">Semua</option>
                  <option value="lunas">Lunas</option>
                  <option value="sebagian">DP / sebagian</option>
                  <option value="belum">Belum bayar</option>
                </select>
              </div>
              <div>
                <label className="label">Prioritas</label>
                <select className="input" aria-label="Prioritas" value={filters.priority} onChange={(e) => set('priority', e.target.value)}>
                  <option value="">Semua</option>
                  {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Desain</label>
                <input className="input" aria-label="Filter desain" placeholder="mis. bunga" value={filters.design} onChange={(e) => set('design', e.target.value)} />
              </div>
              <div>
                <label className="label">Dari tanggal</label>
                <input type="date" className="input" aria-label="Dari tanggal" value={filters.from} onChange={(e) => set('from', e.target.value)} />
              </div>
              <div>
                <label className="label">Sampai tanggal</label>
                <input type="date" className="input" aria-label="Sampai tanggal" value={filters.to} onChange={(e) => set('to', e.target.value)} />
              </div>
              <div className="flex items-end gap-2">
                <button className="btn-secondary flex-1" onClick={reset}><X size={14} /> Reset</button>
                <button className="btn-primary flex-1" onClick={() => applyNow(filters)}>Terapkan</button>
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <LoadingBlock variant="table" rows={8} />
        ) : rows && rows.length === 0 ? (
          <EmptyState title="Tidak ada order" description="Coba ubah filter atau buat order baru."
            action={can('order.write') && <Link to="/orders/new" className="btn-primary"><Plus size={16} /> Order baru</Link>} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="w-full sm:min-w-[720px]">
                <thead className="bg-slate-50/80 border-b border-slate-100">
                  <tr>
                    <th className="th cursor-pointer" onClick={() => toggleSort('order_no')}>Order</th>
                    <th className="th">Customer</th>
                    <th className="th hidden md:table-cell">Desain</th>
                    <th className="th hidden sm:table-cell cursor-pointer" onClick={() => toggleSort('deadline')}>Deadline</th>
                    <th className="th">Produksi</th>
                    <th className="th hidden sm:table-cell">Bayar</th>
                    <th className="th text-right cursor-pointer" onClick={() => toggleSort('total')}>Total / sisa</th>
                    <th className="th hidden sm:table-cell w-8"><span className="sr-only">Aksi</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows?.map((o) => (
                    <tr key={o.id} className="hover:bg-slate-50/60">
                      <td className="td">
                        <Link to={`/orders/${o.id}`} className="font-semibold text-brand-700 hover:underline">{o.order_no}</Link>
                        <div className="flex items-center gap-1 mt-0.5">
                          <BadgeFor map={PRIORITY} value={o.priority} />
                          {o.pending_count > 0 && <span className="badge bg-amber-100 text-amber-800">tinjau</span>}
                        </div>
                      </td>
                      <td className="td">
                        <p className="font-medium text-ink-900">{o.customer_name}</p>
                        <p className="text-[11px] text-ink-500">{o.customer_phone || '—'}</p>
                      </td>
                      <td className="td hidden md:table-cell">
                        <p className="truncate max-w-[160px]">{o.design || '—'}</p>
                        <p className="text-[11px] text-ink-500">{o.material}</p>
                      </td>
                      <td className="td hidden sm:table-cell whitespace-nowrap">
                        <span className={o.status !== 'selesai' && o.deadline && o.deadline.slice(0, 10) < todayISO() ? 'text-rose-600 font-semibold' : ''}>
                          {formatDate(o.deadline)}
                        </span>
                      </td>
                      <td className="td"><BadgeFor map={ORDER_STATUS} value={o.status} /></td>
                      <td className="td hidden sm:table-cell"><BadgeFor map={PAYMENT_STATUS} value={o.payment_status} /></td>
                      <td className="td text-right">
                        <p className="font-semibold tabular-nums">{rupiah(o.total)}</p>
                        {o.balance > 0 && <p className="text-[11px] text-rose-600">sisa {rupiah(o.balance)}</p>}
                        {o.balance === 0 && o.total > 0 && <p className="text-[11px] text-emerald-700">lunas</p>}
                      </td>
                      <td className="td hidden sm:table-cell">
                        {o.customer_phone ? (
                          <a href={waLink(o.customer_phone, `Halo ${o.customer_name}, kami dari LaserCut Studio mengenai order ${o.order_no}.`)}
                            target="_blank" rel="noreferrer" title="Chat WhatsApp"
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 inline-flex">
                            <MessageCircle size={15} />
                          </a>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} total={total} limit={20} onChange={setPage} />
          </>
        )}
      </div>
    </div>
  )
}
