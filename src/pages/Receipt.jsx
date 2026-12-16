import React, { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Printer } from 'lucide-react'
import { api } from '../api'
import { LoadingBlock } from '../components/ui'
import { METHOD, PAYMENT_STATE, formatDate, formatDateTime, num, rupiah, UNIT_LABEL } from '../utils'

const SATUAN = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas']

function terbilang(n) {
  n = Math.floor(Math.abs(Number(n) || 0))
  if (n < 12) return SATUAN[n]
  if (n < 20) return terbilang(n - 10) + ' belas'
  if (n < 100) return terbilang(Math.floor(n / 10)) + ' puluh ' + terbilang(n % 10)
  if (n < 200) return 'seratus ' + terbilang(n - 100)
  if (n < 1000) return terbilang(Math.floor(n / 100)) + ' ratus ' + terbilang(n % 100)
  if (n < 2000) return 'seribu ' + terbilang(n - 1000)
  if (n < 1e6) return terbilang(Math.floor(n / 1000)) + ' ribu ' + terbilang(n % 1000)
  if (n < 1e9) return terbilang(Math.floor(n / 1e6)) + ' juta ' + terbilang(n % 1e6)
  return terbilang(Math.floor(n / 1e9)) + ' miliar ' + terbilang(n % 1e9)
}

function words(n) {
  const s = terbilang(n).replace(/\s+/g, ' ').trim()
  return (s ? s.charAt(0).toUpperCase() + s.slice(1) : 'Nol') + ' rupiah'
}

function DocHeader({ settings, title, number, date }) {
  return (
    <div className="flex justify-between items-start gap-4 border-b-2 border-slate-800 pb-4 mb-5">
      <div className="flex items-start gap-3">
        {settings?.logo ? (
          <img src={settings.logo} alt="Logo" className="w-14 h-14 object-contain rounded-lg" />
        ) : (
          <div className="w-12 h-12 rounded-xl bg-brand-600 text-white flex items-center justify-center text-lg font-black">L</div>
        )}
        <div>
          <p className="text-lg font-extrabold text-ink-900 leading-tight">{settings?.business_name || 'LaserCut Studio'}</p>
          <p className="text-[11px] text-ink-500 leading-snug max-w-[280px]">{settings?.business_address}</p>
          <p className="text-[11px] text-ink-500">{settings?.business_phone} {settings?.business_email ? `· ${settings.business_email}` : ''}</p>
        </div>
      </div>
      <div className="text-right">
        <p className="text-xl font-extrabold uppercase tracking-wide text-ink-900">{title}</p>
        {number && <p className="text-sm font-semibold text-ink-700">{number}</p>}
        {date && <p className="text-[11px] text-ink-500">{date}</p>}
      </div>
    </div>
  )
}

function Signature({ settings }) {
  return (
    <div className="mt-10 flex justify-between text-xs text-ink-500">
      <div>
        <p>Diterima oleh,</p>
        <div className="h-16" />
        <p className="border-t border-slate-400 pt-1 w-40">{settings?.business_name || 'LaserCut Studio'}</p>
      </div>
      <div className="text-right">
        <p>{formatDate(new Date())}</p>
        <p className="mt-1">Hormat kami,</p>
        <div className="h-12" />
        <p className="border-t border-slate-400 pt-1 w-40 inline-block">Admin</p>
      </div>
    </div>
  )
}

export default function Receipt() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [settings, setSettings] = useState({})
  const [error, setError] = useState('')

  useEffect(() => {
    const load = async () => {
      try {
        const s = await api('/settings')
        setSettings(s)
        if (id.startsWith('batch-')) {
          const ref = id.slice(6)
          const res = await api(`/payments/batch-${encodeURIComponent(ref)}/receipt`)
          setData({ mode: 'batch', ...res })
        } else if (id.startsWith('order-')) {
          const orderId = id.slice(6)
          const res = await api(`/orders/${orderId}`)
          setData({ mode: 'invoice', order: res })
        } else if (id.startsWith('statement-')) {
          const customerId = id.slice(10)
          const res = await api(`/customers/${customerId}`)
          setData({ mode: 'statement', customer: res })
        } else {
          const res = await api(`/payments/${id}/receipt`)
          setData({ mode: 'receipt', ...res })
        }
      } catch (e) {
        setError(e.message)
      }
    }
    load()
  }, [id])

  if (error) return <div className="p-8 text-center text-rose-600">{error}</div>
  if (!data) return <div className="min-h-screen flex items-center justify-center p-4"><div className="w-full max-w-lg"><LoadingBlock variant="compact" rows={7} /></div></div>

  return (
    <div className="min-h-screen bg-slate-200 py-6 px-3">
      <div className="max-w-[820px] mx-auto mb-3 flex items-center justify-between no-print">
        <button className="btn-secondary btn-sm" onClick={() => navigate(-1)}><ArrowLeft size={14} /> Kembali</button>
        <button className="btn-primary btn-sm" onClick={() => window.print()}><Printer size={14} /> Cetak / Simpan PDF</button>
      </div>
      <div className="max-w-[820px] mx-auto bg-white shadow-xl rounded-xl print:shadow-none print:rounded-none p-7 sm:p-10 text-ink-900">
        {data.mode === 'receipt' && <ReceiptDoc data={data} settings={settings} />}
        {data.mode === 'batch' && <BatchDoc data={data} settings={settings} />}
        {data.mode === 'invoice' && <InvoiceDoc order={data.order} settings={settings} />}
        {data.mode === 'statement' && <StatementDoc customer={data.customer} settings={settings} />}
        <div className="mt-8 pt-3 border-t border-slate-200 text-[10px] text-ink-500 text-center">
          {settings?.receipt_footer || 'Terima kasih atas kepercayaan Anda.'}
        </div>
      </div>
    </div>
  )
}

function ReceiptDoc({ data, settings }) {
  const { payment: p, order, totals } = data
  const paidBefore = p.status === 'diverifikasi' ? Math.max(totals.paid - p.amount, 0) : totals.paid
  return (
    <>
      <DocHeader settings={settings} title="Kuitansi" number={p.code} date={formatDateTime(p.paid_at)} />
      <div className="grid grid-cols-2 gap-4 text-sm mb-5">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-ink-500">Diterima dari</p>
          <p className="font-semibold">{order.customer_name}</p>
          <p className="text-xs text-ink-500">{order.phone}</p>
          <p className="text-xs text-ink-500">{order.address}</p>
        </div>
        <div className="text-right">
          <p className="text-[10px] font-bold uppercase tracking-wide text-ink-500">Untuk order</p>
          <p className="font-semibold">{order.order_no}</p>
          <p className="text-xs text-ink-500">{[order.design, order.material].filter(Boolean).join(' · ') || '—'}</p>
          {p.batch_ref && <p className="text-xs text-brand-700">Batch {p.batch_ref}</p>}
        </div>
      </div>

      <table className="w-full text-sm border-t border-b border-slate-300">
        <thead>
          <tr className="text-[10px] uppercase tracking-wide text-ink-500">
            <th className="py-2 text-left">Keterangan</th>
            <th className="py-2 text-right">Jumlah</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          <tr><td className="py-2">Total order {order.order_no}</td><td className="py-2 text-right tabular-nums">{rupiah(totals.total)}</td></tr>
          <tr><td className="py-2">Dibayar sebelumnya</td><td className="py-2 text-right tabular-nums">{rupiah(paidBefore)}</td></tr>
          <tr className="font-semibold"><td className="py-2">Pembayaran ini ({METHOD[p.method] || p.method}{p.reference ? ` · ${p.reference}` : ''})</td><td className="py-2 text-right tabular-nums">{rupiah(p.amount)}</td></tr>
          {p.credit_used > 0 && (
            <tr><td className="py-2 text-ink-500">Termasuk saldo customer</td><td className="py-2 text-right tabular-nums">{rupiah(p.credit_used)}</td></tr>
          )}
          {p.overpay_credit > 0 && (
            <tr><td className="py-2 text-emerald-700">Kelebihan bayar masuk saldo customer</td><td className="py-2 text-right tabular-nums">{rupiah(p.overpay_credit)}</td></tr>
          )}
          <tr><td className="py-2">Sisa tagihan setelah pembayaran</td><td className="py-2 text-right tabular-nums">{rupiah(Math.max(totals.total - paidBefore - (p.status === 'diverifikasi' ? p.amount : 0), 0))}</td></tr>
        </tbody>
      </table>

      <div className="mt-4 rounded-lg bg-slate-50 border border-slate-200 p-3 flex justify-between items-center">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-ink-500">Jumlah dibayar</p>
          <p className="text-xs italic text-ink-500">{words(p.amount)}</p>
        </div>
        <p className="text-2xl font-extrabold tabular-nums">{rupiah(p.amount)}</p>
      </div>
      {p.status !== 'diverifikasi' && (
        <p className="mt-3 text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
          Status pembayaran: {PAYMENT_STATE[p.status]?.label}. Kuitansi ini belum dihitung sebagai pelunasan.
        </p>
      )}
      <Signature settings={settings} />
    </>
  )
}

function BatchDoc({ data, settings }) {
  const total = data.payments.reduce((s, p) => s + p.amount, 0)
  const due = data.orders.reduce((s, o) => s + Math.max((o.total || 0) - (o.paid || 0), 0), 0)
  return (
    <>
      <DocHeader settings={settings} title="Kuitansi Batch" number={data.batch_ref} date={formatDateTime(data.created_at)} />
      <div className="mb-4 text-sm">
        <p className="text-[10px] font-bold uppercase tracking-wide text-ink-500">Diterima dari</p>
        <p className="font-semibold">{data.customer.name}</p>
        <p className="text-xs text-ink-500">{data.customer.phone} · {data.customer.address}</p>
      </div>
      <table className="w-full text-sm border-t border-b border-slate-300">
        <thead>
          <tr className="text-[10px] uppercase tracking-wide text-ink-500">
            <th className="py-2 text-left">Order</th>
            <th className="py-2 text-left hidden sm:table-cell">Desain</th>
            <th className="py-2 text-right">Dibayar</th>
            <th className="py-2 text-right">Sisa setelah</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data.payments.map((p) => {
            const o = data.orders.find((x) => x.order_no === p.order_no) || {}
            const sisa = Math.max((o.total || 0) - (o.paid || 0), 0)
            return (
              <tr key={p.id}>
                <td className="py-2 font-medium">{p.order_no}</td>
                <td className="py-2 hidden sm:table-cell text-ink-500">{p.design || '—'}</td>
                <td className="py-2 text-right tabular-nums">{rupiah(p.amount)}</td>
                <td className="py-2 text-right tabular-nums">{rupiah(sisa)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="mt-4 flex justify-between items-center bg-slate-50 border border-slate-200 rounded-lg p-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-ink-500">Total diterima</p>
          <p className="text-xs italic text-ink-500">{words(total)}</p>
          <p className="text-[11px] text-ink-500 mt-1">Total tunggakan tercatat: {rupiah(due)}</p>
        </div>
        <p className="text-2xl font-extrabold tabular-nums">{rupiah(total)}</p>
      </div>
      <Signature settings={settings} />
    </>
  )
}

function InvoiceDoc({ order, settings }) {
  return (
    <>
      <DocHeader settings={settings} title="Nota Order" number={order.order_no} date={formatDateTime(order.created_at)} />
      <div className="grid grid-cols-2 gap-4 text-sm mb-5">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wide text-ink-500">Customer</p>
          <p className="font-semibold">{order.customer_name}</p>
          <p className="text-xs text-ink-500">{order.customer_phone}</p>
        </div>
        <div className="text-right text-xs text-ink-500 space-y-0.5">
          <p>Deadline: <span className="font-medium text-ink-900">{formatDate(order.deadline)}</span></p>
          <p>Desain: <span className="font-medium text-ink-900">{order.design || '—'}</span></p>
          <p>Bahan: <span className="font-medium text-ink-900">{order.material || '—'}</span></p>
          <p>Operator: <span className="font-medium text-ink-900">{order.operator_name || '—'}</span></p>
        </div>
      </div>
      <table className="w-full text-sm border-t border-slate-300">
        <thead>
          <tr className="text-[10px] uppercase tracking-wide text-ink-500 border-b border-slate-300">
            <th className="py-2 text-left">Item</th>
            <th className="py-2 text-right">Qty</th>
            <th className="py-2 text-right">Harga</th>
            <th className="py-2 text-right">Subtotal</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {order.items.map((it) => (
            <tr key={it.id}>
              <td className="py-2">
                <p className="font-medium">{it.service_name || it.description || 'Item'}</p>
                <p className="text-[11px] text-ink-500">{[it.description, it.design].filter(Boolean).join(' · ')}</p>
              </td>
              <td className="py-2 text-right tabular-nums">{num(it.qty)} {UNIT_LABEL[it.unit] || it.unit}</td>
              <td className="py-2 text-right tabular-nums">{rupiah(it.unit_price)}</td>
              <td className="py-2 text-right tabular-nums">{rupiah(it.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-4 ml-auto w-full sm:w-72 space-y-1 text-sm">
        <div className="flex justify-between"><span className="text-ink-500">Subtotal</span><span className="tabular-nums">{rupiah(order.items_total)}</span></div>
        {order.discount > 0 && <div className="flex justify-between"><span className="text-ink-500">Diskon</span><span className="tabular-nums">− {rupiah(order.discount)}</span></div>}
        <div className="flex justify-between font-extrabold text-base border-t border-slate-300 pt-1"><span>Total</span><span className="tabular-nums">{rupiah(order.total)}</span></div>
        <div className="flex justify-between text-emerald-700"><span>Dibayar</span><span className="tabular-nums">{rupiah(order.paid)}</span></div>
        <div className={`flex justify-between font-bold ${order.balance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
          <span>Sisa tagihan</span><span className="tabular-nums">{rupiah(order.balance)}</span>
        </div>
      </div>
      <p className="mt-3 text-xs italic text-ink-500">Terbilang: {words(order.total)}</p>
      {order.notes && <p className="mt-3 text-xs text-ink-700"><span className="font-semibold">Catatan:</span> {order.notes}</p>}
      <Signature settings={settings} />
    </>
  )
}

function StatementDoc({ customer, settings }) {
  const orders = customer.orders.filter((o) => o.status !== 'dibatalkan')
  const total = orders.reduce((s, o) => s + (o.total || 0), 0)
  const paid = orders.reduce((s, o) => s + (o.paid || 0), 0)
  return (
    <>
      <DocHeader settings={settings} title="Kartu Piutang" number={customer.code} date={formatDate(new Date())} />
      <div className="mb-5 text-sm">
        <p className="font-semibold">{customer.name}</p>
        <p className="text-xs text-ink-500">{customer.phone} · {customer.address}</p>
      </div>
      <table className="w-full text-sm border-t border-b border-slate-300">
        <thead>
          <tr className="text-[10px] uppercase tracking-wide text-ink-500">
            <th className="py-2 text-left">Order</th>
            <th className="py-2 text-left">Tanggal</th>
            <th className="py-2 text-right">Total</th>
            <th className="py-2 text-right">Dibayar</th>
            <th className="py-2 text-right">Sisa</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {orders.map((o) => {
            const sisa = Math.max((o.total || 0) - (o.paid || 0), 0)
            return (
              <tr key={o.id}>
                <td className="py-1.5 font-medium">{o.order_no}</td>
                <td className="py-1.5 text-ink-500">{formatDate(o.created_at)}</td>
                <td className="py-1.5 text-right tabular-nums">{rupiah(o.total)}</td>
                <td className="py-1.5 text-right tabular-nums">{rupiah(o.paid)}</td>
                <td className={`py-1.5 text-right tabular-nums ${sisa > 0 ? 'font-semibold text-rose-600' : ''}`}>{rupiah(sisa)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="mt-4 ml-auto w-full sm:w-72 space-y-1 text-sm">
        <div className="flex justify-between"><span className="text-ink-500">Total transaksi</span><span className="tabular-nums">{rupiah(total)}</span></div>
        <div className="flex justify-between"><span className="text-ink-500">Total dibayar</span><span className="tabular-nums">{rupiah(paid)}</span></div>
        <div className="flex justify-between font-extrabold text-base border-t border-slate-300 pt-1"><span>Sisa tagihan</span><span className="tabular-nums text-rose-600">{rupiah(customer.debt)}</span></div>
      </div>
      <p className="mt-3 text-xs italic text-ink-500">Terbilang: {words(customer.debt)}</p>
      <Signature settings={settings} />
    </>
  )
}
