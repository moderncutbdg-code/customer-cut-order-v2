import React, { useEffect, useMemo, useState } from 'react'
import { CreditCard, FileUp, Layers, Wallet } from 'lucide-react'
import { api } from '../api'
import { Modal, Spinner, useToast } from './ui'
import { METHOD, rupiah, todayISO } from '../utils'

export default function PaymentModal({ open, onClose, order, customerId, onSaved }) {
  const toast = useToast()
  const [customers, setCustomers] = useState([])
  const [cust, setCust] = useState(customerId ? String(customerId) : '')
  const [openOrders, setOpenOrders] = useState([])
  const [custBalance, setCustBalance] = useState(0)
  const [batch, setBatch] = useState(false)
  const [selected, setSelected] = useState([])
  const [useSaldo, setUseSaldo] = useState(false)
  const [form, setForm] = useState({ amount: '', use_balance: '0', method: 'tunai', reference: '', status: 'diverifikasi', notes: '', paid_at: todayISO() })
  const [proof, setProof] = useState(null)
  const [busy, setBusy] = useState(false)
  const [loadingOrders, setLoadingOrders] = useState(false)

  const single = !!order

  useEffect(() => {
    if (!open) return
    setForm({ amount: '', use_balance: '0', method: 'tunai', reference: '', status: 'diverifikasi', notes: '', paid_at: todayISO() })
    setProof(null)
    setBatch(false)
    setSelected([])
    setUseSaldo(false)
    setCustBalance(0)
    if (order) {
      setCust(String(order.customer_id))
      setOpenOrders([order])
      setForm((f) => ({ ...f, amount: String(Math.max(order.total - order.paid, 0)) }))
      api(`/customers/${order.customer_id}`).then((c) => setCustBalance(c.balance || 0)).catch(() => {})
    } else {
      setCust(customerId ? String(customerId) : '')
      api('/customers?active=1').then(setCustomers).catch(() => {})
    }
  }, [open, order, customerId])

  useEffect(() => {
    if (!open || order || !cust) return
    let alive = true
    setLoadingOrders(true)
    Promise.all([api(`/orders?customer_id=${cust}&payment_status=belum,sebagian&limit=100`), api(`/customers/${cust}`)])
      .then(([res, detail]) => {
        if (!alive) return
        const unpaid = res.data
          .filter((o) => o.status !== 'dibatalkan' && o.balance > 0)
          .sort((a, b) => String(a.deadline || a.created_at).localeCompare(String(b.deadline || b.created_at)))
        setOpenOrders(unpaid)
        setSelected(unpaid.map((o) => o.id))
        setCustBalance(detail.balance || 0)
        const total = unpaid.reduce((s, o) => s + o.balance, 0)
        setForm((f) => ({ ...f, amount: total ? String(total) : '', use_balance: '0' }))
      })
      .catch((e) => toast.error(e.message))
      .finally(() => alive && setLoadingOrders(false))
    return () => { alive = false }
  }, [open, cust, order])

  const targetOrders = order ? [order] : openOrders.filter((o) => selected.includes(o.id))
  const totalDebt = targetOrders.reduce((s, o) => s + (o.balance ?? Math.max(o.total - o.paid, 0)), 0)
  const cash = Number(form.amount) || 0
  const saldoUsed = Math.min(Math.max(Number(form.use_balance) || 0, 0), Math.min(custBalance, totalDebt))
  const cashNeeded = Math.max(totalDebt - saldoUsed, 0)
  const overpay = single ? Math.max(cash - cashNeeded, 0) : 0
  const totalTender = single ? Math.min(cash + saldoUsed, totalDebt) + overpay : cash + saldoUsed
  const change = single ? Math.max(cash + saldoUsed - totalDebt, 0) : 0

  const allocations = useMemo(() => {
    if (single) return []
    let leftCredit = saldoUsed
    let leftCash = cash
    const out = []
    for (const o of targetOrders) {
      if (leftCredit <= 0 && leftCash <= 0) break
      const takeCredit = Math.min(o.balance, leftCredit)
      const takeCash = Math.min(o.balance - takeCredit, leftCash)
      const part = takeCredit + takeCash
      if (part <= 0) continue
      out.push({ order_no: o.order_no, amount: part, credit: takeCredit })
      leftCredit -= takeCredit
      leftCash -= takeCash
    }
    return out
  }, [single, targetOrders, saldoUsed, cash])

  const toggleSaldo = (checked) => {
    setUseSaldo(checked)
    if (checked) {
      const usable = Math.min(custBalance, totalDebt)
      setForm((f) => ({ ...f, use_balance: String(usable), amount: String(Math.max(totalDebt - usable, 0)) }))
    } else {
      setForm((f) => ({ ...f, use_balance: '0', amount: String(totalDebt) }))
    }
  }

  const payAllWithSaldo = () => {
    setUseSaldo(true)
    setForm((f) => ({ ...f, use_balance: String(Math.min(custBalance, totalDebt)), amount: '0' }))
  }

  const submit = async (e) => {
    e?.preventDefault()
    if (!cust) return toast.error('Pilih customer terlebih dahulu.')
    if (cash + saldoUsed <= 0) return toast.error('Jumlah pembayaran harus lebih dari 0.')
    if (saldoUsed > custBalance) return toast.error(`Saldo customer hanya ${rupiah(custBalance)}.`)
    if (saldoUsed > totalDebt) return toast.error('Pemakaian saldo melebihi total tagihan.')
    if (single && totalDebt <= 0) return toast.error('Order ini sudah lunas.')
    if (!single && !targetOrders.length) return toast.error('Pilih minimal satu order.')
    if (!single && cash + saldoUsed > totalDebt) return toast.error(`Jumlah melebihi total tunggakan (${rupiah(totalDebt)}).`)
    if (!single && cash + saldoUsed <= 0) return toast.error('Jumlah pembayaran harus lebih dari 0.')
    setBusy(true)
    try {
      const fd = new FormData()
      fd.append('amount', cash)
      fd.append('use_balance', saldoUsed)
      fd.append('method', saldoUsed > 0 && cash === 0 ? 'saldo' : form.method)
      fd.append('reference', form.reference)
      fd.append('notes', form.notes)
      fd.append('paid_at', form.paid_at)
      if (proof) fd.append('proof', proof)
      if (single) {
        fd.append('order_id', order.id)
        fd.append('status', saldoUsed > 0 || overpay > 0 ? 'diverifikasi' : form.status)
        const res = await api('/payments', { method: 'POST', formData: fd })
        toast.success(
          `Pembayaran ${res.code} tercatat.` +
          (res.overpay_credit > 0 ? ` Kelebihan ${rupiah(res.overpay_credit)} masuk saldo customer.` : '') +
          (saldoUsed > 0 ? ` Saldo terpakai ${rupiah(saldoUsed)}.` : '')
        )
      } else {
        fd.append('customer_id', cust)
        fd.append('order_ids', JSON.stringify(targetOrders.map((o) => o.id)))
        const res = await api('/payments/batch', { method: 'POST', formData: fd })
        toast.success(`Batch ${res.batch_ref} tercatat untuk ${res.allocations.length} order.`)
      }
      onSaved?.()
      onClose()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(false)
    }
  }

  const toggleOrder = (id) => {
    setSelected((s) => {
      const next = s.includes(id) ? s.filter((x) => x !== id) : [...s, id]
      const total = openOrders.filter((o) => next.includes(o.id)).reduce((sum, o) => sum + o.balance, 0)
      setForm((f) => ({ ...f, amount: String(total), use_balance: '0' }))
      setUseSaldo(false)
      return next
    })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={single ? 'Catat pembayaran' : batch ? 'Pembayaran gabungan' : 'Catat pembayaran'}
      size="lg"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>Batal</button>
          <button type="button" onClick={submit} className="btn-primary" disabled={busy}>
            {busy ? <Spinner size={16} /> : <CreditCard size={16} />} {busy ? 'Menyimpan…' : 'Simpan pembayaran'}
          </button>
        </>
      }
    >
      <form id="payment-form" onSubmit={submit} className="space-y-4">
        {single ? (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                <p className="font-semibold text-ink-900">{order.order_no}</p>
                <p className="text-xs text-ink-500">{order.customer_name} · {order.design || 'Tanpa desain'}</p>
              </div>
              <div className="text-right">
                <p className="text-xs text-ink-500">Sisa tagihan</p>
                <p className="font-bold text-rose-700">{rupiah(order.balance)}</p>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="label">Customer *</label>
                <select className="input" aria-label="Customer" value={cust} onChange={(e) => { setCust(e.target.value); setBatch(false) }} required>
                  <option value="">Pilih customer…</option>
                  {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="flex items-end">
                <button type="button" className={`btn-secondary w-full ${!cust ? 'opacity-50' : ''}`} disabled={!cust}
                  onClick={() => setBatch((v) => !v)}>
                  <Layers size={15} /> {batch ? 'Pilih order manual' : 'Bayar beberapa order'}
                </button>
              </div>
            </div>

            {cust && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
                    Order dengan sisa tagihan {loadingOrders ? '…' : `(${openOrders.length})`}
                  </p>
                  <p className="text-xs text-ink-500">Total tertunggak <span className="font-semibold text-ink-900">{rupiah(openOrders.reduce((s, o) => s + o.balance, 0))}</span></p>
                </div>
                <div className="max-h-48 overflow-y-auto scrollbar-thin rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {openOrders.map((o) => (
                    <div key={o.id} className="flex items-center gap-3 px-3 py-2.5">
                      {batch ? (
                        <input type="checkbox" checked={selected.includes(o.id)} onChange={() => toggleOrder(o.id)}
                          aria-label={`Pilih ${o.order_no}`}
                          className="rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
                      ) : (
                        <span className="w-4" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-ink-900">{o.order_no}</p>
                        <p className="text-[11px] text-ink-500 truncate">{o.design || 'Tanpa desain'} · jatuh tempo {o.deadline ? o.deadline.slice(0, 10) : '—'}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold">{rupiah(o.balance)}</p>
                        <p className="text-[11px] text-ink-500">dari {rupiah(o.total)}</p>
                      </div>
                    </div>
                  ))}
                  {!loadingOrders && openOrders.length === 0 && (
                    <p className="px-3 py-6 text-center text-sm text-emerald-700">Tidak ada tagihan tertunggak.</p>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {custBalance > 0 && (
          <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-brand-800 flex items-center gap-1.5">
                <Wallet size={15} /> Saldo customer {rupiah(custBalance)}
              </p>
              <label className="flex items-center gap-2 text-xs font-medium text-brand-800">
                <input type="checkbox" checked={useSaldo} onChange={(e) => toggleSaldo(e.target.checked)}
                  className="rounded border-brand-300 text-brand-600 focus:ring-brand-500" />
                Pakai saldo
              </label>
            </div>
            {useSaldo && (
              <div className="mt-2.5 flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[140px]">
                  <label className="label !text-brand-800/80">Saldo dipakai</label>
                  <input type="number" min="0" step="500" className="input" aria-label="Saldo yang dipakai"
                    max={Math.min(custBalance, totalDebt)} value={form.use_balance}
                    onChange={(e) => setForm((f) => ({ ...f, use_balance: e.target.value }))} />
                </div>
                <button type="button" className="btn-secondary btn-sm" onClick={() => setForm((f) => ({ ...f, use_balance: String(Math.min(custBalance, totalDebt)) }))}>
                  Maksimal
                </button>
                <button type="button" className="btn-primary btn-sm" disabled={totalDebt <= 0}
                  onClick={payAllWithSaldo}>
                  Lunasi dengan saldo
                </button>
              </div>
            )}
            {useSaldo && saldoUsed > 0 && (
              <p className="text-[11px] text-brand-800/80 mt-1.5">
                Sisa saldo setelah transaksi: {rupiah(custBalance - saldoUsed)}
                {custBalance < totalDebt && ' · Saldo belum cukup untuk melunasi, isi kekurangannya dengan uang tunai/transfer.'}
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">{useSaldo ? 'Uang tunai / transfer' : 'Jumlah dibayar *'}</label>
            <input type="number" min="0" step="500" className="input" aria-label="Jumlah dibayar" value={form.amount}
              onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
            <p className="text-[11px] text-ink-500 mt-1">Sisa tagihan setelah pembayaran: {rupiah(Math.max(totalDebt - (single ? cash + saldoUsed : cash + saldoUsed), 0))}</p>
          </div>
          <div>
            <label className="label">Metode</label>
            <select className="input" aria-label="Metode pembayaran" value={form.method} onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}>
              {Object.entries(METHOD).filter(([k]) => k !== 'saldo').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Tanggal bayar</label>
            <input type="date" className="input" aria-label="Tanggal bayar" value={form.paid_at} onChange={(e) => setForm((f) => ({ ...f, paid_at: e.target.value }))} />
          </div>
          <div>
            <label className="label">Referensi transaksi</label>
            <input className="input" aria-label="Referensi transaksi" placeholder="No. transfer / QRIS" value={form.reference}
              onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))} />
          </div>
          {single && (
            <div>
              <label className="label">Status verifikasi</label>
              <select className="input" aria-label="Status verifikasi" value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
                <option value="diverifikasi">Terverifikasi (lunas dihitung)</option>
                {saldoUsed === 0 && overpay === 0 && <option value="pending">Perlu ditinjau</option>}
              </select>
            </div>
          )}
          <div className={single ? '' : 'col-span-2'}>
            <label className="label">Bukti transfer (opsional)</label>
            <label className="input flex items-center gap-2 cursor-pointer text-ink-500">
              <FileUp size={15} />
              <span className="truncate">{proof ? proof.name : 'Pilih gambar / PDF (maks 5 MB)'}</span>
              <input type="file" className="hidden" accept="image/*,application/pdf"
                onChange={(e) => setProof(e.target.files?.[0] || null)} />
            </label>
          </div>
          <div className="col-span-2">
            <label className="label">Catatan</label>
            <input className="input" aria-label="Catatan pembayaran" placeholder="mis. DP 50%" value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
          </div>
        </div>

        {(single && overpay > 0) && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2.5 text-xs text-emerald-800">
            Kelebihan bayar <b>{rupiah(overpay)}</b> otomatis masuk saldo customer.
          </div>
        )}
        {single && cash + saldoUsed < totalDebt && cash + saldoUsed > 0 && (
          <p className="text-xs text-amber-700 bg-amber-50 rounded-lg px-3 py-2">
            Pembayaran dikurangi {rupiah(totalDebt - cash - saldoUsed)} dari sisa tagihan (DP).
          </p>
        )}

        {!single && batch && allocations.length > 0 && (
          <div className="rounded-xl bg-brand-50/60 border border-brand-100 p-3">
            <p className="text-xs font-semibold text-brand-800 mb-1.5">Alokasi otomatis (saldo dulu, lalu uang, order terlama lebih dulu)</p>
            <div className="space-y-1">
              {allocations.map((a) => (
                <div key={a.order_no} className="flex justify-between text-xs">
                  <span className="text-ink-700">{a.order_no}{a.credit > 0 ? ` · saldo ${rupiah(a.credit)}` : ''}</span>
                  <span className="font-semibold tabular-nums">{rupiah(a.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </form>
    </Modal>
  )
}
