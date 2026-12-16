import React, { useEffect, useState } from 'react'
import { Info, Save } from 'lucide-react'
import { api } from '../api'
import { Field, LoadingBlock, PageHeader, Spinner, useToast } from '../components/ui'
import { useAuth } from '../auth'
import { useBusiness, refreshBusiness } from '../business'

const FALLBACK = 'LaserCut Manager adalah aplikasi manajemen customer, order laser cutting kain, pembayaran, dan laporan pendapatan. Data tersimpan lokal di server Anda.'

export default function About() {
  const { can } = useAuth()
  const { name: businessName } = useBusiness()
  const editable = can('settings.write')
  const toast = useToast()
  const [content, setContent] = useState(null)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api('/settings').then((s) => {
      setContent(s.about_content || '')
      setDraft(s.about_content || '')
    }).catch((e) => toast.error(e.message))
  }, [])

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await api('/settings', { method: 'PUT', body: { about_content: draft } })
      setContent(draft)
      await refreshBusiness()
      toast.success('Halaman Tentang diperbarui.')
    } catch (err) { toast.error(err.message) } finally { setSaving(false) }
  }

  return (
    <div>
      <PageHeader title="Tentang" icon={Info} description={businessName} />
      {content === null ? <LoadingBlock variant="page" rows={3} /> : (
        <div className="max-w-3xl space-y-4">
          <div className="card p-5">
            <p className="whitespace-pre-wrap text-sm text-ink-700 leading-relaxed">
              {content || FALLBACK}
            </p>
            <p className="mt-4 text-xs text-ink-500">
              LaserCut Manager · Data tersimpan lokal di server Anda.
            </p>
          </div>

          {editable && (
            <form onSubmit={save} className="card p-5 space-y-3">
              <h2 className="font-bold text-ink-900">Edit isi halaman Tentang</h2>
              <Field label="Isi halaman (teks bebas, baris baru dipertahankan)">
                <textarea className="input" rows={6} value={draft}
                  onChange={(e) => setDraft(e.target.value)} />
              </Field>
              <div className="flex justify-end gap-2">
                <button type="button" className="btn" disabled={saving || draft === content}
                  onClick={() => setDraft(content)}>Batal</button>
                <button type="submit" className="btn-primary" disabled={saving || draft === content}>
                  {saving ? <Spinner size={16} /> : <Save size={16} />} Simpan
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  )
}
