import React, { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Check, CreditCard, FileDown, Pencil, Printer, ReceiptText, Search, Trash2, X } from 'lucide-react'
import { api, downloadFile } from '../api'
import { BadgeFor, ConfirmDialog, EmptyState, KpiCard, LoadingBlock, Modal, PageHeader, Pagination, useToast } from '../components/ui'
import PaymentModal from '../components/PaymentModal'
import PaymentEditModal from '../components/PaymentEditModal'
import { METHOD, PAYMENT_STATE, formatDate, formatDateTime, rupiah } from '../utils'
import { useAuth } from '../auth'

export default function Payments() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'review' ? 'review' : 'all'
  const { can, user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const toast = useToast()
  const [filters, setFilters] = useState({ q: '', from: '', to: '', method: '', status: '' })
  const [rows, setRows] = useState(null)
  const [meta, setMeta] = useState({ total: 0, verified_total: 0 })
  const [pending, setPending] = useState(null)
  const [page, setPage] = useState(1)
  const [payOpen, setPayOpen] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [canceling, setCanceling] = useState(null)
  const [editing, setEditing] = useState(null)
  const [busy, setBusy] = useState(false)
  const [proof, setProof] = useState(null)

  const load = async () => {
    try {
      const p = new URLSearchParams()
      Object.entries(filters).forEach(([k, v]) => v && p.set(k, v))
      p.set('page', page)
      p.set('limit', 25)
      const res = await api(`/payments?${p}`)
      setRows(res.data)
      setMeta(res)
    } catch (e) {
      toast.error(e.message)
    }
  }
  const loadPending = async () => {
    try { setPending(await api('/payments/pending')) } catch (e) { toast.error(e.message) }
  }

  useEffect(() => { load() }, [filters, page, tab])
  useEffect(() => { if (tab === 'review') loadPending() }, [tab])

  const setStatus = async (p, status) => {
    try {
      await api(`/payments/${p.id}/status`, { method: 'PATCH', body: { status } })
      toast.success(`Pembayaran ${p.code} ditandai ${PAYMENT_STATE[status].label.toLowerCase()}.`)
      loadPending(); load()
    } catch (e) {
      toast.error(e.message)
    }
  }

  const removePayment = async () => {
    setBusy(true)
    try {
      await api(`/payments/${confirm.id}`, { method: 'DELETE' })
      toast.success('Pembayaran dihapus.')
      setConfirm(null)
      load()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  const cancelPayment = async () => {
    setBusy(true)
    try {
      await api(`/payments/${canceling.id}/status`, { method: 'PATCH', body: { status: 'ditolak' } })
      toast.success(`Pembayaran ${canceling.code} dibatalkan.`)
      setCanceling(null)
      load(); loadPending()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  const openProof = async (paymentId) => {
    try {
      const token = localStorage.getItem('lasercut_token')
      const res = await fetch(`/api/payments/${paymentId}/proof`, { headers: { Authorization: `Bearer ${token}` } })
      if (!res.ok) throw new Error('Bukti tidak tersedia.')
      const blob = await res.blob()
      window.open(URL.createObjectURL(blob), '_blank')
    } catch (e) { toast.error(e.message) }
  }

  return (
    <div>
      <PageHeader title="Pembayaran" subtitle="Catat pembayaran, verifikasi bukti transfer, dan cetak kuitansi."
        actions={
          <>
            <button className="btn-secondary" onClick={() => downloadFile(`/reports/export?type=payments&from=${filters.from || '2000-01-01'}&to=${filters.to || new Date().toISOString().slice(0, 10)}`, 'pembayaran.csv')}>
              <FileDown size={16} /> Ekspor
            </button>
            {can('payment.write') && <button className="btn-primary" onClick={() => setPayOpen(true)}><CreditCard size={16} /> Catat pembayaran</button>}
          </>
        } />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <KpiCard label="Total terverifikasi" value={rupiah(meta.verified_total || 0)} icon={CreditCard} tone="green" hint="Sesuai filter" />
        <KpiCard label="Jumlah transaksi" value={meta.total || 0} icon={ReceiptText} tone="brand" hint="Sesuai filter" />
        <KpiCard label="Perlu ditinjau" value={pending?.length ?? '…'} icon={X} tone="amber" hint="Bukti transfer pending" />
      </div>

      <div className="flex gap-1 mb-4 bg-white p-1 rounded-xl border border-slate-200 w-fit">
        <button onClick={() => { setParams({}); setPage(1) }}
          className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${tab === 'all' ? 'tab-active' : 'text-ink-700 hover:bg-slate-50'}`}>
          Semua pembayaran
        </button>
        <button onClick={() => setParams({ tab: 'review' })}
          className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold ${tab === 'review' ? 'tab-active' : 'text-ink-700 hover:bg-slate-50'}`}>
          Perlu ditinjau {pending?.length ? `(${pending.length})` : ''}
        </button>
      </div>

      {tab === 'review' ? (
        <div className="card">
          {!pending ? <LoadingBlock /> : pending.length === 0 ? (
            <EmptyState title="Tidak ada pembayaran yang perlu ditinjau" description="Semua bukti transfer sudah diverifikasi." />
          ) : (
            <div className="divide-y divide-slate-100">
              {pending.map((p) => (
                <div key={p.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-ink-900">{p.code}</p>
                      <BadgeFor map={PAYMENT_STATE} value={p.status} />
                      {!!p.has_proof && <button onClick={() => openProof(p.id)} className="text-[11px] text-brand-700 hover:underline">Lihat bukti</button>}
                    </div>
                    <p className="text-sm text-ink-700 mt-0.5">{p.customer_name} · <Link to={`/orders/${p.order_id}`} className="text-brand-700 hover:underline">{p.order_no}</Link></p>
                    <p className="text-[11px] text-ink-500">{formatDateTime(p.paid_at)} · {METHOD[p.method]} {p.reference ? `· ${p.reference}` : ''}</p>
                  </div>
                  <div className="text-left sm:text-right">
                    <p className="text-lg font-bold tabular-nums">{rupiah(p.amount)}</p>
                  </div>
                  {can('payment.write') && (
                    <div className="flex gap-2 shrink-0">
                      <button className="btn-secondary btn-sm text-rose-600" onClick={() => setStatus(p, 'ditolak')}><X size={14} /> Tolak</button>
                      <button className="btn-primary btn-sm" onClick={() => setStatus(p, 'diverifikasi')}><Check size={14} /> Verifikasi</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          <div className="p-3 sm:p-4 border-b border-slate-100 grid grid-cols-2 lg:grid-cols-5 gap-2">
            <div className="relative col-span-2 lg:col-span-2">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
              <input className="input pl-9" aria-label="Cari pembayaran" placeholder="Cari kode, referensi, customer…" value={filters.q}
                onChange={(e) => { setPage(1); setFilters({ ...filters, q: e.target.value }) }} />
            </div>
            <input type="date" className="input" aria-label="Dari tanggal" value={filters.from} onChange={(e) => { setPage(1); setFilters({ ...filters, from: e.target.value }) }} />
            <input type="date" className="input" aria-label="Sampai tanggal" value={filters.to} onChange={(e) => { setPage(1); setFilters({ ...filters, to: e.target.value }) }} />
            <div className="flex gap-2">
              <select className="input" aria-label="Metode pembayaran" value={filters.method} onChange={(e) => { setPage(1); setFilters({ ...filters, method: e.target.value }) }}>
                <option value="">Semua metode</option>
                {Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <select className="input" aria-label="Status pembayaran" value={filters.status} onChange={(e) => { setPage(1); setFilters({ ...filters, status: e.target.value }) }}>
                <option value="">Semua status</option>
                {Object.entries(PAYMENT_STATE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </div>
          </div>

          {!rows ? <LoadingBlock /> : rows.length === 0 ? <EmptyState title="Belum ada pembayaran pada filter ini" /> : (
            <>
              <div className="table-wrap">
                <table className="w-full min-w-[780px]">
                  <thead className="bg-slate-50/80 border-b border-slate-100">
                    <tr>
                      <th className="th">Kode / tanggal</th>
                      <th className="th">Customer</th>
                      <th className="th">Order</th>
                      <th className="th">Metode</th>
                      <th className="th">Status</th>
                      <th className="th text-right">Jumlah</th>
                      <th className="th"><span className="sr-only">Aksi</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/60">
                        <td className="td">
                          <p className="font-semibold text-ink-900">{p.code}</p>
                          <p className="text-[11px] text-ink-500">{formatDateTime(p.paid_at)}{p.batch_ref ? ` · ${p.batch_ref}` : ''}</p>
                        </td>
                        <td className="td">
                          <Link to={`/customers/${p.customer_id}`} className="hover:text-brand-700">{p.customer_name}</Link>
                          <p className="text-[11px] text-ink-500">{p.reference || '—'}</p>
                        </td>
                        <td className="td"><Link to={`/orders/${p.order_id}`} className="text-brand-700 hover:underline">{p.order_no}</Link></td>
                        <td className="td">{METHOD[p.method] || p.method}</td>
                        <td className="td"><BadgeFor map={PAYMENT_STATE} value={p.status} /></td>
                        <td className="td text-right font-semibold tabular-nums">{rupiah(p.amount)}</td>
                        <td className="td">
                          <div className="flex items-center justify-end gap-1">
                            {!!p.has_proof && (
                              <button className="p-1.5 rounded-lg text-ink-500 hover:bg-slate-100" title="Lihat bukti" onClick={() => openProof(p.id)}>
                                <ReceiptText size={15} />
                              </button>
                            )}
                            <Link to={`/receipts/${p.batch_ref && p.batch_ref.startsWith('BYR') ? `batch-${p.batch_ref}` : p.id}`} target="_blank"
                              className="p-1.5 rounded-lg text-brand-700 hover:bg-brand-50" title="Kuitansi">
                              <Printer size={15} />
                            </Link>
                            {isAdmin && can('payment.write') && (
                              <button className="p-1.5 rounded-lg text-brand-700 hover:bg-brand-50" title="Edit pembayaran"
                                aria-label={`Edit pembayaran ${p.code}`} onClick={() => setEditing(p)}>
                                <Pencil size={15} />
                              </button>
                            )}
                            {p.status !== 'ditolak' && isAdmin && can('payment.write') && (
                              <button className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50" title="Batalkan pembayaran"
                                aria-label={`Batalkan pembayaran ${p.code}`} onClick={() => setCanceling(p)}>
                                <X size={15} />
                              </button>
                            )}
                            {isAdmin && can('payment.delete') && (
                              <button className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50" title="Hapus"
                                aria-label={`Hapus pembayaran ${p.code}`} onClick={() => setConfirm(p)}>
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={page} total={meta.total} limit={25} onChange={setPage} />
            </>
          )}
        </div>
      )}

      <ConfirmDialog open={!!canceling} onClose={() => setCanceling(null)} onConfirm={cancelPayment} busy={busy}
        title="Batalkan pembayaran?" confirmLabel="Batalkan"
        message={canceling ? `Pembayaran ${canceling.code} sebesar ${rupiah(canceling.amount)} akan ditandai dibatalkan. Jika sudah terverifikasi, sisa tagihan order dihitung ulang dan saldo yang dipakai/diperoleh dari pembayaran ini disesuaikan.` : ''} />
      <PaymentModal open={payOpen} onClose={() => setPayOpen(false)} onSaved={() => { load(); loadPending() }} />
      <PaymentEditModal payment={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); loadPending() }} />
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} onConfirm={removePayment} busy={busy}
        title="Hapus pembayaran?" confirmLabel="Hapus"
        message={confirm ? `Pembayaran ${confirm.code} sebesar ${rupiah(confirm.amount)} akan dihapus permanen dan sisa tagihan order dihitung ulang.` : ''} />
    </div>
  )
}
