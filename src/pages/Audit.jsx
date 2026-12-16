import React, { useEffect, useState } from 'react'
import { Eye, Search, ShieldCheck } from 'lucide-react'
import { api } from '../api'
import { LoadingBlock, Modal, PageHeader, Pagination, useToast } from '../components/ui'
import { formatDateTime } from '../utils'

const ACTION_LABEL = {
  create: 'Membuat', update: 'Mengubah', delete: 'Menghapus', login: 'Login', logout: 'Logout',
  login_failed: 'Login gagal', status_change: 'Ubah status', payment_status: 'Status pembayaran',
  assign: 'Penugasan', backup: 'Backup', backup_auto: 'Backup otomatis', backup_delete: 'Hapus backup',
  attachment: 'Lampiran', attachment_delete: 'Hapus lampiran', batch_payment: 'Pembayaran batch',
  password_change: 'Ganti password',
}

const ACTION_TONE = {
  create: 'bg-emerald-100 text-emerald-800', update: 'bg-sky-100 text-sky-800', delete: 'bg-rose-100 text-rose-700',
  login: 'bg-slate-100 text-slate-600', login_failed: 'bg-rose-100 text-rose-700', logout: 'bg-slate-100 text-slate-600',
  backup: 'bg-violet-100 text-violet-700', backup_auto: 'bg-violet-50 text-violet-700',
}

export default function Audit() {
  const toast = useToast()
  const [data, setData] = useState(null)
  const [filters, setFilters] = useState({ q: '', entity: '', action: '', from: '', to: '' })
  const [page, setPage] = useState(1)
  const [detail, setDetail] = useState(null)

  const load = async () => {
    try {
      const p = new URLSearchParams()
      Object.entries(filters).forEach(([k, v]) => v && p.set(k, v))
      p.set('page', page)
      setData(await api(`/audit?${p}`))
    } catch (e) { toast.error(e.message) }
  }

  useEffect(() => {
    const t = setTimeout(load, 250)
    return () => clearTimeout(t)
  }, [filters, page])

  return (
    <div>
      <PageHeader title="Audit Aktivitas" subtitle="Catatan perubahan data yang hanya dapat dibaca dan tidak bisa diedit." />

      <div className="rounded-xl bg-brand-50 border border-brand-100 px-4 py-3 text-sm text-brand-800 mb-4 flex items-center gap-2">
        <ShieldCheck size={16} /> {data?.total || 0} catatan audit tersimpan. Catatan hanya-baca: percobaan mengubah atau menghapus ditolak sistem.
      </div>

      <div className="card">
        <div className="p-3 sm:p-4 border-b border-slate-100 grid grid-cols-2 lg:grid-cols-6 gap-2">
          <div className="relative col-span-2 lg:col-span-2">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
            <input className="input pl-9" aria-label="Cari catatan audit" placeholder="Cari ringkasan atau pengguna…" value={filters.q}
              onChange={(e) => { setPage(1); setFilters({ ...filters, q: e.target.value }) }} />
          </div>
          <select className="input" aria-label="Filter entitas" value={filters.entity} onChange={(e) => { setPage(1); setFilters({ ...filters, entity: e.target.value }) }}>
            <option value="">Semua entitas</option>
            {(data?.entities || []).map((e) => <option key={e} value={e}>{e}</option>)}
          </select>
          <select className="input" aria-label="Filter aksi" value={filters.action} onChange={(e) => { setPage(1); setFilters({ ...filters, action: e.target.value }) }}>
            <option value="">Semua aksi</option>
            {(data?.actions || []).map((a) => <option key={a} value={a}>{ACTION_LABEL[a] || a}</option>)}
          </select>
          <input type="date" className="input" aria-label="Dari tanggal" value={filters.from} onChange={(e) => { setPage(1); setFilters({ ...filters, from: e.target.value }) }} />
          <input type="date" className="input" aria-label="Sampai tanggal" value={filters.to} onChange={(e) => { setPage(1); setFilters({ ...filters, to: e.target.value }) }} />
        </div>

        {!data ? <LoadingBlock variant="table" /> : (
          <>
            <div className="table-wrap">
              <table className="w-full min-w-[700px]">
                <thead className="bg-slate-50/80 border-b border-slate-100">
                  <tr>
                    <th className="th">Waktu</th>
                    <th className="th">Pengguna</th>
                    <th className="th">Aksi</th>
                    <th className="th">Ringkasan</th>
                    <th className="th"><span className="sr-only">Aksi</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.data.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/60">
                      <td className="td text-ink-500 whitespace-nowrap">{formatDateTime(a.created_at)}</td>
                      <td className="td">
                        <p className="font-medium">{a.actor_name}</p>
                        <p className="text-[11px] text-ink-500">{a.actor_role}</p>
                      </td>
                      <td className="td">
                        <span className={`badge ${ACTION_TONE[a.action] || 'bg-slate-100 text-slate-600'}`}>{ACTION_LABEL[a.action] || a.action}</span>
                        <p className="text-[11px] text-ink-500 mt-0.5 capitalize">{a.entity}{a.entity_id ? ` #${a.entity_id}` : ''}</p>
                      </td>
                      <td className="td max-w-[340px]">{a.summary}</td>
                      <td className="td text-right">
                        <button className="p-1.5 rounded-lg text-ink-500 hover:bg-slate-100" onClick={() => setDetail(a)} title="Lihat detail">
                          <Eye size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {data.data.length === 0 && (
                    <tr><td colSpan={5} className="td text-center text-ink-500 py-10">Tidak ada catatan pada filter ini.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination page={page} total={data.total} limit={data.limit} onChange={setPage} />
          </>
        )}
      </div>

      <Modal open={!!detail} onClose={() => setDetail(null)} title="Detail audit" size="lg">
        {detail && (
          <div className="space-y-3 text-sm">
            <p className="font-medium">{detail.summary}</p>
            <div className="grid grid-cols-2 gap-3 text-xs text-ink-500">
              <p>Pengguna: <span className="text-ink-900">{detail.actor_name} ({detail.actor_role})</span></p>
              <p>Waktu: <span className="text-ink-900">{formatDateTime(detail.created_at)}</span></p>
              <p>Entitas: <span className="text-ink-900">{detail.entity}{detail.entity_id ? ` #${detail.entity_id}` : ''}</span></p>
              <p>Aksi: <span className="text-ink-900">{ACTION_LABEL[detail.action] || detail.action}</span></p>
            </div>
            {detail.before_json || detail.after_json ? (
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <p className="label">Sebelum</p>
                  <pre className="text-[11px] bg-slate-50 border border-slate-200 rounded-lg p-3 overflow-auto max-h-64">{pretty(detail.before_json)}</pre>
                </div>
                <div>
                  <p className="label">Sesudah</p>
                  <pre className="text-[11px] bg-slate-50 border border-slate-200 rounded-lg p-3 overflow-auto max-h-64">{pretty(detail.after_json)}</pre>
                </div>
              </div>
            ) : (
              <p className="text-xs text-ink-500">Tidak ada data sebelum/sesudah.</p>
            )}
          </div>
        )}
      </Modal>
    </div>
  )
}

function pretty(json) {
  if (!json) return '—'
  try { return JSON.stringify(JSON.parse(json), null, 2) } catch { return json }
}
