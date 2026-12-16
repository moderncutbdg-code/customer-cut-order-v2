import React, { useEffect, useMemo, useState } from 'react'
import { LayoutGrid, List, Pencil, Plus, Scissors, Search } from 'lucide-react'
import { api } from '../api'
import { Badge, EmptyState, Field, LoadingBlock, Modal, PageHeader, Spinner, useToast } from '../components/ui'
import { UNIT_LABEL, rupiah } from '../utils'
import { useAuth } from '../auth'

const UNITS = Object.keys(UNIT_LABEL)
const blank = { name: '', unit: 'meter', price: '', active: 1 }
const SORTS = {
  name_asc: 'Nama A–Z',
  name_desc: 'Nama Z–A',
  price_desc: 'Harga tertinggi',
  price_asc: 'Harga terendah',
  newest: 'Terbaru',
}
const VIEW_KEY = 'lasercut.services.view'

export default function Services() {
  const { can } = useAuth()
  const toast = useToast()
  const [rows, setRows] = useState(null)
  const [modal, setModal] = useState({ open: false, item: null })
  const [form, setForm] = useState(blank)
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const [sort, setSort] = useState('name_asc')
  const [view, setView] = useState(() => localStorage.getItem(VIEW_KEY) || 'card')

  const changeView = (v) => {
    setView(v)
    localStorage.setItem(VIEW_KEY, v)
  }

  const shown = useMemo(() => {
    const arr = (rows || []).filter((s) => {
      const key = `${s.name} ${UNIT_LABEL[s.unit] || s.unit}`.toLowerCase()
      return key.includes(q.trim().toLowerCase())
    })
    const byName = (a, b) => a.name.localeCompare(b.name, 'id', { sensitivity: 'base' })
    switch (sort) {
      case 'name_desc': return arr.sort((a, b) => byName(b, a))
      case 'price_desc': return arr.sort((a, b) => b.price - a.price)
      case 'price_asc': return arr.sort((a, b) => a.price - b.price)
      case 'newest': return arr.sort((a, b) => b.id - a.id)
      default: return arr.sort(byName)
    }
  }, [rows, q, sort])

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

      {!rows ? <LoadingBlock variant="table" /> : rows.length === 0 ? (
        <div className="card"><EmptyState title="Belum ada layanan" /></div>
      ) : (
        <>
          <div className="card mb-3 p-3 sm:p-4 flex flex-col sm:flex-row gap-2 sm:items-center">
            <div className="flex-1">
              <label htmlFor="service-search" className="block text-xs font-medium text-ink-600 mb-1">Cari layanan</label>
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
                <input id="service-search" className="input pl-9" placeholder="Cari nama atau satuan layanan…"
                  value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select className="input sm:w-44" aria-label="Urutkan layanan" value={sort} onChange={(e) => setSort(e.target.value)}>
                {Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <div className="flex rounded-xl border border-slate-200 overflow-hidden shrink-0">
                <button type="button" aria-label="Tampilan kartu" aria-pressed={view === 'card'}
                  className={`p-2 ${view === 'card' ? 'bg-brand-600 text-white' : 'bg-white text-ink-600 hover:bg-slate-50'}`}
                  onClick={() => changeView('card')}>
                  <LayoutGrid size={16} />
                </button>
                <button type="button" aria-label="Tampilan tabel" aria-pressed={view === 'table'}
                  className={`p-2 ${view === 'table' ? 'bg-brand-600 text-white' : 'bg-white text-ink-600 hover:bg-slate-50'}`}
                  onClick={() => changeView('table')}>
                  <List size={16} />
                </button>
              </div>
            </div>
          </div>

          <p className="text-xs text-ink-500 mb-2">{shown.length} dari {rows.length} layanan</p>

          {shown.length === 0 ? (
            <div className="card"><EmptyState title="Layanan tidak ditemukan" description="Coba kata kunci lain." /></div>
          ) : view === 'table' ? (
            <div className="card">
              <div className="table-wrap">
                <table className="w-full md:min-w-[560px]">
                  <thead className="bg-slate-50/80 border-b border-slate-100">
                    <tr>
                      <th className="th">Layanan</th>
                      <th className="th">Satuan</th>
                      <th className="th text-right">Harga</th>
                      <th className="th">Status</th>
                      <th className="th"><span className="sr-only">Aksi</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {shown.map((s) => (
                      <tr key={s.id} className={`hover:bg-slate-50/60 ${!s.active ? 'opacity-60' : ''}`}>
                        <td className="td font-semibold text-ink-900">{s.name}</td>
                        <td className="td">{UNIT_LABEL[s.unit] || s.unit}</td>
                        <td className="td text-right tabular-nums font-semibold">{rupiah(s.price)}</td>
                        <td className="td">
                          {s.active ? <Badge tone="green">aktif</Badge> : <Badge tone="slate">nonaktif</Badge>}
                        </td>
                        <td className="td text-right">
                          {can('service.write') && (
                            <button className="p-1.5 rounded-lg text-ink-500 hover:bg-slate-100"
                              aria-label={`Ubah layanan ${s.name}`} onClick={() => openModal(s)}>
                              <Pencil size={15} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {shown.map((s) => (
                <div key={s.id} className={`card p-4 flex flex-col ${!s.active ? 'opacity-60' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center"><Scissors size={17} /></span>
                    <div className="flex items-center gap-1">
                      {!s.active && <Badge tone="slate">nonaktif</Badge>}
                      {can('service.write') && (
                        <button className="p-1.5 rounded-lg text-ink-500 hover:bg-slate-100" onClick={() => openModal(s)}
                          title="Ubah" aria-label={`Ubah layanan ${s.name}`}>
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
        </>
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
              <input type="number" min="0" step="1" className="input" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required />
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
