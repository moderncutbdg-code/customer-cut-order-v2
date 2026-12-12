import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, CheckCircle2, AlertTriangle, Info, Inbox } from 'lucide-react'

export function Badge({ tone = 'slate', children, className = '' }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700',
    brand: 'bg-brand-50 text-brand-700',
    green: 'bg-emerald-100 text-emerald-800',
    amber: 'bg-amber-100 text-amber-800',
    rose: 'bg-rose-100 text-rose-700',
    sky: 'bg-sky-100 text-sky-800',
  }
  return <span className={`badge ${tones[tone] || tones.slate} ${className}`}>{children}</span>
}

export function BadgeFor({ map, value }) {
  const item = map[value] || { label: value || '-', cls: 'bg-slate-100 text-slate-600' }
  return <span className={`badge ${item.cls}`}>{item.label}</span>
}

export function Field({ label, children, hint, className = '' }) {
  const autoId = React.useId()
  const textLabel = typeof label === 'string' ? label.replace(/\s*\*$/, '') : undefined
  const child = React.isValidElement(children)
    ? React.cloneElement(children, {
        id: children.props.id || autoId,
        'aria-label': children.props['aria-label'] || textLabel,
      })
    : children
  return (
    <div className={className}>
      {label && <label className="label" htmlFor={autoId}>{label}</label>}
      {child}
      {hint && <p className="mt-1 text-xs text-ink-500">{hint}</p>}
    </div>
  )
}

// Modal bisa bertumpuk (mis. bukti pembayaran di atas form edit): yang teratas
// menangkap Escape, dan latar halaman baru dipulihkan saat modal terakhir ditutup.
const modalStack = []

export function Modal({ open, onClose, title, children, footer, size = 'md', level = 0 }) {
  useEffect(() => {
    if (!open) return
    const token = {}
    modalStack.push(token)
    const topMost = () => modalStack[modalStack.length - 1] === token
    const onKey = (e) => { if (e.key === 'Escape' && topMost()) onClose?.() }
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    const root = document.getElementById('root')
    const page = document.querySelector('main[data-page]')
    if (root) {
      root.setAttribute('inert', '')
      root.setAttribute('aria-hidden', 'true')
    }
    if (page) page.style.visibility = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      const i = modalStack.indexOf(token)
      if (i >= 0) modalStack.splice(i, 1)
      if (modalStack.length > 0) return
      document.body.style.overflow = ''
      if (root) {
        root.removeAttribute('inert')
        root.removeAttribute('aria-hidden')
      }
      if (page) page.style.visibility = ''
    }
  }, [open, onClose])
  if (!open) return null
  const sizes = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }
  return createPortal(
    <div className={`fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4 ${level ? 'z-[60]' : 'z-50'}`} role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={onClose} />
      <div className={`relative w-full ${sizes[size]} bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[92vh] flex flex-col`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <h3 className="text-base font-bold text-ink-900">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg text-ink-500 hover:bg-slate-100" aria-label="Tutup">
            <X size={18} />
          </button>
        </div>
        <div className="px-5 py-4 overflow-y-auto scrollbar-thin">{children}</div>
        {footer && <div className="px-5 py-3.5 border-t border-slate-200 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({ open, onClose, onConfirm, title, message, confirmLabel = 'Hapus', danger = true, busy }) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Batal</button>
          <button className={danger ? 'btn-danger' : 'btn-primary'} onClick={onConfirm} disabled={busy}>
            {busy ? 'Memproses…' : confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm text-ink-700">{message}</p>
    </Modal>
  )
}

export function EmptyState({ title = 'Belum ada data', description, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-ink-500 mb-3">
        <Inbox size={22} />
      </div>
      <p className="font-semibold text-ink-900">{title}</p>
      {description && <p className="text-sm text-ink-500 mt-1 max-w-sm">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Spinner({ size = 20, className = '' }) {
  return (
    <span
      className={`inline-block rounded-full border-2 border-current border-t-transparent animate-spin ${className}`}
      style={{ width: size, height: size }}
    />
  )
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-ink-900">{title}</h1>
        {subtitle && <p className="text-sm text-ink-500 mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function KpiCard({ label, value, hint, icon: Icon, tone = 'brand', trend, action }) {
  const tones = {
    brand: 'bg-brand-50 text-brand-700',
    green: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    rose: 'bg-rose-50 text-rose-700',
    sky: 'bg-sky-50 text-sky-700',
    slate: 'bg-slate-100 text-slate-600',
  }
  return (
    <div className="card p-4 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-brand-600/10">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">{label}</p>
        {Icon && (
          <span className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${tones[tone]}`}>
            <Icon size={16} />
          </span>
        )}
      </div>
      <p className="mt-2 text-xl sm:text-2xl font-extrabold tracking-tight text-ink-900 tabular-nums">{value}</p>
      {(hint || trend) && <p className="text-xs text-ink-500 mt-1">{trend || hint}</p>}
      {action && (
        <button type="button" onClick={action.onClick} className="mt-2 text-xs font-semibold text-brand-700 hover:underline">
          {action.label}
        </button>
      )}
    </div>
  )
}

export function Pagination({ page, total, limit, onChange }) {
  const pages = Math.max(Math.ceil(total / limit), 1)
  if (pages <= 1) return null
  return (
    <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-slate-200 text-sm">
      <span className="text-ink-500">
        Halaman {page} dari {pages} · {total} data
      </span>
      <div className="flex gap-1.5">
        <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>Sebelumnya</button>
        <button className="btn-secondary btn-sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Berikutnya</button>
      </div>
    </div>
  )
}

const ToastContext = createContext(null)

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const push = useCallback((type, message) => {
    const id = Math.random().toString(36).slice(2)
    setToasts((t) => [...t, { id, type, message }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000)
  }, [])
  const toast = {
    success: (m) => push('success', m),
    error: (m) => push('error', m),
    info: (m) => push('info', m),
  }
  const icons = { success: CheckCircle2, error: AlertTriangle, info: Info }
  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="fixed bottom-20 sm:bottom-6 right-4 left-4 sm:left-auto z-[60] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => {
          const Icon = icons[t.type]
          return (
            <div key={t.id} className="pointer-events-auto flex items-start gap-2.5 rounded-xl bg-ink-900 text-white px-4 py-3 shadow-xl text-sm max-w-sm ml-auto">
              <Icon size={18} className={t.type === 'error' ? 'text-rose-400 shrink-0' : 'text-emerald-400 shrink-0'} />
              <span>{t.message}</span>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  return useContext(ToastContext)
}

export function LoadingBlock({ label = 'Memuat data…' }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-ink-500 text-sm">
      <Spinner className="text-brand-600" /> {label}
    </div>
  )
}
