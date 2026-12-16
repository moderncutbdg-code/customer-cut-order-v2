import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MessageCircle, Pencil, Plus, Search, UserPlus } from 'lucide-react'
import { api } from '../api'
import { Badge, EmptyState, Field, LoadingBlock, Modal, PageHeader, Spinner, useToast } from '../components/ui'
import { rupiah, waLink, fillTemplate, DEFAULT_WA } from '../utils'
import { useAuth } from '../auth'
import { useBusiness } from '../business'

export function CustomerFormModal({ open, onClose, customer, onSaved }) {
  const toast = useToast()
  const [form, setForm] = useState({ name: '', phone: '', address: '', notes: '', active: 1 })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setForm(customer ? {
      name: customer.name || '', phone: customer.phone || '', address: customer.address || '',
      notes: customer.notes || '', active: customer.active ?? 1,
    } : { name: '', phone: '', address: '', notes: '', active: 1 })
  }, [open, customer])

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const res = customer
        ? await api(`/customers/${customer.id}`, { method: 'PUT', body: form })
        : await api('/customers', { method: 'POST', body: form })
      toast.success(customer ? 'Data customer diperbarui.' : 'Customer ditambahkan.')
      onSaved?.(res)
      onClose()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={customer ? 'Ubah customer' : 'Customer baru'}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Batal</button>
          <button type="button" onClick={submit} className="btn-primary" disabled={busy}>
            {busy ? <Spinner size={16} /> : null} Simpan
          </button>
        </>
      }>
      <form id="customer-form" onSubmit={submit} className="space-y-3">
        <Field label="Nama customer *">
          <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus />
        </Field>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Telepon / WhatsApp">
            <input className="input" placeholder="0812…" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label="Status">
            <select className="input" value={form.active} onChange={(e) => setForm({ ...form, active: Number(e.target.value) })}>
              <option value={1}>Aktif</option>
              <option value={0}>Nonaktif</option>
            </select>
          </Field>
        </div>
        <Field label="Alamat">
          <textarea className="input" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        </Field>
        <Field label="Catatan">
          <textarea className="input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Preferensi, termin pembayaran, dsb." />
        </Field>
      </form>
    </Modal>
  )
}

export default function Customers() {
  const [rows, setRows] = useState(null)
  const [q, setQ] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [overdueOnly, setOverdueOnly] = useState(false)
  const [modal, setModal] = useState({ open: false, customer: null })
  const { can } = useAuth()
  const biz = useBusiness()
  const toast = useToast()
  const waTemplate = biz.templates?.general || DEFAULT_WA.general

  const load = async () => {
    try {
      const params = new URLSearchParams()
      if (q) params.set('q', q)
      if (!showInactive) params.set('active', '1')
      if (overdueOnly) params.set('overdue', '30')
      setRows(await api(`/customers?${params}`))
    } catch (e) {
      toast.error(e.message)
    }
  }

  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [q, showInactive, overdueOnly])

  return (
    <div>
      <PageHeader title="Customer" subtitle="Data pelanggan, riwayat order, dan sisa tagihan."
        actions={can('customer.write') && (
          <button className="btn-primary" onClick={() => setModal({ open: true, customer: null })}><UserPlus size={16} /> Customer baru</button>
        )} />

      <div className="card">
        <div className="p-3 sm:p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-2 sm:items-center">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
            <input className="input pl-9" aria-label="Cari customer" placeholder="Cari nama, telepon, atau kode customer…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm text-ink-700 select-none px-1">
            <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)}
              className="rounded border-slate-300 text-brand-600" />
            Tampilkan nonaktif
          </label>
          <label className="flex items-center gap-2 text-sm text-ink-700 select-none px-1">
            <input type="checkbox" checked={overdueOnly} onChange={(e) => setOverdueOnly(e.target.checked)}
              className="rounded border-slate-300 text-brand-600" />
            Piutang &gt; 30 hari
          </label>
        </div>

        {!rows ? <LoadingBlock variant="table" /> : rows.length === 0 ? (
          <EmptyState title="Customer tidak ditemukan" description="Coba kata kunci lain atau tambahkan customer baru."
            action={can('customer.write') && <button className="btn-primary" onClick={() => setModal({ open: true, customer: null })}>
              <Plus size={16} /> Customer baru</button>} />
        ) : (
          <div className="table-wrap max-w-full">
            <table className="w-full md:min-w-[680px]">
              <thead className="bg-slate-50/80 border-b border-slate-100">
                <tr>
                  <th className="th">Customer</th>
                  <th className="th hidden md:table-cell">Kontak</th>
                  <th className="th text-center">Order</th>
                  <th className="th text-right hidden sm:table-cell">Total bayar</th>
                  <th className="th text-right">Piutang</th>
                  <th className="th text-right hidden sm:table-cell">Saldo</th>
                  <th className="th"><span className="sr-only">Aksi</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/60">
                    <td className="td">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link to={`/customers/${c.id}`} className="font-semibold text-brand-700 hover:underline">{c.name}</Link>
                        {!c.active && <Badge tone="slate">nonaktif</Badge>}
                      </div>
                      <p className="text-[11px] text-ink-500">{c.code}</p>
                    </td>
                    <td className="td hidden md:table-cell">
                      <p>{c.phone || '—'}</p>
                      <p className="text-[11px] text-ink-500 truncate max-w-[220px]">{c.address}</p>
                    </td>
                    <td className="td text-center">{c.order_count}</td>
                    <td className="td text-right tabular-nums hidden sm:table-cell">{rupiah(c.total_paid)}</td>
                    <td className="td text-right tabular-nums">
                      {c.debt > 0 ? (
                        <div className="flex flex-col items-end gap-1">
                          <span className="font-semibold text-rose-600">{rupiah(c.debt)}</span>
                          {c.debt_age_days >= 30 && (
                            <Badge tone="rose">{c.debt_age_days} hari</Badge>
                          )}
                        </div>
                      ) : <span className="text-emerald-600">—</span>}
                    </td>
                    <td className="td text-right tabular-nums hidden sm:table-cell">
                      {c.balance > 0 ? <span className="font-semibold text-brand-700">{rupiah(c.balance)}</span> : <span className="text-ink-500">—</span>}
                    </td>
                    <td className="td">
                      <div className="flex items-center justify-end gap-1">
                        {c.phone && (
                          <a href={waLink(c.phone, fillTemplate(waTemplate, {
                            nama: c.name, usaha: biz.name,
                            total: c.total_paid ? rupiah(c.total_paid) : '',
                            sisa: c.debt > 0 ? rupiah(c.debt) : '',
                            order: '',
                          }).replace(/\s+/g, ' ').trim())} target="_blank" rel="noreferrer"
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50" title="WhatsApp">
                            <MessageCircle size={16} />
                          </a>
                        )}
                        {can('customer.write') && (
                          <button className="p-1.5 rounded-lg text-ink-500 hover:bg-slate-100" onClick={() => setModal({ open: true, customer: c })} title="Ubah">
                            <Pencil size={16} />
                          </button>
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

      <CustomerFormModal open={modal.open} customer={modal.customer} onClose={() => setModal({ open: false, customer: null })} onSaved={load} />
    </div>
  )
}
