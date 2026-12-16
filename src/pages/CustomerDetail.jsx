import React, { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft, CalendarDays, CreditCard, MapPin, MessageCircle, Pencil, Phone, Plus, Printer,
  ReceiptText, ShoppingBag, Wallet, Mail,
} from 'lucide-react'
import { api } from '../api'
import { Badge, BadgeFor, EmptyState, Field, KpiCard, LoadingBlock, Modal, PageHeader, Spinner, useToast } from '../components/ui'
import { CustomerFormModal } from './Customers'
import PaymentModal from '../components/PaymentModal'
import { ORDER_STATUS, PAYMENT_STATUS, PAYMENT_STATE, METHOD, formatDate, formatDateTime, rupiah, waLink, fillTemplate, DEFAULT_WA } from '../utils'
import { useAuth } from '../auth'
import { useBusiness } from '../business'

function BalanceEditModal({ open, customer, onClose, onSaved }) {
  const toast = useToast()
  const [mode, setMode] = useState('adjust')
  const [amount, setAmount] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  if (!open) return null

  const submit = async (e) => {
    e.preventDefault()
    const n = Number(amount)
    if (!Number.isFinite(n) || n === 0) return toast.error('Isi nominal saldo.')
    if (mode === 'adjust' && (customer.balance || 0) + n < 0) return toast.error('Saldo akhir tidak boleh negatif.')
    setBusy(true)
    try {
      await api(`/customers/${customer.id}/balance`, { method: 'PUT', body: { mode, amount: n, notes } })
      toast.success('Saldo customer diperbarui.')
      onClose(); onSaved()
    } catch (err) { toast.error(err.message) } finally { setBusy(false) }
  }

  const preview = mode === 'set' ? Number(amount || 0) : (customer.balance || 0) + Number(amount || 0)

  return (
    <Modal open={open} onClose={onClose} title={`Edit saldo — ${customer.name}`}>
      <form onSubmit={submit} className="space-y-3">
        <div className="flex gap-2">
          {[['adjust', 'Tambah / kurang'], ['set', 'Tetapkan nilai']].map(([k, v]) => (
            <button key={k} type="button" onClick={() => setMode(k)}
              className={`flex-1 px-3 py-2 rounded-xl text-sm font-semibold border transition ${
                mode === k ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200 text-ink-600 hover:bg-slate-50'
              }`}>{v}</button>
          ))}
        </div>
        <Field label={mode === 'set' ? 'Saldo baru (Rp)' : 'Perubahan (boleh minus, contoh -5000)'}>
          <input className="input" type="number" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={mode === 'set' ? 'contoh: 10000' : 'contoh: 5000 atau -5000'} />
        </Field>
        <Field label="Catatan (opsional)">
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="mis. koreksi salah input" />
        </Field>
        <p className="text-sm text-ink-500">Saldo sekarang: <b className="text-ink-900">{rupiah(customer.balance || 0)}</b> → setelah simpan: <b className="text-ink-900">{rupiah(preview)}</b></p>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn" onClick={onClose}>Batal</button>
          <button type="submit" className="btn-primary" disabled={busy}>{busy && <Spinner size={16} />} Simpan</button>
        </div>
      </form>
    </Modal>
  )
}

export default function CustomerDetail() {
  const { id } = useParams()
  const { can, user } = useAuth()
  const toast = useToast()
  const biz = useBusiness()
  const [data, setData] = useState(null)
  const [tab, setTab] = useState('orders')
  const [editOpen, setEditOpen] = useState(false)
  const [payOpen, setPayOpen] = useState(false)
  const [balOpen, setBalOpen] = useState(false)
  const isAdmin = user?.role === 'admin'

  const load = async () => {
    try {
      setData(await api(`/customers/${id}`))
    } catch (e) {
      toast.error(e.message)
    }
  }

  useEffect(() => { load() }, [id])

  if (!data) return <LoadingBlock variant="detail" />

  const totalValue = data.orders.filter((o) => o.status !== 'dibatalkan').reduce((s, o) => s + (o.total || 0), 0)
  const unpaidCount = data.orders.filter((o) => o.paid < o.total && o.status !== 'dibatalkan').length
  const templates = biz.templates || {}
  const unpaidOrder = data.orders.find((o) => o.paid < o.total && o.status !== 'dibatalkan')
  const reminder = fillTemplate(templates.reminder || DEFAULT_WA.reminder, {
    nama: data.name,
    usaha: biz.name,
    total: rupiah(totalValue),
    sisa: data.debt > 0 ? rupiah(data.debt) : 'Rp 0',
    order: unpaidCount === 1 ? (unpaidOrder?.order_no || '') : `${unpaidCount} order`,
  })

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-ink-500 no-print">
        <Link to="/customers" className="hover:text-brand-700 flex items-center gap-1"><ArrowLeft size={15} /> Customer</Link>
      </div>

      <PageHeader
        title={<span className="flex items-center gap-2 flex-wrap">{data.name} {!data.active && <Badge tone="slate">nonaktif</Badge>}</span>}
        subtitle={`${data.code} · terdaftar ${formatDate(data.created_at)}`}
        actions={
          <>
            {data.phone && (
              <a href={waLink(data.phone, reminder)} target="_blank" rel="noreferrer" className="btn-secondary">
                <MessageCircle size={16} /> WhatsApp
              </a>
            )}
            <Link to={`/receipts/statement-${data.id}`} target="_blank" className="btn-secondary"><Printer size={16} /> Kartu piutang</Link>
            {can('customer.write') && <button className="btn-secondary" onClick={() => setEditOpen(true)}><Pencil size={16} /> Ubah</button>}
            {can('order.write') && <Link to={`/orders/new?customer=${data.id}`} className="btn-primary"><Plus size={16} /> Order</Link>}
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard label="Total order" value={data.order_count} icon={ShoppingBag} tone="brand" />
        <KpiCard label="Nilai transaksi" value={rupiah(totalValue)} icon={ReceiptText} tone="sky" />
        <KpiCard label="Total dibayar" value={rupiah(data.total_paid)} icon={CreditCard} tone="green" />
        <KpiCard label="Piutang" value={rupiah(data.debt)} icon={Wallet} tone={data.debt > 0 ? 'rose' : 'slate'}
          hint={data.debt > 0 ? 'Perlu ditagih' : 'Tidak ada tunggakan'} />
        <KpiCard label="Saldo customer" value={rupiah(data.balance || 0)} icon={Wallet} tone="brand"
          hint={data.balance > 0 ? 'Bisa dipakai bayar order' : 'Belum ada saldo'}
          action={isAdmin && can('customer.write') ? { label: 'Edit saldo', onClick: () => setBalOpen(true) } : null} />
      </div>

      <div className="grid lg:grid-cols-4 gap-4">
        <div className="card p-5 space-y-3 text-sm">
          <h2 className="font-bold text-ink-900">Kontak</h2>
          <p className="flex items-start gap-2"><Phone size={15} className="text-ink-500 mt-0.5 shrink-0" /> {data.phone || 'Belum diisi'}</p>
          <p className="flex items-start gap-2"><MapPin size={15} className="text-ink-500 mt-0.5 shrink-0" /> {data.address || 'Belum diisi'}</p>
          <p className="flex items-start gap-2"><Mail size={15} className="text-ink-500 mt-0.5 shrink-0" /> {data.code}</p>
          <p className="flex items-start gap-2"><CalendarDays size={15} className="text-ink-500 mt-0.5 shrink-0" /> {formatDate(data.created_at)}</p>
          {data.notes && (
            <div className="pt-2 border-t border-slate-100">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500 mb-1">Catatan</p>
              <p className="text-ink-700">{data.notes}</p>
            </div>
          )}
          {data.debt > 0 && can('payment.write') && (
            <button className="btn-primary w-full mt-2" onClick={() => setPayOpen(true)}><CreditCard size={15} /> Bayar tagihan</button>
          )}
        </div>

        <div className="lg:col-span-3 card overflow-hidden">
          <div className="flex gap-1 px-3 pt-3 border-b border-slate-200">
            {[['orders', `Order (${data.orders.length})`], ['payments', `Pembayaran (${data.payments.length})`], ['balance', `Saldo (${(data.balanceTransactions || []).length})`]].map(([k, label]) => (
              <button key={k} onClick={() => setTab(k)}
                className={`px-3.5 py-2.5 text-sm font-semibold border-b-2 -mb-px transition ${
                  tab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-ink-500 hover:text-ink-700'
                }`}>{label}</button>
            ))}
          </div>

          {tab === 'orders' && (
            <div className="table-wrap">
              <table className="w-full min-w-[620px]">
                <thead className="bg-slate-50/80 border-b border-slate-100">
                  <tr>
                    <th className="th">Order</th>
                    <th className="th">Tanggal</th>
                    <th className="th">Status</th>
                    <th className="th text-right">Total</th>
                    <th className="th text-right">Sisa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.orders.map((o) => {
                    const balance = Math.max((o.total || 0) - (o.paid || 0), 0)
                    return (
                      <tr key={o.id} className="hover:bg-slate-50/60">
                        <td className="td">
                          <Link to={`/orders/${o.id}`} className="font-semibold text-brand-700 hover:underline">{o.order_no}</Link>
                          <p className="text-[11px] text-ink-500">{o.design || 'Tanpa desain'}</p>
                        </td>
                        <td className="td text-ink-500">{formatDate(o.created_at)}</td>
                        <td className="td"><BadgeFor map={ORDER_STATUS} value={o.status} /></td>
                        <td className="td text-right tabular-nums">{rupiah(o.total)}</td>
                        <td className={`td text-right tabular-nums ${balance > 0 ? 'font-semibold text-rose-600' : 'text-emerald-600'}`}>
                          {balance > 0 ? rupiah(balance) : 'Lunas'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {data.orders.length === 0 && <EmptyState title="Belum ada order" />}
            </div>
          )}

          {tab === 'payments' && (
            <div className="table-wrap">
              <table className="w-full min-w-[620px]">
                <thead className="bg-slate-50/80 border-b border-slate-100">
                  <tr>
                    <th className="th">Kode</th>
                    <th className="th">Tanggal</th>
                    <th className="th">Order</th>
                    <th className="th">Metode</th>
                    <th className="th">Status</th>
                    <th className="th text-right">Jumlah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/60">
                      <td className="td">
                        <Link to={`/receipts/${p.id}`} target="_blank" className="font-medium text-brand-700 hover:underline">{p.code}</Link>
                        {p.batch_ref && <p className="text-[11px] text-ink-500">{p.batch_ref}</p>}
                      </td>
                      <td className="td text-ink-500">{formatDate(p.paid_at)}</td>
                      <td className="td"><Link to={`/orders/${p.order_id}`} className="hover:underline">{p.order_no}</Link></td>
                      <td className="td">{METHOD[p.method] || p.method}</td>
                      <td className="td"><BadgeFor map={PAYMENT_STATE} value={p.status} /></td>
                      <td className="td text-right font-semibold tabular-nums">{rupiah(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.payments.length === 0 && <EmptyState title="Belum ada pembayaran" />}
            </div>
          )}

          {tab === 'balance' && (
            <div>
              <div className="px-4 py-3 bg-brand-50/60 border-b border-brand-100 flex items-center justify-between gap-3">
                <p className="text-sm text-brand-900">Saldo tersedia <b>{rupiah(data.balance || 0)}</b> — dipakai otomatis saat memilih "Pakai saldo" di pembayaran.</p>
              </div>
              <div className="table-wrap">
                <table className="w-full min-w-[560px]">
                  <thead className="bg-slate-50/80 border-b border-slate-100">
                    <tr>
                      <th className="th">Tanggal</th>
                      <th className="th">Keterangan</th>
                      <th className="th">Order</th>
                      <th className="th text-right">Perubahan</th>
                      <th className="th text-right">Saldo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data.balanceTransactions || []).map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/60">
                        <td className="td text-ink-500 whitespace-nowrap">{formatDateTime(b.created_at)}</td>
                        <td className="td">{b.notes || (b.type === 'overpay_credit' ? 'Kelebihan pembayaran' : 'Pemakaian saldo')}</td>
                        <td className="td">{b.order_id ? <Link to={`/orders/${b.order_id}`} className="hover:underline">{b.order_no}</Link> : '—'}</td>
                        <td className={`td text-right font-semibold tabular-nums ${b.amount >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {b.amount >= 0 ? '+' : '−'}{rupiah(Math.abs(b.amount))}
                        </td>
                        <td className="td text-right tabular-nums">{rupiah(b.balance_after)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {(data.balanceTransactions || []).length === 0 && <EmptyState title="Belum ada riwayat saldo" description="Kelebihan pembayaran customer akan tercatat di sini." />}
              </div>
            </div>
          )}
        </div>
      </div>

      <CustomerFormModal open={editOpen} customer={data} onClose={() => setEditOpen(false)} onSaved={load} />
      <PaymentModal open={payOpen} onClose={() => setPayOpen(false)} customerId={data.id} onSaved={load} />
      {balOpen && (
        <BalanceEditModal open={balOpen} customer={data} onClose={() => setBalOpen(false)} onSaved={load} />
      )}
    </div>
  )
}
