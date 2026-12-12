import React, { useEffect, useState } from 'react'
import { AlertTriangle, Download, ExternalLink, FileText, RefreshCw } from 'lucide-react'
import { getToken } from '../api'
import { Modal, Spinner } from './ui'
import { formatDateTime, rupiah } from '../utils'

function extensionFor(mime, name) {
  const fromName = String(name || '').split('.').pop()?.toLowerCase()
  if (fromName && /^(png|jpe?g|webp|gif|pdf)$/.test(fromName)) return fromName === 'jpeg' ? 'jpg' : fromName
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/gif') return 'gif'
  if (mime === 'application/pdf') return 'pdf'
  return 'jpg'
}

export default function ProofModal({ payment, onClose }) {
  const [state, setState] = useState({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!payment) return undefined
    let cancelled = false
    let url = null
    setState({ status: 'loading' })
    ;(async () => {
      try {
        const token = getToken()
        const res = await fetch(`/api/payments/${payment.id}/proof`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
        if (!res.ok) {
          let message = 'Bukti pembayaran tidak dapat dimuat.'
          try {
            const body = await res.json()
            if (body?.error) message = body.error
          } catch { /* balasan bukan JSON */ }
          throw new Error(message)
        }
        const blob = await res.blob()
        if (cancelled) return
        url = URL.createObjectURL(blob)
        const mime = blob.type || ''
        const isImage = mime.startsWith('image/')
        const isPdf = mime === 'application/pdf'
        setState({
          status: 'ready',
          url,
          isImage,
          isPdf,
          mime,
          fileName: `bukti-${payment.code || payment.id}.${extensionFor(mime, payment.proof_name)}`,
        })
      } catch (e) {
        if (!cancelled) setState({ status: 'error', message: e.message })
      }
    })()
    return () => {
      cancelled = true
      if (url) setTimeout(() => URL.revokeObjectURL(url), 0)
    }
  }, [payment, attempt])

  const code = payment?.code || 'pembayaran'
  const subtitle = payment
    ? [payment.customer_name, payment.order_no, rupiah(payment.amount), payment.paid_at ? formatDateTime(payment.paid_at) : null]
        .filter(Boolean)
        .join(' · ')
    : ''

  const footer = state.status === 'ready' ? (
    <>
      <a href={state.url} download={state.fileName} className="btn-secondary">
        <Download size={15} /> Unduh
      </a>
      <a href={state.url} target="_blank" rel="noreferrer" className="btn-primary">
        <ExternalLink size={15} /> Buka di tab baru
      </a>
    </>
  ) : null

  return (
    <Modal open={!!payment} onClose={onClose} size="lg" level={1} title={`Bukti pembayaran ${code}`} footer={footer}>
      {payment && (
        <div className="space-y-3">
          {subtitle && <p className="text-xs text-ink-500 break-words">{subtitle}</p>}

          {state.status === 'loading' && (
            <div role="status" aria-live="polite" className="flex flex-col items-center justify-center gap-3 py-20 text-sm text-ink-500">
              <Spinner className="text-brand-600" />
              Memuat bukti pembayaran…
            </div>
          )}

          {state.status === 'error' && (
            <div role="alert" className="flex flex-col items-center justify-center gap-3 py-16 px-4 text-center">
              <span className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
                <AlertTriangle size={20} />
              </span>
              <div>
                <p className="font-semibold text-ink-900">Bukti tidak dapat ditampilkan</p>
                <p className="text-sm text-ink-500 mt-1 max-w-sm">{state.message}</p>
              </div>
              <button type="button" className="btn-secondary btn-sm" onClick={() => setAttempt((n) => n + 1)}>
                <RefreshCw size={14} /> Coba lagi
              </button>
            </div>
          )}

          {state.status === 'ready' && state.isImage && (
            <img
              src={state.url}
              alt={`Bukti pembayaran ${code}${payment.customer_name ? ` dari ${payment.customer_name}` : ''}`}
              className="mx-auto block max-h-[62vh] w-auto max-w-full rounded-xl border border-slate-200 bg-slate-50 object-contain"
              onError={() => setState({ status: 'error', message: 'Berkas bukti rusak atau formatnya tidak dikenali.' })}
            />
          )}

          {state.status === 'ready' && state.isPdf && (
            <iframe src={state.url} title={`Bukti pembayaran ${code}`} className="w-full h-[62vh] rounded-xl border border-slate-200 bg-white" />
          )}

          {state.status === 'ready' && !state.isImage && !state.isPdf && (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-ink-500">
              <FileText size={22} />
              <p className="text-sm">Bukti tersimpan sebagai berkas ({state.mime || 'tidak diketahui'}). Gunakan tombol Unduh di bawah.</p>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}
