import React, { useEffect, useState } from 'react'
import { Pencil, Plus, ShieldCheck, UserCog } from 'lucide-react'
import { api } from '../api'
import { Badge, Field, LoadingBlock, Modal, PageHeader, Spinner, useToast } from '../components/ui'
import { formatDateTime } from '../utils'
import { useAuth } from '../auth'

const ROLES = [
  { value: 'admin', label: 'Administrator', desc: 'Akses penuh termasuk pengguna, audit, dan backup.' },
  { value: 'supervisor', label: 'Supervisor', desc: 'Semua operasional, audit, backup, hapus data.' },
  { value: 'kasir', label: 'Kasir', desc: 'Customer, order, pembayaran, pengeluaran, laporan.' },
  { value: 'operator', label: 'Operator', desc: 'Melihat order dan memperbarui status produksi.' },
  { value: 'viewer', label: 'Viewer', desc: 'Hanya melihat data, tidak dapat mengubah.' },
  { value: 'staff', label: 'Staff (lama)', desc: 'Role lama, izin setara kasir.' },
]

export default function Users() {
  const { user, can } = useAuth()
  const toast = useToast()
  const [rows, setRows] = useState(null)
  const [modal, setModal] = useState({ open: false, item: null })
  const [form, setForm] = useState({ username: '', name: '', password: '', role: 'kasir', active: 1 })
  const [busy, setBusy] = useState(false)

  const load = async () => {
    try { setRows(await api('/users')) } catch (e) { toast.error(e.message) }
  }
  useEffect(() => { load() }, [])

  const open = (item) => {
    setForm(item
      ? { username: item.username, name: item.name, password: '', role: item.role, active: item.active }
      : { username: '', name: '', password: '', role: 'kasir', active: 1 })
    setModal({ open: true, item })
  }

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      if (modal.item) {
        const body = { name: form.name, role: form.role, active: form.active }
        if (form.password) body.password = form.password
        await api(`/users/${modal.item.id}`, { method: 'PUT', body })
        toast.success('Pengguna diperbarui.')
      } else {
        await api('/users', { method: 'POST', body: form })
        toast.success('Pengguna ditambahkan.')
      }
      setModal({ open: false, item: null })
      load()
    } catch (err) { toast.error(err.message) } finally { setBusy(false) }
  }

  return (
    <div>
      <PageHeader title="Pengguna" subtitle="Kelola akun dan hak akses berdasarkan role."
        actions={can('user.write') && <button className="btn-primary" onClick={() => open(null)}><Plus size={16} /> Pengguna baru</button>} />

      <div className="card overflow-hidden">
        {!rows ? <LoadingBlock /> : (
          <div className="table-wrap">
            <table className="w-full min-w-[620px]">
              <thead className="bg-slate-50/80 border-b border-slate-100">
                <tr>
                  <th className="th">Nama</th>
                  <th className="th">Username</th>
                  <th className="th">Role</th>
                  <th className="th hidden sm:table-cell">Login terakhir</th>
                  <th className="th">Status</th>
                  <th className="th"><span className="sr-only">Aksi</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/60">
                    <td className="td">
                      <p className="font-medium text-ink-900">{u.name}{u.id === user.id && <span className="text-[11px] text-brand-700 ml-1">(Anda)</span>}</p>
                    </td>
                    <td className="td text-ink-500">{u.username}</td>
                    <td className="td"><Badge tone={u.role === 'admin' ? 'brand' : 'slate'}>{u.role_label}</Badge></td>
                    <td className="td hidden sm:table-cell text-ink-500">{u.last_login_at ? formatDateTime(u.last_login_at) : '—'}</td>
                    <td className="td">{u.active ? <Badge tone="green">Aktif</Badge> : <Badge tone="slate">Nonaktif</Badge>}</td>
                    <td className="td text-right">
                      {can('user.write') && (
                        <button className="p-1.5 rounded-lg text-ink-500 hover:bg-slate-100" onClick={() => open(u)} title="Ubah">
                          <Pencil size={15} />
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

      <div className="card p-5 mt-4">
        <h2 className="font-bold text-ink-900 flex items-center gap-2 mb-3"><ShieldCheck size={18} /> Matriks role</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {ROLES.map((r) => (
            <div key={r.value} className="rounded-xl border border-slate-200 p-3">
              <p className="text-sm font-semibold text-ink-900">{r.label}</p>
              <p className="text-xs text-ink-500 mt-0.5">{r.desc}</p>
            </div>
          ))}
        </div>
      </div>

      <Modal open={modal.open} onClose={() => setModal({ open: false, item: null })} title={modal.item ? 'Ubah pengguna' : 'Pengguna baru'}
        footer={
          <>
            <button className="btn-secondary" onClick={() => setModal({ open: false, item: null })}>Batal</button>
            <button className="btn-primary" type="button" onClick={submit} disabled={busy}>{busy ? <Spinner size={16} /> : null} Simpan</button>
          </>
        }>
        <form id="user-form" onSubmit={submit} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Nama lengkap *">
              <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus />
            </Field>
            <Field label="Username *">
              <input className="input" value={form.username} disabled={!!modal.item}
                onChange={(e) => setForm({ ...form, username: e.target.value })} required />
            </Field>
          </div>
          <Field label={modal.item ? 'Password baru (kosongkan jika tidak diubah)' : 'Password *'}>
            <input type="password" className="input" value={form.password} minLength={modal.item ? undefined : 6}
              onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={modal.item ? '••••••' : 'minimal 6 karakter'}
              required={!modal.item} />
          </Field>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Role">
              <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </Field>
            <Field label="Status">
              <select className="input" value={form.active} onChange={(e) => setForm({ ...form, active: Number(e.target.value) })}>
                <option value={1}>Aktif</option>
                <option value={0}>Nonaktif</option>
              </select>
            </Field>
          </div>
          <p className="text-xs text-ink-500">Hak akses mengikuti role. Akun yang dinonaktifkan tidak bisa login dan sesinya langsung ditolak.</p>
        </form>
      </Modal>
    </div>
  )
}
