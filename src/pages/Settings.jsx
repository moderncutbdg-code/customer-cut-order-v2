import React, { useEffect, useRef, useState } from 'react'
import { BellRing, Building2, Download, HardDriveDownload, KeyRound, ImagePlus, LogOut, MessageCircle, RotateCcw, Save, Send, Shield, Trash2, Upload } from 'lucide-react'
import { enablePush, disablePush, getPushState, sendTestPush } from '../push'
import { api, downloadFile, setToken } from '../api'
import { ConfirmDialog, Field, LoadingBlock, Modal, PageHeader, Spinner, useToast } from '../components/ui'
import { formatDateTime } from '../utils'
import { useAuth } from '../auth'
import { refreshBusiness } from '../business'

const DEFAULT_WA = {
  wa_template_reminder: 'Halo {nama}, order {order} masih memiliki sisa tagihan {sisa} dari total {total}. Mohon konfirmasi pembayaran. Terima kasih — {usaha}.',
  wa_template_ready: 'Halo {nama}, order {order} sudah selesai dan siap diambil. Total {total}, sisa {sisa}. Terima kasih — {usaha}.',
  wa_template_general: 'Halo {nama}, kami dari {usaha}. Ada yang bisa kami bantu terkait order Anda?',
}

export default function Settings() {
  const { user, can, refresh, logout } = useAuth()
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
  const [restoreTarget, setRestoreTarget] = useState(null)
  const [restoreWord, setRestoreWord] = useState('')
  const [uploadTarget, setUploadTarget] = useState(null)
  const [uploadWord, setUploadWord] = useState('')
  const [uploadBusy, setUploadBusy] = useState(false)
  const uploadInput = useRef(null)
  const [restoreBusy, setRestoreBusy] = useState(false)
  const [loginLogs, setLoginLogs] = useState(null)
  const [sessionsBusy, setSessionsBusy] = useState(false)
  const [telegramTesting, setTelegramTesting] = useState(false)
  const [pushState, setPushState] = useState({ supported: false, available: false, permission: 'default', subscribed: false })
  const [pushBusy, setPushBusy] = useState(false)
  const [pushTesting, setPushTesting] = useState(false)

  const refreshPushState = async () => setPushState(await getPushState())

  const togglePush = async () => {
    setPushBusy(true)
    try {
      const wasSubscribed = pushState.subscribed
      const next = wasSubscribed ? await disablePush() : await enablePush()
      setPushState(next)
      if (!wasSubscribed && next.subscribed) toast.success('Notifikasi push diaktifkan di perangkat ini.')
      if (wasSubscribed && !next.subscribed) toast.success('Notifikasi push dimatikan di perangkat ini.')
    } catch (err) { toast.error(err.message) } finally { setPushBusy(false) }
  }

  const testPush = async () => {
    setPushTesting(true)
    try {
      const res = await sendTestPush()
      toast.success(res.failed ? `Tes terkirim ke ${res.sent} perangkat, ${res.failed} gagal.` : `Notifikasi tes dikirim ke ${res.sent} perangkat.`)
    } catch (err) { toast.error(err.message) } finally { setPushTesting(false) }
  }

  const testTelegram = async () => {
    setTelegramTesting(true)
    try {
      await api('/settings/telegram/test', {
        method: 'POST',
        body: { token: form.telegram_bot_token, chat_id: form.telegram_chat_id },
      })
      toast.success('Pesan tes terkirim ke Telegram.')
    } catch (err) { toast.error(err.message) } finally { setTelegramTesting(false) }
  }

  const loadSettings = async () => {
    try {
      const s = await api('/settings')
      setSettings(s)
      setForm({
        business_name: s.business_name || '', business_address: s.business_address || '',
        business_phone: s.business_phone || '', business_email: s.business_email || '',
        receipt_footer: s.receipt_footer || '', monthly_target: s.monthly_target || '40', logo: s.logo || '',
        wa_template_reminder: s.wa_template_reminder ?? DEFAULT_WA.wa_template_reminder,
        wa_template_ready: s.wa_template_ready ?? DEFAULT_WA.wa_template_ready,
        wa_template_general: s.wa_template_general ?? DEFAULT_WA.wa_template_general,
        telegram_enabled: s.telegram_enabled === '1',
        telegram_bot_token: s.telegram_bot_token || '',
        telegram_chat_id: s.telegram_chat_id || '',
        push_enabled: s.push_enabled !== '0',
        push_devices: s.push_devices || 0,
      })
    } catch (e) { toast.error(e.message) }
  }
  const loadBackups = async () => {
    try { setBackups(await api('/backup')) } catch (e) { toast.error(e.message) }
  }
  const loadLoginLogs = async () => {
    try { setLoginLogs(await api('/security/login-logs?limit=50')) } catch (e) { toast.error(e.message) }
  }

  useEffect(() => { loadSettings() }, [])
  useEffect(() => { if (tab === 'backup') loadBackups() }, [tab])
  useEffect(() => { if (tab === 'security') loadLoginLogs() }, [tab])
  useEffect(() => { if (tab === 'push') refreshPushState() }, [tab])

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
      const res = await api('/auth/password', { method: 'POST', body: { current: pw.current, next: pw.next } })
      if (res.token) setToken(res.token)
      toast.success('Password berhasil diganti. Sesi di perangkat lain diakhiri.')
      setPw({ current: '', next: '', confirm: '' })
      refresh()
    } catch (err) { toast.error(err.message) } finally { setPwBusy(false) }
  }

  const logoutEverywhere = async () => {
    setSessionsBusy(true)
    try {
      await api('/auth/logout-all', { method: 'POST' })
      toast.success('Semua sesi diakhiri. Silakan login ulang.')
      await logout()
    } catch (err) { toast.error(err.message) } finally { setSessionsBusy(false) }
  }

  const restoreBackup = async () => {
    if (restoreWord.trim().toUpperCase() !== 'PULIHKAN') {
      return toast.error('Ketik PULIHKAN untuk mengonfirmasi.')
    }
    setRestoreBusy(true)
    try {
      const res = await api(`/backup/${restoreTarget.file}/restore`, { method: 'POST', body: { confirm: restoreWord } })
      setRestoreTarget(null)
      setRestoreWord('')
      toast.success(`Database dipulihkan dari ${res.restored}. Backup darurat: ${res.safety}.`)
      await logout()
    } catch (err) { toast.error(err.message) } finally { setRestoreBusy(false) }
  }

  const restoreUpload = async () => {
    if (!uploadTarget || uploadWord.trim().toUpperCase() !== 'PULIHKAN') {
      return toast.error('Ketik PULIHKAN untuk mengonfirmasi.')
    }
    setUploadBusy(true)
    try {
      const fd = new FormData()
      fd.append('file', uploadTarget)
      fd.append('confirm', uploadWord)
      const res = await api('/backup/restore-upload', { method: 'POST', formData: fd })
      setUploadTarget(null)
      setUploadWord('')
      toast.success(`Database dipulihkan dari ${res.restored}. Pengguna dan pengaturan tetap. Backup darurat: ${res.safety}.`)
      loadBackups()
      refresh()
      refreshBusiness()
    } catch (err) { toast.error(err.message) } finally { setUploadBusy(false) }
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
        {[['profile', 'Profil usaha', Building2], ['account', 'Akun & password', KeyRound], ['wa', 'Template WhatsApp', MessageCircle], ['telegram', 'Notifikasi Telegram', Send], ['push', 'Notifikasi Push', BellRing], ['backup', 'Backup data', HardDriveDownload], ['security', 'Keamanan', Shield]].map(([k, label, Icon]) => (
          <button key={k} onClick={() => setTab(k)} aria-label={label} title={label}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold ${tab === k ? 'tab-active' : 'text-ink-700 hover:bg-slate-50'}`}>
            <Icon size={14} /> <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      {tab === 'profile' && (!form ? <LoadingBlock variant="form" /> : (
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

      {tab === 'wa' && (!form ? <LoadingBlock variant="form" /> : (
        <form onSubmit={saveProfile} className="card p-5 space-y-4 max-w-3xl">
          <div>
            <h2 className="font-bold text-ink-900 flex items-center gap-2"><MessageCircle size={17} /> Template pesan WhatsApp</h2>
            <p className="text-sm text-ink-500 mt-1">
              Pesan disiapkan di tombol WhatsApp pada customer dan order. Penanda yang tersedia:
              {' '}<code className="font-mono text-xs">{'{nama}'}</code>, <code className="font-mono text-xs">{'{order}'}</code>,
              {' '}<code className="font-mono text-xs">{'{total}'}</code>, <code className="font-mono text-xs">{'{sisa}'}</code>,
              {' '}<code className="font-mono text-xs">{'{usaha}'}</code>.
            </p>
          </div>
          <Field label="Pengingat tagihan">
            <textarea rows={3} className="input" value={form.wa_template_reminder} disabled={!writable}
              onChange={(e) => setForm({ ...form, wa_template_reminder: e.target.value })} />
          </Field>
          <Field label="Order selesai / siap diambil">
            <textarea rows={3} className="input" value={form.wa_template_ready} disabled={!writable}
              onChange={(e) => setForm({ ...form, wa_template_ready: e.target.value })} />
          </Field>
          <Field label="Pesan umum">
            <textarea rows={3} className="input" value={form.wa_template_general} disabled={!writable}
              onChange={(e) => setForm({ ...form, wa_template_general: e.target.value })} />
          </Field>
          {writable && (
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setForm({ ...form, ...DEFAULT_WA })}>
                <RotateCcw size={16} /> Kembalikan contoh
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? <Spinner size={16} /> : <Save size={16} />} Simpan template
              </button>
            </div>
          )}
        </form>
      ))}

      {tab === 'telegram' && (!form ? <LoadingBlock variant="form" /> : (
        <form onSubmit={saveProfile} className="card p-5 space-y-4 max-w-3xl">
          <div>
            <h2 className="font-bold text-ink-900 flex items-center gap-2"><Send size={17} /> Notifikasi Telegram</h2>
            <p className="text-sm text-ink-500 mt-1">
              Admin dapat menerima notifikasi order dan pembayaran langsung ke chat atau grup Telegram.
              Buat bot lewat <a className="text-brand-700 underline" href="https://t.me/BotFather" target="_blank" rel="noreferrer">@BotFather</a>,
              salin token bot, lalu kirim pesan ke bot dan gunakan Chat ID chat/grup tujuan.
            </p>
          </div>
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 cursor-pointer">
            <input type="checkbox" className="mt-0.5 accent-brand-600" checked={Boolean(form.telegram_enabled)} disabled={!writable}
              onChange={(e) => setForm({ ...form, telegram_enabled: e.target.checked })} />
            <span>
              <span className="block text-sm font-semibold text-ink-900">Aktifkan notifikasi Telegram</span>
              <span className="block text-xs text-ink-500">Jika aktif, setiap notifikasi baru di aplikasi juga dikirim ke Telegram.</span>
            </span>
          </label>
          <Field label="Token bot Telegram">
            <input className="input font-mono text-sm" value={form.telegram_bot_token} disabled={!writable}
              placeholder="123456789:AAF..." autoComplete="off" spellCheck={false}
              onChange={(e) => setForm({ ...form, telegram_bot_token: e.target.value })} />
          </Field>
          <Field label="Chat ID tujuan">
            <input className="input font-mono text-sm" value={form.telegram_chat_id} disabled={!writable}
              placeholder="-1001234567890 atau @namachannel" autoComplete="off" spellCheck={false}
              onChange={(e) => setForm({ ...form, telegram_chat_id: e.target.value })} />
          </Field>
          <p className="text-xs text-ink-500">
            Status: {form.telegram_enabled && form.telegram_bot_token && form.telegram_chat_id
              ? 'aktif dan siap mengirim'
              : form.telegram_bot_token || form.telegram_chat_id ? 'tersimpan, belum aktif lengkap' : 'belum diatur'}.
            Gunakan tombol tes untuk memastikan token dan Chat ID benar.
          </p>
          {writable && (
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn-secondary" disabled={telegramTesting || !form.telegram_bot_token || !form.telegram_chat_id}
                onClick={testTelegram}>
                {telegramTesting ? <Spinner size={16} /> : <Send size={16} />} Kirim tes
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? <Spinner size={16} /> : <Save size={16} />} Simpan pengaturan
              </button>
            </div>
          )}
        </form>
      ))}

      {tab === 'push' && (!form ? <LoadingBlock variant="form" /> : (
        <div className="space-y-4 max-w-3xl">
          <div className="card p-5 space-y-4">
            <div>
              <h2 className="font-bold text-ink-900 flex items-center gap-2"><BellRing size={17} /> Notifikasi push di perangkat ini</h2>
              <p className="text-sm text-ink-500 mt-1">
                Terima pemberitahuan order, pembayaran, dan jatuh tempo langsung di layar perangkat meski aplikasi sedang tertutup.
                Notifikasi push bekerja pada aplikasi yang dipasang lewat HTTPS.
              </p>
            </div>
            {!pushState.supported ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
                Browser ini tidak mendukung notifikasi push. Gunakan Chrome, Edge, Firefox, atau Safari terbaru.
              </p>
            ) : !pushState.available ? (
              <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-ink-700">
                Notifikasi push hanya aktif pada versi produksi yang diakses lewat HTTPS. Jalankan <code className="font-mono text-xs">npm run build</code> lalu buka aplikasi dari server.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <div className="flex items-center gap-2.5">
                    <span className={`inline-block w-2.5 h-2.5 rounded-full ${pushState.subscribed ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                    <div>
                      <p className="text-sm font-semibold text-ink-900">
                        {pushState.subscribed ? 'Aktif di perangkat ini' : pushState.permission === 'denied' ? 'Izin notifikasi diblokir browser' : 'Belum aktif di perangkat ini'}
                      </p>
                      <p className="text-xs text-ink-500">
                        {pushState.subscribed
                          ? 'Perangkat ini terdaftar untuk menerima notifikasi push.'
                          : pushState.permission === 'denied'
                            ? 'Buka pengaturan situs di browser, izinkan notifikasi, lalu muat ulang halaman.'
                            : 'Klik Aktifkan lalu setujui permintaan izin notifikasi dari browser.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {pushState.subscribed && (
                      <button type="button" className="btn-secondary" disabled={pushTesting} onClick={testPush}>
                        {pushTesting ? <Spinner size={16} /> : <Send size={16} />} Kirim tes
                      </button>
                    )}
                    <button type="button" className={pushState.subscribed ? 'btn-secondary' : 'btn-primary'} disabled={pushBusy} onClick={togglePush}>
                      {pushBusy ? <Spinner size={16} /> : <BellRing size={16} />} {pushState.subscribed ? 'Matikan' : 'Aktifkan'}
                    </button>
                  </div>
                </div>
                {pushState.subscribed && form.push_devices > 0 && (
                  <p className="text-xs text-ink-500">Akun Anda terdaftar di {form.push_devices} perangkat.</p>
                )}
              </>
            )}
          </div>

          {writable && (
            <form onSubmit={saveProfile} className="card p-5 space-y-4">
              <div>
                <h2 className="font-bold text-ink-900">Pengaturan admin</h2>
                <p className="text-sm text-ink-500 mt-1">
                  Mengatur pengiriman push untuk semua perangkat yang sudah berlangganan.
                </p>
              </div>
              <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 cursor-pointer">
                <input type="checkbox" className="mt-0.5 accent-brand-600" checked={Boolean(form.push_enabled)} disabled={!writable}
                  onChange={(e) => setForm({ ...form, push_enabled: e.target.checked })} />
                <span>
                  <span className="block text-sm font-semibold text-ink-900">Aktifkan notifikasi push</span>
                  <span className="block text-xs text-ink-500">Jika aktif, setiap notifikasi baru di aplikasi juga dikirim ke semua perangkat yang berlangganan.</span>
                </span>
              </label>
              <p className="text-xs text-ink-500">
                Status: {form.push_enabled ? 'aktif' : 'nonaktif'} · {form.push_devices} perangkat berlangganan.
                Kunci pengiriman (VAPID) dibuat otomatis oleh server dan tidak ditampilkan demi keamanan.
              </p>
              <div className="flex justify-end">
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? <Spinner size={16} /> : <Save size={16} />} Simpan pengaturan
                </button>
              </div>
            </form>
          )}
        </div>
      ))}

      {tab === 'security' && (
        <div className="space-y-4">
          <div className="card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-ink-900 flex items-center gap-2"><Shield size={17} /> Sesi dan perangkat</h2>
              <p className="text-sm text-ink-500 mt-1">Sesi login berlaku 12 jam. Akhiri semua sesi jika ada perangkat yang hilang atau dipakai bersama.</p>
            </div>
            <button className="btn-secondary text-rose-600" onClick={logoutEverywhere} disabled={sessionsBusy}>
              {sessionsBusy ? <Spinner size={16} /> : <LogOut size={16} />} Keluar dari semua perangkat
            </button>
          </div>

          <div className="card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100">
              <h2 className="font-bold text-ink-900">Riwayat login</h2>
              <p className="text-xs text-ink-500">Catatan hanya-baca. {user?.role === 'admin' ? 'Menampilkan aktivitas semua pengguna.' : 'Menampilkan aktivitas Anda sendiri.'}</p>
            </div>
            {!loginLogs ? <LoadingBlock variant="table" /> : loginLogs.length === 0 ? (
              <p className="p-6 text-sm text-ink-500">Belum ada riwayat login.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {loginLogs.map((l) => (
                  <div key={l.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
                    <span className={`badge shrink-0 ${l.action === 'login_failed' ? 'bg-rose-100 text-rose-700' : l.action === 'login' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                      {l.action === 'login_failed' ? 'Gagal' : l.action === 'login' ? 'Masuk' : 'Keluar'}
                    </span>
                    <span className="text-sm flex-1 min-w-0 break-words">{l.summary}</span>
                    <span className="text-xs text-ink-500 shrink-0">{formatDateTime(l.created_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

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
              <div className="flex flex-wrap gap-2">
                {user?.role === 'admin' && can('backup.restore') && (
                  <>
                    <input ref={uploadInput} type="file" accept=".db,.sqlite,.sqlite3" className="hidden"
                      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setUploadTarget(f); setUploadWord('') } }} />
                    <button className="btn-secondary" onClick={() => uploadInput.current?.click()}>
                      <Upload size={16} /> Pulihkan dari file
                    </button>
                  </>
                )}
                {can('backup.write') && (
                  <button className="btn-primary" onClick={makeBackup} disabled={backupBusy}>
                    {backupBusy ? <Spinner size={16} /> : <HardDriveDownload size={16} />} Buat backup sekarang
                  </button>
                )}
              </div>
            </div>
            <p className="text-xs text-ink-500 mt-3 bg-slate-50 rounded-lg px-3 py-2">
              Pemulihan bisa langsung dari daftar di bawah (admin, perlu konfirmasi). Kondisi database saat itu otomatis
              disimpan sebagai backup darurat sebelum ditimpa, dan semua pengguna diminta login ulang. Simpan salinan backup di luar server ini juga.
            </p>
          </div>

          <div className="card overflow-hidden">
            {!backups ? <LoadingBlock variant="table" rows={4} /> : backups.length === 0 ? (
              <p className="p-6 text-sm text-ink-500">Belum ada backup.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {backups.map((b) => (
                  <div key={b.file} className="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{b.file}</p>
                      <p className="text-[11px] text-ink-500">{formatDateTime(b.created_at)} · {Math.round(b.size / 1024)} KB</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button className="btn-secondary btn-sm" onClick={() => downloadFile(`/backup/${b.file}/download`, b.file)}>
                        <Download size={14} /> Unduh
                      </button>
                      {can('backup.restore') && (
                        <button className="btn-secondary btn-sm" title="Pulihkan database dari backup ini"
                          onClick={() => { setRestoreTarget(b); setRestoreWord('') }}>
                          <RotateCcw size={14} /> Pulihkan
                        </button>
                      )}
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

      <Modal open={!!restoreTarget} onClose={() => { setRestoreTarget(null); setRestoreWord('') }} title="Pulihkan database?" size="sm">
        <div className="space-y-3 text-sm">
          <p className="text-ink-700">
            Seluruh data saat ini akan diganti dengan isi <span className="font-medium break-all">{restoreTarget?.file}</span>.
            Data saat ini diamankan dulu sebagai backup darurat, dan semua pengguna harus login ulang.
          </p>
          <Field label="Ketik PULIHKAN untuk melanjutkan">
            <input className="input" value={restoreWord} autoFocus
              onChange={(e) => setRestoreWord(e.target.value)} aria-label="Konfirmasi pemulihan" />
          </Field>
          <div className="flex justify-end gap-2 pt-1">
            <button className="btn-secondary" onClick={() => { setRestoreTarget(null); setRestoreWord('') }}>Batal</button>
            <button className="btn-danger" onClick={restoreBackup} disabled={restoreBusy || restoreWord.trim().toUpperCase() !== 'PULIHKAN'}>
              {restoreBusy ? <Spinner size={16} /> : <RotateCcw size={16} />} Pulihkan sekarang
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={!!uploadTarget} onClose={() => { if (!uploadBusy) { setUploadTarget(null); setUploadWord('') } }} title="Pulihkan dari file database?" size="sm">
        <div className="space-y-3 text-sm">
          <p className="text-ink-700">
            File <span className="font-medium break-all">{uploadTarget?.name}</span> akan menggantikan data customer, order,
            pembayaran, dan lainnya. Pengguna, password, dan pengaturan usaha tetap seperti sekarang.
            Data saat ini diamankan dulu sebagai backup darurat.
          </p>
          <Field label="Ketik PULIHKAN untuk melanjutkan">
            <input className="input" value={uploadWord} autoFocus
              onChange={(e) => setUploadWord(e.target.value)} aria-label="Konfirmasi pemulihan file" />
          </Field>
          <div className="flex justify-end gap-2 pt-1">
            <button className="btn-secondary" disabled={uploadBusy} onClick={() => { setUploadTarget(null); setUploadWord('') }}>Batal</button>
            <button className="btn-danger" onClick={restoreUpload} disabled={uploadBusy || uploadWord.trim().toUpperCase() !== 'PULIHKAN'}>
              {uploadBusy ? <Spinner size={16} /> : <RotateCcw size={16} />} Pulihkan sekarang
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} onConfirm={deleteBackup}
        title="Hapus file backup?" message={confirm ? `${confirm.file} akan dihapus permanen.` : ''} />
    </div>
  )
}
