import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft, CalendarClock, CheckCircle2, CreditCard, FileText, MessageCircle, Paperclip, Pencil,
  Printer, Save, Trash2, Upload, User, XCircle, History, Factory,
} from 'lucide-react'
import { api } from '../api'
import { BadgeFor, ConfirmDialog, Field, LoadingBlock, PageHeader, Spinner, useToast } from '../components/ui'
import PaymentModal from '../components/PaymentModal'
import { ORDER_STATUS, PAYMENT_STATUS, PAYMENT_STATE, PRIORITY, METHOD, formatDate, formatDateTime, num, rupiah, UNIT_LABEL, waLink, fillTemplate, DEFAULT_WA } from '../utils'
import { useAuth } from '../auth'
import { useBusiness } from '../business'

export default function OrderDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { can } = useAuth()
  const toast = useToast()
  const biz = useBusiness()
  const [order, setOrder] = useState(null)
  const [prod, setProd] = useState(null)
  const [users, setUsers] = useState([])
  const [payOpen, setPayOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef(null)

  const load = async () => {
    try {
      const o = await api(`/orders/${id}`)
      setOrder(o)
      setProd({ operator_id: o.operator_id ? String(o.operator_id) : '', production_date: o.production_date ? o.production_date.slice(0, 10) : '', priority: o.priority, production_notes: o.production_notes || '' })
      if (can('production.write') || can('order.write')) {
        try {
          const us = await api('/users')
          setUsers(us.filter((u) => u.active && ['operator', 'kasir', 'staff', 'supervisor', 'admin'].includes(u.role)))
        } catch { /* ignore */ }
      }
    } catch (e) {
      toast.error(e.message)
    }
  }

  useEffect(() => { load() }, [id])

  const changeStatus = async (status) => {
    setBusy(true)
    try {
      await api(`/orders/${id}/status`, { method: 'PATCH', body: { status } })
      toast.success(`Status diubah menjadi ${ORDER_STATUS[status]?.label || status}.`)
      await load()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
      setCancelOpen(false)
    }
  }

  const saveProd = async () => {
    setBusy(true)
    try {
      await api(`/production/${id}/assign`, { method: 'PATCH', body: prod })
      toast.success('Penugasan produksi disimpan.')
      await load()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  const uploadFile = async (file) => {
    if (!file) return
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      await api(`/orders/${id}/attachments`, { method: 'POST', formData: fd })
      toast.success('Lampiran diunggah.')
      await load()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const openAttachment = async (attId) => {
    try {
      const token = localStorage.getItem('lasercut_token')
      const res = await fetch(`/api/attachments/${attId}`, { headers: { Authorization: `Bearer ${token}` } })
      if (!res.ok) throw new Error('Lampiran tidak dapat dibuka.')
      const blob = await res.blob()
      window.open(URL.createObjectURL(blob), '_blank')
    } catch (e) {
      toast.error(e.message)
    }
  }

  const openProof = async (paymentId) => {
    try {
      const token = localStorage.getItem('lasercut_token')
      const res = await fetch(`/api/payments/${paymentId}/proof`, { headers: { Authorization: `Bearer ${token}` } })
      if (!res.ok) throw new Error('Bukti pembayaran tidak tersedia.')
      const blob = await res.blob()
      window.open(URL.createObjectURL(blob), '_blank')
    } catch (e) {
      toast.error(e.message)
    }
  }

  const removeAttachment = async (attId) => {
    try {
      await api(`/orders/${id}/attachments/${attId}`, { method: 'DELETE' })
      await load()
    } catch (e) {
      toast.error(e.message)
    }
  }

  const removeOrder = async () => {
    setBusy(true)
    try {
      await api(`/orders/${id}`, { method: 'DELETE' })
      toast.success('Order dihapus.')
      navigate('/orders')
    } catch (e) {
      toast.error(e.message)
      setBusy(false)
    }
  }

  if (!order) return <LoadingBlock />

  const templates = biz.templates || {}
  const waTemplate = order.status === 'selesai'
    ? (templates.ready || DEFAULT_WA.ready)
    : (templates.general || DEFAULT_WA.general)
  const waIntro = fillTemplate(waTemplate, {
    nama: order.customer_name,
    order: order.order_no,
    usaha: biz.name,
    total: rupiah(order.total),
    sisa: order.balance > 0 ? rupiah(order.balance) : 'lunas',
  })
  const waText = `${waIntro}\n\nRincian ${order.order_no}:\n` +
    order.items.map((i) => `- ${i.service_name || i.description}: ${num(i.qty)} ${UNIT_LABEL[i.unit] || i.unit} x ${rupiah(i.unit_price)}`).join('\n') +
    `\nTotal: ${rupiah(order.total)}` + (order.balance > 0 ? `\nSisa tagihan: ${rupiah(order.balance)}` : '\nSudah lunas. Terima kasih!') +
    `\nDeadline: ${formatDate(order.deadline)}`

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-ink-500 no-print">
        <Link to="/orders" className="hover:text-brand-700 flex items-center gap-1"><ArrowLeft size={15} /> Order</Link>
        <span>/</span>
        <span className="text-ink-900 font-medium">{order.order_no}</span>
      </div>

      <PageHeader
        title={<span className="flex items-center gap-2 flex-wrap">{order.order_no} <BadgeFor map={ORDER_STATUS} value={order.status} /><BadgeFor map={PAYMENT_STATUS} value={order.payment_status} /></span>}
        subtitle={`${order.customer_name} · dibuat ${formatDateTime(order.created_at)}${order.created_by_name ? ` oleh ${order.created_by_name}` : ''}`}
        actions={
          <>
            {order.customer_phone && (
              <a href={waLink(order.customer_phone, waText)} target="_blank" rel="noreferrer" className="btn-secondary">
                <MessageCircle size={16} /> WhatsApp
              </a>
            )}
            <Link to={`/receipts/order-${order.id}`} target="_blank" className="btn-secondary"><Printer size={16} /> Nota</Link>
            {can('order.write') && <Link to={`/orders/${order.id}/edit`} className="btn-secondary"><Pencil size={16} /> Ubah</Link>}
            {can('order.delete') && (
              <button className="btn-ghost text-rose-600 hover:bg-rose-50" onClick={() => setDeleteOpen(true)} aria-label="Hapus order" title="Hapus order"><Trash2 size={16} /></button>
            )}
          </>
        }
      />

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <div className="card p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <h2 className="font-bold text-ink-900">Detail order</h2>
              {can('order.status') && (
                <div className="flex flex-wrap items-center gap-1.5 no-print">
                  {['baru', 'proses', 'selesai'].map((s) => (
                    <button key={s} disabled={busy || order.status === s}
                      onClick={() => (s === 'selesai' ? changeStatus(s) : changeStatus(s))}
                      className={order.status === s ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}>
                      {s === 'selesai' && <CheckCircle2 size={13} />} {ORDER_STATUS[s].label}
                    </button>
                  ))}
                  {order.status !== 'dibatalkan' && (
                    <button className="btn-ghost btn-sm text-rose-600 hover:bg-rose-50" onClick={() => setCancelOpen(true)}>
                      <XCircle size={13} /> Batalkan
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-5 text-sm">
              <Info label="Customer"><Link to={`/customers/${order.customer_id}`} className="link">{order.customer_name}</Link><p className="text-[11px] text-ink-500 mt-0.5">{order.customer_phone}</p></Info>
              <Info label="Desain">{order.design || '—'}</Info>
              <Info label="Bahan">{order.material || '—'}</Info>
              <Info label="Deadline">
                <span className={order.status !== 'selesai' && order.deadline && order.deadline.slice(0, 10) < new Date().toISOString().slice(0, 10) ? 'text-rose-700 font-semibold' : ''}>
                  {formatDate(order.deadline)}
                </span>
              </Info>
              <Info label="Tanggal produksi">{formatDate(order.production_date)}</Info>
              <Info label="Operator">{order.operator_name || 'Belum ditugaskan'}</Info>
              <Info label="Prioritas"><BadgeFor map={PRIORITY} value={order.priority} /></Info>
              <Info label="Selesai">{order.completed_at ? formatDateTime(order.completed_at) : '—'}</Info>
              <Info label="Diperbarui">{order.updated_at ? formatDateTime(order.updated_at) : '—'}</Info>
              {order.notes && <Info label="Catatan customer" className="col-span-2 sm:col-span-3">{order.notes}</Info>}
              {order.production_notes && <Info label="Catatan produksi" className="col-span-2 sm:col-span-3">{order.production_notes}</Info>}
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="px-5 py-4 flex items-center justify-between">
              <h2 className="font-bold text-ink-900">Item potong</h2>
              <span className="text-xs text-ink-500">{order.items.length} baris</span>
            </div>
            <div className="table-wrap">
              <table className="w-full min-w-[520px]">
                <thead className="bg-slate-50/80 border-y border-slate-100">
                  <tr>
                    <th className="th">Layanan / keterangan</th>
                    <th className="th text-right">Qty</th>
                    <th className="th text-right">Harga</th>
                    <th className="th text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {order.items.map((it) => (
                    <tr key={it.id}>
                      <td className="td">
                        <p className="font-medium text-ink-900">{it.service_name || it.description || 'Item custom'}</p>
                        <p className="text-[11px] text-ink-500">{[it.description, it.design].filter(Boolean).join(' · ') || '—'}</p>
                      </td>
                      <td className="td text-right tabular-nums">{num(it.qty)} {UNIT_LABEL[it.unit] || it.unit}</td>
                      <td className="td text-right tabular-nums">{rupiah(it.unit_price)}</td>
                      <td className="td text-right font-semibold tabular-nums">{rupiah(it.subtotal)}</td>
                    </tr>
                  ))}
                  {order.items.length === 0 && (
                    <tr><td colSpan={4} className="td text-center text-amber-700 py-6">Order ini belum memiliki item.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-4 bg-slate-50/50 border-t border-slate-100">
              <div className="ml-auto max-w-xs space-y-1.5 text-sm">
                <Row label="Subtotal item" value={rupiah(order.items_total)} />
                {order.discount > 0 && <Row label="Diskon" value={`− ${rupiah(order.discount)}`} />}
                <Row label="Total" value={rupiah(order.total)} bold />
                <Row label="Dibayar" value={rupiah(order.paid)} tone="text-emerald-700" />
                {order.pending_amount > 0 && <Row label="Menunggu tinjauan" value={rupiah(order.pending_amount)} tone="text-amber-700" />}
                <div className="pt-1.5 border-t border-slate-200">
                <Row label="Sisa tagihan" value={rupiah(order.balance)} bold tone={order.balance > 0 ? 'text-rose-700' : 'text-emerald-700'} />
                </div>
              </div>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="px-5 py-4 flex items-center justify-between">
              <h2 className="font-bold text-ink-900">Pembayaran</h2>
              {can('payment.write') && order.balance > 0 && order.status !== 'dibatalkan' && (
                <button className="btn-primary btn-sm no-print" onClick={() => setPayOpen(true)}><CreditCard size={14} /> Catat bayar</button>
              )}
            </div>
            <div className="table-wrap">
              <table className="w-full min-w-[560px]">
                <thead className="bg-slate-50/80 border-y border-slate-100">
                  <tr>
                    <th className="th">Kode / tanggal</th>
                    <th className="th">Metode</th>
                    <th className="th">Status</th>
                    <th className="th text-right">Jumlah</th>
                    <th className="th"><span className="sr-only">Aksi</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {order.payments.map((p) => (
                    <tr key={p.id}>
                      <td className="td">
                        <p className="font-medium">{p.code}{p.batch_ref ? <span className="text-[10px] text-brand-700 ml-1">({p.batch_ref})</span> : null}</p>
                        <p className="text-[11px] text-ink-500">{formatDateTime(p.paid_at)}{p.reference ? ` · ${p.reference}` : ''}</p>
                      </td>
                      <td className="td">{METHOD[p.method] || p.method}</td>
                      <td className="td"><BadgeFor map={PAYMENT_STATE} value={p.status} /></td>
                      <td className="td text-right font-semibold tabular-nums">{rupiah(p.amount)}</td>
                      <td className="td text-right">
                        <Link to={`/receipts/${p.id}`} target="_blank" className="text-brand-700 hover:underline text-xs">Kuitansi</Link>
                        {p.has_proof && <button className="text-xs text-ink-500 ml-2 hover:underline" onClick={() => openProof(p.id)}>Bukti</button>}
                      </td>
                    </tr>
                  ))}
                  {order.payments.length === 0 && (
                    <tr><td colSpan={5} className="td text-center text-ink-500 py-6">Belum ada pembayaran.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-ink-900">Lampiran desain</h2>
              {can('order.write') && (
                <>
                  <input ref={fileRef} type="file" className="hidden" accept="image/*,application/pdf"
                    onChange={(e) => uploadFile(e.target.files?.[0])} />
                  <button className="btn-secondary btn-sm no-print" onClick={() => fileRef.current?.click()} disabled={uploading}>
                    {uploading ? <Spinner size={13} /> : <Upload size={14} />} Unggah
                  </button>
                </>
              )}
            </div>
            {order.attachments.length === 0 ? (
              <p className="text-sm text-ink-500">Belum ada file. Unggah gambar desain atau PDF referensi.</p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-2">
                {order.attachments.map((a) => (
                  <div key={a.id} className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2.5">
                    <Paperclip size={15} className="text-ink-500 shrink-0" />
                    <button className="flex-1 min-w-0 text-left" onClick={() => openAttachment(a.id)}>
                      <p className="text-sm font-medium truncate hover:text-brand-700">{a.filename}</p>
                      <p className="text-[11px] text-ink-500">{Math.round(a.size / 1024)} KB · {formatDate(a.created_at)}</p>
                    </button>
                    {can('order.write') && (
                      <button className="p-1 text-rose-500 hover:bg-rose-50 rounded" onClick={() => removeAttachment(a.id)} aria-label="Hapus">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card p-5">
            <h2 className="font-bold text-ink-900 flex items-center gap-2 mb-4"><History size={18} /> Riwayat perubahan</h2>
            <ol className="relative border-l border-slate-200 ml-2 space-y-4">
              {order.timeline.map((t) => (
                <li key={t.id} className="ml-4">
                  <span className="absolute -left-[5px] mt-1.5 w-2.5 h-2.5 rounded-full bg-brand-500 ring-4 ring-white" />
                  <p className="text-sm text-ink-900">{t.summary}</p>
                  <p className="text-[11px] text-ink-500 mt-0.5">{t.actor_name} ({t.actor_role}) · {formatDateTime(t.created_at)}</p>
                  {t.before_json && t.after_json && <Diff before={t.before_json} after={t.after_json} />}
                </li>
              ))}
              {order.timeline.length === 0 && <li className="ml-4 text-sm text-ink-500">Belum ada riwayat.</li>}
            </ol>
          </div>
        </div>

        <div className="space-y-4">
          <div className="card p-5">
            <h2 className="font-bold text-ink-900 flex items-center gap-2 mb-3"><CreditCard size={17} /> Tagihan</h2>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-ink-500">Total tagihan</p>
              <p className="text-xl font-bold">{rupiah(order.total)}</p>
              <div className="mt-2 flex justify-between gap-2 text-xs">
                <span className="text-emerald-700">Dibayar {rupiah(order.paid)}</span>
                <span className={order.balance > 0 ? 'text-rose-700 font-semibold' : 'text-emerald-700'}>Sisa {rupiah(order.balance)}</span>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                <div className="h-full bg-emerald-500" style={{ width: `${order.total ? Math.min((order.paid / order.total) * 100, 100) : 0}%` }} />
              </div>
            </div>
            {order.balance > 0 && <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mt-3">Ingatkan customer untuk melunasi sisa tagihan.</p>}
          </div>

          {(can('production.write') || can('order.write')) && (
            <div className="card p-5">
              <h2 className="font-bold text-ink-900 flex items-center gap-2 mb-3"><Factory size={17} /> Penugasan produksi</h2>
              <div className="space-y-3">
                <Field label="Operator">
                  <select className="input" value={prod?.operator_id || ''} onChange={(e) => setProd({ ...prod, operator_id: e.target.value })}>
                    <option value="">Belum ditugaskan</option>
                    {users.map((u) => <option key={u.id} value={u.id}>{u.name} — {u.role_label || u.role}</option>)}
                  </select>
                </Field>
                <Field label="Tanggal produksi">
                  <input type="date" className="input" value={prod?.production_date || ''} onChange={(e) => setProd({ ...prod, production_date: e.target.value })} />
                </Field>
                <Field label="Prioritas">
                  <select className="input" value={prod?.priority || 'normal'} onChange={(e) => setProd({ ...prod, priority: e.target.value })}>
                    {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </Field>
                <Field label="Catatan produksi">
                  <textarea className="input min-h-[70px]" value={prod?.production_notes || ''} onChange={(e) => setProd({ ...prod, production_notes: e.target.value })} />
                </Field>
                <button className="btn-primary w-full mt-1" onClick={saveProd} disabled={busy}>
                  {busy ? <Spinner size={15} /> : <Save size={15} />} Simpan penugasan
                </button>
              </div>
            </div>
          )}

          <div className="card p-5 text-sm">
            <h2 className="font-bold text-ink-900 mb-3">Akses cepat</h2>
            <div className="space-y-2">
              <Link to={`/customers/${order.customer_id}`} className="flex items-center gap-2 text-brand-700 hover:underline"><User size={15} /> Lihat profil customer</Link>
              <Link to={`/orders?customer_id=${order.customer_id}`} className="flex items-center gap-2 text-brand-700 hover:underline"><FileText size={15} /> Order lain customer ini</Link>
              <Link to={`/receipts/order-${order.id}`} target="_blank" className="flex items-center gap-2 text-brand-700 hover:underline"><Printer size={15} /> Cetak nota order</Link>
            </div>
          </div>
        </div>
      </div>

      <PaymentModal open={payOpen} onClose={() => setPayOpen(false)} order={order} onSaved={load} />
      <ConfirmDialog open={cancelOpen} onClose={() => setCancelOpen(false)} onConfirm={() => changeStatus('dibatalkan')}
        title="Batalkan order?" confirmLabel="Batalkan order" busy={busy}
        message={`Order ${order.order_no} akan ditandai dibatalkan. Pembayaran yang sudah masuk tidak dapat dibatalkan oleh aksi ini.`} />
      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={removeOrder}
        title="Hapus order?" confirmLabel="Hapus permanen" busy={busy}
        message={`Order ${order.order_no}, item, pembayaran, dan lampirannya akan dihapus permanen. Riwayat audit tetap tersimpan.`} />
    </div>
  )
}

function Info({ label, children, className = '' }) {
  return (
    <div className={className}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-500 leading-snug">{label}</p>
      <div className="mt-1 text-ink-900 leading-relaxed">{children}</div>
    </div>
  )
}

function Row({ label, value, bold, tone }) {
  return (
    <div className={`flex justify-between gap-6 ${tone || ''}`}>
      <span className={bold ? 'font-semibold' : 'text-ink-500'}>{label}</span>
      <span className={`tabular-nums ${bold ? 'font-bold' : ''}`}>{value}</span>
    </div>
  )
}

function Diff({ before, after }) {
  let b = {}
  let a = {}
  try { b = JSON.parse(before) } catch { return null }
  try { a = JSON.parse(after) } catch { return null }
  const keys = Object.keys(a).filter((k) => String(b[k] ?? '') !== String(a[k] ?? '') && !['name', 'role', 'password_changed'].includes(k))
  if (!keys.length) return null
  return (
    <div className="mt-1.5 text-[11px] bg-slate-50 rounded-lg px-2.5 py-1.5 space-y-0.5">
      {keys.map((k) => (
        <p key={k} className="text-ink-500">
          <span className="font-medium text-ink-700">{k.replace(/_/g, ' ')}:</span> {String(b[k] ?? '—')} → {String(a[k] ?? '—')}
        </p>
      ))}
    </div>
  )
}
