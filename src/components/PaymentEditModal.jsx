import React, { useEffect, useState } from 'react'
import { Image as ImageIcon } from 'lucide-react'
import { api } from '../api'
import { Modal, Spinner, useToast } from './ui'
import { METHOD, PAYMENT_STATE, formatDate } from '../utils'

function toDateInput(value) {
  return value ? String(value).slice(0, 10) : ''
}

export default function PaymentEditModal({ payment, onClose, onSaved, onViewProof }) {
  const toast = useToast()
  const [form, setForm] = useState({ amount: '', method: 'tunai', reference: '', status: 'ditolak', notes: '', paid_at: '' })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!payment) return
    setForm({
      amount: String(payment.amount || ''),
      method: METHOD[payment.method] ? payment.method : 'tunai',
      reference: payment.reference || '',
      status: PAYMENT_STATE[payment.status] && payment.status !== 'ditolak' ? payment.status : 'ditolak',
      notes: payment.notes || '',
      paid_at: toDateInput(payment.paid_at),
    })
  }, [payment])

  const save = async (e) => {
    e.preventDefault()
    const amount = Number(form.amount)
    if (!Number.isFinite(amount) || amount <= 0) return toast.error('Jumlah pembayaran harus lebih dari 0.')
    setBusy(true)
    try {
      await api(`/payments/${payment.id}`, {
        method: 'PUT',
        body: { ...form, amount: Math.round(amount) },
      })
      toast.success(`Pembayaran ${payment.code} diperbarui.`)
      onSaved?.()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={!!payment} onClose={onClose} title={payment ? `Edit pembayaran ${payment.code}` : 'Edit pembayaran'}>
      {payment && (
        <form onSubmit={save} className="space-y-3">
          <p className="text-xs text-ink-500">
            Order <b>{payment.order_no}</b> · {payment.customer_name} · {payment.status === 'ditolak' ? 'dibatalkan' : 'dibayar'} pada {formatDate(payment.paid_at)}
          </p>
          {!!payment.has_proof && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="flex items-center gap-2 text-xs text-ink-700">
                <ImageIcon size={14} className="text-brand-600 shrink-0" /> Foto bukti pembayaran dilampirkan
              </span>
              <button type="button" className="btn-secondary btn-sm shrink-0" onClick={() => onViewProof?.(payment)}>
                Lihat bukti
              </button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Jumlah dibayar</label>
              <input type="number" min="0" step="1" className="input" aria-label="Jumlah dibayar" value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
            </div>
            <div>
              <label className="label">Metode</label>
              <select className="input" aria-label="Metode pembayaran" value={form.method}
                onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}>
                {Object.entries(METHOD).filter(([k]) => k !== 'saldo' || form.method === 'saldo').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Tanggal bayar</label>
              <input type="date" className="input" aria-label="Tanggal bayar" value={form.paid_at}
                onChange={(e) => setForm((f) => ({ ...f, paid_at: e.target.value }))} />
            </div>
            <div>
              <label className="label">Status verifikasi</label>
              <select className="input" aria-label="Status verifikasi" value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                <option value="ditolak">Ditolak (dibatalkan)</option>
                <option value="pending">Perlu ditinjau</option>
                <option value="diverifikasi">Terverifikasi (dihitung lunas)</option>
              </select>
            </div>
            <div>
              <label className="label">Referensi transaksi</label>
              <input className="input" aria-label="Referensi transaksi" placeholder="No. transfer / QRIS" value={form.reference}
                onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))} />
            </div>
            <div>
              <label className="label">Catatan</label>
              <input className="input" aria-label="Catatan pembayaran" placeholder="mis. salah input nominal" value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className="btn-secondary" onClick={onClose}>Batal</button>
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy ? <Spinner size={16} /> : 'Simpan perubahan'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
