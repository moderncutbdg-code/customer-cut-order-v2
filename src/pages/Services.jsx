import React, { useEffect, useState } from 'react'
import { Package, Pencil, Plus, Scissors } from 'lucide-react'
import { api } from '../api'
import { Badge, EmptyState, Field, LoadingBlock, Modal, PageHeader, Spinner, useToast } from '../components/ui'
import { UNIT_LABEL, rupiah } from '../utils'
import { useAuth } from '../auth'

const UNITS = Object.keys(UNIT_LABEL)
const blank = { name: '', unit: 'meter', price: '', active: 1 }

export default function Services() {
  const { can } = useAuth()
  const toast = useToast()
  const [rows, setRows] = useState(null)
  const [modal, setModal] = useState({ open: false, item: null })
  const [form, setForm] = useState(blank)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    try { setRows(await api('/services')) } catch (e) { toast.error(e.message) }
  }
  useEffect(() => { load() }, [])

  const openModal = (item) => {
    setForm(item ? { name: item.name, unit: item.unit, price: item.price, active: item.active } : blank)
    setModal({ open: true, item })
  }

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const body = { ...form, price: Number(form.price) }
      if (modal.item) await api(`/services/${modal.item.id}`, { method: 'PUT', body })
      else await api('/services', { method: 'POST', body })
      toast.success(modal.item ? 'Layanan diperbarui.' : 'Layanan ditambahkan.')
      setModal({ open: false, item: null })
      load()
    } catch (err) { toast.error(err.message) } finally { setBusy(false) }
  }

  return (
    <div>
      <PageHeader title="Layanan" subtitle="Daftar jasa potong laser dan harga satuan default."
        actions={can('service.write') && <button className="btn-primary" onClick={() => openModal(null)}><Plus size={16} /> Layanan baru</button>} />

      {!rows ? <LoadingBlock /> : rows.length === 0 ? (
        <div className="card"><EmptyState title="Belum ada layanan" /></div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {rows.map((s) => (
            <div key={s.id} className={`card p-4 flex flex-col ${!s.active ? 'opacity-60' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <span className="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center"><Scissors size={17} /></span>
                <div className="flex items-center gap-1">
                  {!s.active && <Badge tone="slate">nonaktif</Badge>}
                  {can('service.write') && (
                    <button className="p-1.5 rounded-lg text-ink-500 hover:bg-slate-100" onClick={() => openModal(s)} title="Ubah">
                      <Pencil size={15} />
                    </button>
                  )}
                </div>
              </div>
              <p className="mt-3 font-semibold text-ink-900">{s.name}</p>
              <p className="text-sm text-ink-500">
                {rupiah(s.price)} <span className="text-xs">/ {UNIT_LABEL[s.unit] || s.unit}</span>
              </p>
            </div>
          ))}
        </div>
      )}

      <Modal open={modal.open} onClose={() => setModal({ open: false, item: null })} title={modal.item ? 'Ubah layanan' : 'Layanan baru'}
        footer={
          <>
            <button className="btn-secondary" onClick={() => setModal({ open: false, item: null })}>Batal</button>
            <button className="btn-primary" type="button" onClick={submit} disabled={busy}>{busy ? <Spinner size={16} /> : null} Simpan</button>
          </>
        }>
        <form id="service-form" onSubmit={submit} className="space-y-3">
          <Field label="Nama layanan *">
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Satuan">
              <select className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                {UNITS.map((u) => <option key={u} value={u}>{UNIT_LABEL[u]}</option>)}
              </select>
            </Field>
            <Field label="Harga default (Rp) *">
              <input type="number" min="0" step="500" className="input" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required />
            </Field>
          </div>
          <Field label="Status">
            <select className="input" value={form.active} onChange={(e) => setForm({ ...form, active: Number(e.target.value) })}>
              <option value={1}>Aktif</option>
              <option value={0}>Nonaktif</option>
            </select>
          </Field>
        </form>
      </Modal>
    </div>
  )
}
