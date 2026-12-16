import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { MessageCircle, Pencil, Plus, RotateCcw, Search, UserPlus } from 'lucide-react'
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

const DEFAULT_FILTERS = { status: 'aktif', debt: 'semua', balance: 'semua', sort: 'name' }

export default function Customers() {
  const [rows, setRows] = useState(null)
  const [q, setQ] = useState('')
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [modal, setModal] = useState({ open: false, customer: null })
  const { can } = useAuth()
  const biz = useBusiness()
  const toast = useToast()
  const waTemplate = biz.templates?.general || DEFAULT_WA.general

  const load = async () => {
    try {
      const params = new URLSearchParams()
      if (q) params.set('q', q)
      setRows(await api(`/customers?${params}`))
    } catch (e) {
      toast.error(e.message)
    }
  }

  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [q])

  const shown = useMemo(() => {
    if (!rows) return []
    const list = rows.filter((c) => {
      if (filters.status === 'aktif' && !c.active) return false
      if (filters.status === 'nonaktif' && c.active) return false
      if (filters.debt === 'ada' && !(c.debt > 0)) return false
      if (filters.debt === '30' && !(c.debt > 0 && c.debt_age_days >= 30)) return false
      if (filters.debt === 'lunas' && c.debt > 0) return false
      if (filters.balance === 'ada' && !(c.balance > 0)) return false
      if (filters.balance === 'tanpa' && c.balance > 0) return false
      return true
    })
    const byName = (a, b) => a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
    return [...list].sort((a, b) => {
      if (filters.sort === 'name_desc') return byName(b, a)
      if (filters.sort === 'debt') return (b.debt || 0) - (a.debt || 0) || byName(a, b)
      if (filters.sort === 'balance') return (b.balance || 0) - (a.balance || 0) || byName(a, b)
      if (filters.sort === 'orders') return (b.order_count || 0) - (a.order_count || 0) || byName(a, b)
      if (filters.sort === 'newest') return (b.id || 0) - (a.id || 0)
      return byName(a, b)
    })
  }, [rows, filters])

  const setFilter = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }))
  const isDefault = Object.keys(DEFAULT_FILTERS).every((k) => filters[k] === DEFAULT_FILTERS[k])

  return (
    <div>
      <PageHeader title="Customer" subtitle="Data pelanggan, riwayat order, dan sisa tagihan."
        actions={can('customer.write') && (
          <button className="btn-primary" onClick={() => setModal({ open: true, customer: null })}><UserPlus size={16} /> Customer baru</button>
        )} />

      <div className="card">
        <div className="p-3 sm:p-4 border-b border-slate-100 space-y-3">
          <div>
            <label htmlFor="customer-search" className="block text-xs font-medium text-ink-600 mb-1">Cari customer</label>
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
              <input id="customer-search" className="input pl-9" placeholder="Cari nama, telepon, atau kode customer…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[132px] flex-1 sm:flex-none">
              <label htmlFor="customer-status" className="block text-xs font-medium text-ink-600 mb-1">Status</label>
              <select id="customer-status" className="input" value={filters.status} onChange={setFilter('status')}>
                <option value="aktif">Aktif</option>
                <option value="nonaktif">Nonaktif</option>
                <option value="semua">Semua status</option>
              </select>
            </div>
            <div className="min-w-[150px] flex-1 sm:flex-none">
              <label htmlFor="customer-debt" className="block text-xs font-medium text-ink-600 mb-1">Piutang</label>
              <select id="customer-debt" className="input" value={filters.debt} onChange={setFilter('debt')}>
                <option value="semua">Semua</option>
                <option value="ada">Ada piutang</option>
                <option value="30">Piutang &gt; 30 hari</option>
                <option value="lunas">Tanpa piutang</option>
              </select>
            </div>
            <div className="min-w-[132px] flex-1 sm:flex-none">
              <label htmlFor="customer-balance" className="block text-xs font-medium text-ink-600 mb-1">Saldo</label>
              <select id="customer-balance" className="input" value={filters.balance} onChange={setFilter('balance')}>
                <option value="semua">Semua</option>
                <option value="ada">Ada saldo</option>
                <option value="tanpa">Tanpa saldo</option>
              </select>
            </div>
            <div className="min-w-[160px] flex-1 sm:flex-none">
              <label htmlFor="customer-sort" className="block text-xs font-medium text-ink-600 mb-1">Urutkan</label>
              <select id="customer-sort" className="input" value={filters.sort} onChange={setFilter('sort')}>
                <option value="name">Nama A–Z</option>
                <option value="name_desc">Nama Z–A</option>
                <option value="debt">Piutang terbesar</option>
                <option value="balance">Saldo terbesar</option>
                <option value="orders">Order terbanyak</option>
                <option value="newest">Terbaru</option>
              </select>
            </div>
            {!isDefault && (
              <button type="button" className="btn-secondary" onClick={() => setFilters(DEFAULT_FILTERS)}>
                <RotateCcw size={14} /> Reset filter
              </button>
            )}
          </div>
        </div>

        {!rows ? <LoadingBlock variant="table" /> : rows.length === 0 ? (
          <EmptyState title="Customer tidak ditemukan" description="Coba kata kunci lain atau tambahkan customer baru."
            action={can('customer.write') && <button className="btn-primary" onClick={() => setModal({ open: true, customer: null })}>
              <Plus size={16} /> Customer baru</button>} />
        ) : shown.length === 0 ? (
          <EmptyState title="Tidak ada customer yang cocok"
            description="Ubah atau reset filter untuk melihat customer lain."
            action={<button type="button" className="btn-secondary" onClick={() => setFilters(DEFAULT_FILTERS)}>
              <RotateCcw size={14} /> Reset filter</button>} />
        ) : (
          <div className="table-wrap max-w-full">
            <p className="px-3 sm:px-4 pt-3 pb-2 text-xs text-ink-500">Menampilkan {shown.length} dari {rows.length} customer</p>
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
                {shown.map((c) => (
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
