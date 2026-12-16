import React, { useEffect, useState } from 'react'
import { FileDown, Plus, Trash2, Wallet } from 'lucide-react'
import { api, downloadFile } from '../api'
import { ConfirmDialog, EmptyState, Field, KpiCard, LoadingBlock, Modal, PageHeader, Spinner, useToast } from '../components/ui'
import { METHOD, formatDate, rupiah } from '../utils'
import { useAuth } from '../auth'

const CATEGORIES = ['Bahan Baku', 'Listrik & Gas', 'Gaji Operator', 'Perawatan Mesin', 'Transportasi', 'Sewa Tempat', 'Operasional']

export default function Expenses() {
  const { can } = useAuth()
  const toast = useToast()
  const [rows, setRows] = useState(null)
  const [meta, setMeta] = useState({ total_amount: 0 })
  const [filters, setFilters] = useState({ from: '', to: '', category: '', q: '' })
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ description: '', category: 'Operasional', amount: '', method: 'tunai', spent_at: new Date().toISOString().slice(0, 10) })
  const [saving, setSaving] = useState(false)

  const load = async () => {
    try {
      const p = new URLSearchParams()
      Object.entries(filters).forEach(([k, v]) => v && p.set(k, v))
      const res = await api(`/expenses?${p}`)
      setRows(res.data)
      setMeta(res)
    } catch (e) { toast.error(e.message) }
  }

  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [filters])

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await api('/expenses', { method: 'POST', body: { ...form, amount: Number(form.amount) } })
      toast.success('Pengeluaran dicatat.')
      setOpen(false)
      setForm({ description: '', category: 'Operasional', amount: '', method: 'tunai', spent_at: new Date().toISOString().slice(0, 10) })
      load()
    } catch (err) { toast.error(err.message) } finally { setSaving(false) }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await api(`/expenses/${confirm.id}`, { method: 'DELETE' })
      toast.success('Pengeluaran dihapus.')
      setConfirm(null)
      load()
    } catch (e) { toast.error(e.message) } finally { setBusy(false) }
  }

  const byCategory = (rows || []).reduce((acc, r) => {
    acc[r.category] = (acc[r.category] || 0) + r.amount
    return acc
  }, {})
  const topCategory = Object.entries(byCategory).sort((a, b) => b[1] - a[1])[0]

  return (
    <div>
      <PageHeader title="Pengeluaran" subtitle="Bahan baku, listrik, gaji operator, dan biaya operasional lain."
        actions={
          <>
            <button className="btn-secondary" onClick={() => downloadFile(`/reports/export?type=expenses&from=${filters.from || '2000-01-01'}&to=${filters.to || new Date().toISOString().slice(0, 10)}`, 'pengeluaran.csv')}>
              <FileDown size={16} /> Ekspor
            </button>
            {can('expense.write') && <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16} /> Catat pengeluaran</button>}
          </>
        } />

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
        <KpiCard label="Total pengeluaran" value={rupiah(meta.total_amount || 0)} icon={Wallet} tone="rose" hint="Sesuai filter" />
        <KpiCard label="Jumlah catatan" value={rows?.length ?? '…'} icon={Wallet} tone="slate" />
        <KpiCard label="Kategori terbesar" value={topCategory ? topCategory[0] : '—'} icon={Wallet} tone="amber"
          hint={topCategory ? rupiah(topCategory[1]) : ''} />
      </div>

      <div className="card">
        <div className="p-3 sm:p-4 border-b border-slate-100 grid grid-cols-2 lg:grid-cols-4 gap-2">
          <input type="date" className="input" aria-label="Dari tanggal" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} />
          <input type="date" className="input" aria-label="Sampai tanggal" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} />
          <select className="input" aria-label="Kategori pengeluaran" value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
            <option value="">Semua kategori</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input className="input" aria-label="Cari keterangan pengeluaran" placeholder="Cari keterangan…" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
        </div>

        {!rows ? <LoadingBlock variant="table" /> : rows.length === 0 ? <EmptyState title="Belum ada pengeluaran" /> : (
          <div className="table-wrap">
            <table className="w-full min-w-[620px]">
              <thead className="bg-slate-50/80 border-b border-slate-100">
                <tr>
                  <th className="th">Tanggal</th>
                  <th className="th">Keterangan</th>
                  <th className="th">Kategori</th>
                  <th className="th">Metode</th>
                  <th className="th text-right">Jumlah</th>
                  <th className="th"><span className="sr-only">Aksi</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="td text-ink-500 whitespace-nowrap">{formatDate(r.spent_at)}</td>
                    <td className="td">
                      <p className="font-medium text-ink-900">{r.description}</p>
                      <p className="text-[11px] text-ink-500">{r.created_by_name || '—'}{r.order_no ? ` · ${r.order_no}` : ''}</p>
                    </td>
                    <td className="td"><span className="badge bg-slate-100 text-slate-700">{r.category}</span></td>
                    <td className="td">{METHOD[r.method] || r.method}</td>
                    <td className="td text-right font-semibold tabular-nums">{rupiah(r.amount)}</td>
                    <td className="td text-right">
                      {can('expense.delete') && (
                        <button className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg" onClick={() => setConfirm(r)} title="Hapus">
                          <Trash2 size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Catat pengeluaran"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setOpen(false)}>Batal</button>
            <button className="btn-primary" type="button" onClick={submit} disabled={saving}>{saving ? <Spinner size={16} /> : null} Simpan</button>
          </>
        }>
        <form id="expense-form" onSubmit={submit} className="space-y-3">
          <Field label="Keterangan *">
            <input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required autoFocus />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Kategori">
              <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Jumlah (Rp) *">
              <input type="number" min="1" step="1" className="input" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required />
            </Field>
            <Field label="Metode">
              <select className="input" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                {Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="Tanggal">
              <input type="date" className="input" value={form.spent_at} onChange={(e) => setForm({ ...form, spent_at: e.target.value })} />
            </Field>
          </div>
          <p className="text-xs text-ink-500">Pengeluaran yang dicatat mempengaruhi laporan laba pada periode tanggal tersebut.</p>
        </form>
      </Modal>

      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} onConfirm={remove} busy={busy}
        title="Hapus pengeluaran?" message={confirm ? `"${confirm.description}" sebesar ${rupiah(confirm.amount)} akan dihapus.` : ''} />
    </div>
  )
}
