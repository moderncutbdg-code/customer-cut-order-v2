import React, { useEffect, useRef, useState } from 'react'
import { Building2, Download, HardDriveDownload, KeyRound, ImagePlus, Save, Shield, Trash2, Upload } from 'lucide-react'
import { api, downloadFile } from '../api'
import { ConfirmDialog, Field, LoadingBlock, Modal, PageHeader, Spinner, useToast } from '../components/ui'
import { formatDateTime } from '../utils'
import { useAuth } from '../auth'
import { refreshBusiness } from '../business'

export default function Settings() {
  const { user, can, refresh } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState('profile')
  const [settings, setSettings] = useState(null)
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const logoInput = useRef(null)

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' })
  const [pwBusy, setPwBusy] = useState(false)

  const [backups, setBackups] = useState(null)
  const [backupBusy, setBackupBusy] = useState(false)
  const [confirm, setConfirm] = useState(null)

  const loadSettings = async () => {
    try {
      const s = await api('/settings')
      setSettings(s)
      setForm({
        business_name: s.business_name || '', business_address: s.business_address || '',
        business_phone: s.business_phone || '', business_email: s.business_email || '',
        receipt_footer: s.receipt_footer || '', monthly_target: s.monthly_target || '40', logo: s.logo || '',
      })
    } catch (e) { toast.error(e.message) }
  }
  const loadBackups = async () => {
    try { setBackups(await api('/backup')) } catch (e) { toast.error(e.message) }
  }

  useEffect(() => { loadSettings() }, [])
  useEffect(() => { if (tab === 'backup') loadBackups() }, [tab])

  const saveProfile = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await api('/settings', { method: 'PUT', body: form })
      toast.success('Pengaturan usaha disimpan.')
      await loadSettings()
      await refreshBusiness()
    } catch (err) { toast.error(err.message) } finally { setSaving(false) }
  }

  const pickLogo = (file) => {
    if (!file) return
    if (!file.type.startsWith('image/')) return toast.error('Logo harus berupa gambar.')
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const max = 260
        const scale = Math.min(max / img.width, max / img.height, 1)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
        setForm((f) => ({ ...f, logo: canvas.toDataURL('image/jpeg', 0.88) }))
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  }

  const changePassword = async (e) => {
    e.preventDefault()
    if (pw.next !== pw.confirm) return toast.error('Konfirmasi password tidak sama.')
    if (pw.next.length < 6) return toast.error('Password baru minimal 6 karakter.')
    setPwBusy(true)
    try {
      await api('/auth/password', { method: 'POST', body: { current: pw.current, next: pw.next } })
      toast.success('Password berhasil diganti.')
      setPw({ current: '', next: '', confirm: '' })
      refresh()
    } catch (err) { toast.error(err.message) } finally { setPwBusy(false) }
  }

  const makeBackup = async () => {
    setBackupBusy(true)
    try {
      const res = await api('/backup', { method: 'POST' })
      toast.success(`Backup dibuat: ${res.file}`)
      loadBackups()
    } catch (e) { toast.error(e.message) } finally { setBackupBusy(false) }
  }

  const deleteBackup = async () => {
    try {
      await api(`/backup/${confirm.file}`, { method: 'DELETE' })
      toast.success('Backup dihapus.')
      setConfirm(null)
      loadBackups()
    } catch (e) { toast.error(e.message) }
  }

  const writable = can('settings.write')

  return (
    <div>
      <PageHeader title="Pengaturan" subtitle="Profil usaha, keamanan akun, dan pencadangan data." />

      <div className="flex gap-1 mb-4 bg-white p-1 rounded-xl border border-slate-200 w-fit">
        {[['profile', 'Profil usaha', Building2], ['account', 'Akun & password', KeyRound], ['backup', 'Backup data', HardDriveDownload]].map(([k, label, Icon]) => (
          <button key={k} onClick={() => setTab(k)} aria-label={label} title={label}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold ${tab === k ? 'tab-active' : 'text-ink-700 hover:bg-slate-50'}`}>
            <Icon size={14} /> <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      {tab === 'profile' && (!form ? <LoadingBlock /> : (
        <form onSubmit={saveProfile} className="grid lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 card p-5 space-y-4">
            <h2 className="font-bold text-ink-900">Profil usaha</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Nama usaha" className="sm:col-span-2">
                <input className="input" value={form.business_name} disabled={!writable} onChange={(e) => setForm({ ...form, business_name: e.target.value })} />
              </Field>
              <Field label="Alamat" className="sm:col-span-2">
                <textarea className="input" rows={2} value={form.business_address} disabled={!writable} onChange={(e) => setForm({ ...form, business_address: e.target.value })} />
              </Field>
              <Field label="Telepon">
                <input className="input" value={form.business_phone} disabled={!writable} onChange={(e) => setForm({ ...form, business_phone: e.target.value })} />
              </Field>
              <Field label="Email">
                <input type="email" className="input" value={form.business_email} disabled={!writable} onChange={(e) => setForm({ ...form, business_email: e.target.value })} />
              </Field>
              <Field label="Catatan kaki kuitansi" className="sm:col-span-2">
                <textarea className="input" rows={2} value={form.receipt_footer} disabled={!writable} onChange={(e) => setForm({ ...form, receipt_footer: e.target.value })} />
              </Field>
              <Field label="Target produksi per bulan (order)">
                <input type="number" min="1" className="input" value={form.monthly_target} disabled={!writable}
                  onChange={(e) => setForm({ ...form, monthly_target: e.target.value })} />
              </Field>
            </div>
            {writable && (
              <div className="flex justify-end">
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? <Spinner size={16} /> : <Save size={16} />} Simpan pengaturan
                </button>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="card p-5">
              <h2 className="font-bold text-ink-900 mb-3 flex items-center gap-2"><ImagePlus size={17} /> Logo usaha</h2>
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center h-36 overflow-hidden">
                {form.logo ? <img src={form.logo} alt="Logo" className="max-h-32 object-contain" /> : <p className="text-xs text-ink-500">Belum ada logo</p>}
              </div>
              {writable && (
                <div className="flex gap-2 mt-3">
                  <input ref={logoInput} type="file" accept="image/*" className="hidden" onChange={(e) => pickLogo(e.target.files?.[0])} />
                  <button type="button" className="btn-secondary btn-sm flex-1" onClick={() => logoInput.current?.click()}>
                    <Upload size={14} /> Pilih gambar
                  </button>
                  {form.logo && (
                    <button type="button" className="btn-ghost btn-sm text-rose-600" aria-label="Hapus logo" title="Hapus logo" onClick={() => setForm({ ...form, logo: '' })}>
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              )}
              <p className="text-[11px] text-ink-500 mt-2">Logo muncul di kuitansi dan nota cetak. Gambar otomatis diperkecil.</p>
            </div>
            <div className="card p-5 text-sm">
              <h2 className="font-bold text-ink-900 mb-2 flex items-center gap-2"><Shield size={17} /> Sesi Anda</h2>
              <p className="text-ink-700">{user?.name}<span className="text-ink-500"> · {user?.role_label}</span></p>
              <p className="text-xs text-ink-500 mt-1">Sesi login berlaku 12 jam. Ganti password jika perangkat dipakai bersama.</p>
            </div>
          </div>
        </form>
      ))}

      {tab === 'account' && (
        <div className="grid lg:grid-cols-2 gap-4">
          <form onSubmit={changePassword} className="card p-5 space-y-3">
            <h2 className="font-bold text-ink-900">Ganti password</h2>
            <Field label="Password saat ini">
              <input type="password" className="input" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required autoComplete="current-password" />
            </Field>
            <Field label="Password baru">
              <input type="password" className="input" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required minLength={6} autoComplete="new-password" />
            </Field>
            <Field label="Ulangi password baru">
              <input type="password" className="input" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required minLength={6} autoComplete="new-password" />
            </Field>
            <button className="btn-primary" disabled={pwBusy}>{pwBusy ? <Spinner size={16} /> : <KeyRound size={16} />} Simpan password</button>
          </form>
          <div className="card p-5 space-y-3 text-sm">
            <h2 className="font-bold text-ink-900">Informasi akun</h2>
            <div className="flex justify-between"><span className="text-ink-500">Nama</span><span className="font-medium">{user?.name}</span></div>
            <div className="flex justify-between"><span className="text-ink-500">Username</span><span className="font-medium">{user?.username}</span></div>
            <div className="flex justify-between"><span className="text-ink-500">Role</span><span className="font-medium">{user?.role_label}</span></div>
            <div className="pt-3 border-t border-slate-100">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-500 mb-1.5">Izin Anda</p>
              <div className="flex flex-wrap gap-1">
                {(user?.permissions || []).map((p) => <span key={p} className="badge bg-slate-100 text-slate-600">{p}</span>)}
                {user?.role === 'admin' && <span className="badge bg-brand-50 text-brand-700">semua izin (*)</span>}
                {(!user?.permissions?.length && user?.role !== 'admin') && <span className="text-xs text-ink-500">Hanya baca.</span>}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'backup' && (
        <div className="space-y-4">
          <div className="card p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-ink-900">Backup database</h2>
                <p className="text-sm text-ink-500">Backup otomatis dibuat sekali sehari saat aplikasi dijalankan.</p>
              </div>
              {can('backup.write') && (
                <button className="btn-primary" onClick={makeBackup} disabled={backupBusy}>
                  {backupBusy ? <Spinner size={16} /> : <HardDriveDownload size={16} />} Buat backup sekarang
                </button>
              )}
            </div>
            <p className="text-xs text-ink-500 mt-3 bg-slate-50 rounded-lg px-3 py-2">
              Pulihkan: hentikan aplikasi, salin file backup ke <code className="font-mono">server/data/app.db</code> (ganti nama menjadi app.db), lalu jalankan ulang.
              Simpan salinan backup di luar server ini juga.
            </p>
          </div>

          <div className="card overflow-hidden">
            {!backups ? <LoadingBlock /> : backups.length === 0 ? (
              <p className="p-6 text-sm text-ink-500">Belum ada backup.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {backups.map((b) => (
                  <div key={b.file} className="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{b.file}</p>
                      <p className="text-[11px] text-ink-500">{formatDateTime(b.created_at)} · {Math.round(b.size / 1024)} KB</p>
                    </div>
                    <div className="flex gap-2">
                      <button className="btn-secondary btn-sm" onClick={() => downloadFile(`/backup/${b.file}/download`, b.file)}>
                        <Download size={14} /> Unduh
                      </button>
                      {can('backup.write') && (
                        <button className="btn-ghost btn-sm text-rose-600" aria-label="Hapus backup" title="Hapus backup" onClick={() => setConfirm(b)}><Trash2 size={14} /></button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} onConfirm={deleteBackup}
        title="Hapus file backup?" message={confirm ? `${confirm.file} akan dihapus permanen.` : ''} />
    </div>
  )
}
