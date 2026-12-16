import React, { useEffect, useState } from 'react'
import { LogOut, Pencil, Plus, ShieldCheck, UserCog } from 'lucide-react'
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
  const [perms, setPerms] = useState([])
  const [modal, setModal] = useState({ open: false, item: null })
  const [form, setForm] = useState({ username: '', name: '', password: '', role: 'kasir', active: 1, followRole: true, permissions: [] })
  const [busy, setBusy] = useState(false)

  const load = async () => {
    try { setRows(await api('/users')) } catch (e) { toast.error(e.message) }
  }
  useEffect(() => { load() }, [])
  useEffect(() => {
    if (!can('user.read')) return
    api('/permissions').then(setPerms).catch((e) => toast.error(e.message))
  }, [])

  const open = (item) => {
    setForm(item
      ? {
        username: item.username, name: item.name, password: '', role: item.role, active: item.active,
        followRole: !item.permissions, permissions: item.permissions || [],
      }
      : { username: '', name: '', password: '', role: 'kasir', active: 1, followRole: true, permissions: [] })
    setModal({ open: true, item })
  }

  const togglePerm = (key) => {
    setForm((f) => ({
      ...f,
      permissions: f.permissions.includes(key) ? f.permissions.filter((p) => p !== key) : [...f.permissions, key],
    }))
  }

  const revokeSessions = async (u) => {
    try {
      await api(`/users/${u.id}/logout-all`, { method: 'POST' })
      toast.success(`Semua sesi ${u.name} diakhiri.`)
    } catch (e) { toast.error(e.message) }
  }

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const permissions = form.followRole ? null : form.permissions
      if (modal.item) {
        const body = { name: form.name, role: form.role, active: form.active, permissions }
        if (form.password) body.password = form.password
        await api(`/users/${modal.item.id}`, { method: 'PUT', body })
        toast.success('Pengguna diperbarui.')
      } else {
        await api('/users', { method: 'POST', body: { ...form, permissions } })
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
        {!rows ? <LoadingBlock variant="table" /> : (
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
                        <>
                          <button className="p-1.5 rounded-lg text-ink-500 hover:bg-slate-100" onClick={() => open(u)} title="Ubah">
                            <Pencil size={15} />
                          </button>
                          {u.id !== user.id && (
                            <button className="p-1.5 rounded-lg text-ink-500 hover:bg-slate-100" onClick={() => revokeSessions(u)}
                              title="Akhiri semua sesi" aria-label={`Akhiri semua sesi ${u.name}`}>
                              <LogOut size={15} />
                            </button>
                          )}
                        </>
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
          <div className="rounded-xl border border-slate-200 p-3 space-y-2">
            <label className="flex items-start gap-2 text-sm font-medium text-ink-900">
              <input type="checkbox" className="mt-0.5" checked={form.followRole}
                onChange={(e) => setForm({ ...form, followRole: e.target.checked })} />
              <span>Ikuti izin bawaan role {form.role}
                <span className="block text-xs font-normal text-ink-500">Hilangkan centang untuk mengatur izin satu per satu.</span>
              </span>
            </label>
            {!form.followRole && (
              <div className="grid sm:grid-cols-2 gap-1.5 pt-1">
                {perms.map((p) => (
                  <label key={p.key} className="flex items-start gap-2 text-xs text-ink-700 rounded-lg px-1.5 py-1 hover:bg-slate-50">
                    <input type="checkbox" className="mt-0.5" checked={form.permissions.includes(p.key)}
                      onChange={() => togglePerm(p.key)} aria-label={p.label} />
                    <span>{p.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
          <p className="text-xs text-ink-500">Perubahan izin berlaku pada permintaan berikutnya. Akun yang dinonaktifkan tidak bisa login dan sesinya langsung ditolak.</p>
        </form>
      </Modal>
    </div>
  )
}
