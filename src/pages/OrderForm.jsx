import React, { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Plus, Save, Trash2 } from 'lucide-react'
import { api } from '../api'
import { Field, LoadingBlock, PageHeader, Spinner, useToast } from '../components/ui'
import { PRIORITY, UNIT_LABEL, num, rupiah } from '../utils'

const blankItem = () => ({ service_id: '', design: '', description: '', qty: 1, unit: 'meter', unit_price: 0 })

export default function OrderForm() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const presetCustomer = searchParams.get('customer')
  const isEdit = Boolean(id)
  const navigate = useNavigate()
  const toast = useToast()

  const [customers, setCustomers] = useState([])
  const [services, setServices] = useState([])
  const [operators, setOperators] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({
    customer_id: presetCustomer || '', design: '', material: '', deadline: '', priority: 'normal',
    production_date: '', operator_id: '', notes: '', production_notes: '', discount: 0, status: 'baru',
  })
  const [items, setItems] = useState([blankItem()])

  useEffect(() => {
    const init = async () => {
      try {
        const [cs, svc] = await Promise.all([api('/customers?active=1'), api('/services')])
        setCustomers(cs)
        setServices(svc.filter((s) => s.active))
        try {
          const users = await api('/users')
          setOperators(users.filter((u) => u.active && ['operator', 'kasir', 'staff', 'supervisor', 'admin'].includes(u.role)))
        } catch {
          setOperators([])
        }
        if (isEdit) {
          const o = await api(`/orders/${id}`)
          setForm({
            customer_id: String(o.customer_id), design: o.design || '', material: o.material || '',
            deadline: o.deadline ? o.deadline.slice(0, 10) : '', priority: o.priority || 'normal',
            production_date: o.production_date ? o.production_date.slice(0, 10) : '',
            operator_id: o.operator_id ? String(o.operator_id) : '', notes: o.notes || '',
            production_notes: o.production_notes || '', discount: o.discount || 0, status: o.status,
          })
          setItems(
            o.items.length
              ? o.items.map((it) => ({
                  service_id: it.service_id ? String(it.service_id) : '', design: it.design || '',
                  description: it.description || '', qty: it.qty, unit: it.unit, unit_price: it.unit_price,
                }))
              : [blankItem()]
          )
        }
      } catch (e) {
        toast.error(e.message)
      } finally {
        setLoading(false)
      }
    }
    init()
  }, [id])

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const setItem = (idx, key, value) => {
    setItems((list) => list.map((it, i) => {
      if (i !== idx) return it
      const next = { ...it, [key]: value }
      if (key === 'service_id') {
        const svc = services.find((s) => String(s.id) === String(value))
        if (svc) {
          next.unit = svc.unit
          next.unit_price = svc.price
          if (!next.design && form.design) next.design = form.design
          if (!next.description) next.description = svc.name
        }
      }
      return next
    }))
  }

  const itemsTotal = useMemo(
    () => items.reduce((s, it) => s + Math.round((Number(it.qty) || 0) * (Number(it.unit_price) || 0)), 0),
    [items]
  )
  const discount = Number(form.discount) || 0
  const grandTotal = Math.max(itemsTotal - discount, 0)

  const submit = async (e) => {
    e.preventDefault()
    if (!form.customer_id) return toast.error('Pilih customer terlebih dahulu.')
    const valid = items.filter((it) => Number(it.qty) > 0 && Number(it.unit_price) >= 0)
    if (!valid.length) return toast.error('Isi minimal satu item dengan jumlah valid.')
    if (discount > itemsTotal) return toast.error('Diskon melebihi total item.')
    setSaving(true)
    try {
      const body = {
        ...form,
        customer_id: Number(form.customer_id),
        operator_id: form.operator_id || null,
        discount,
        items: items.map((it) => ({
          ...it, service_id: it.service_id || null, qty: Number(it.qty), unit_price: Math.round(Number(it.unit_price)),
        })),
      }
      const saved = isEdit ? await api(`/orders/${id}`, { method: 'PUT', body }) : await api('/orders', { method: 'POST', body })
      toast.success(isEdit ? 'Order diperbarui.' : 'Order berhasil dibuat.')
      navigate(`/orders/${saved.id}`)
    } catch (err) {
      toast.error(err.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <LoadingBlock variant="form" />

  return (
    <form onSubmit={submit}>
      <PageHeader
        title={isEdit ? 'Ubah order' : 'Order baru'}
        subtitle={isEdit ? 'Perubahan dicatat pada riwayat order.' : 'Isi customer, item potong, dan detail produksi.'}
        actions={
          <>
            <Link to={isEdit ? `/orders/${id}` : '/orders'} className="btn-secondary"><ArrowLeft size={16} /> Batal</Link>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? <Spinner size={16} /> : <Save size={16} />} {saving ? 'Menyimpan…' : 'Simpan order'}
            </button>
          </>
        }
      />

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <div className="card p-5">
            <h2 className="font-bold text-ink-900 mb-4">Informasi order</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Customer *" className="sm:col-span-2">
                <select className="input" aria-label="Customer" value={form.customer_id} onChange={(e) => set('customer_id', e.target.value)} required>
                  <option value="">Pilih customer…</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} — {c.phone || c.code}</option>
                  ))}
                </select>
              </Field>
              <Field label="Desain">
                <input className="input" aria-label="Desain" placeholder="mis. Bunga Matahari" value={form.design} onChange={(e) => set('design', e.target.value)} />
              </Field>
              <Field label="Bahan">
                <input className="input" aria-label="Bahan" placeholder="mis. Katun Toyobo" value={form.material} onChange={(e) => set('material', e.target.value)} />
              </Field>
              <Field label="Deadline">
                <input type="date" className="input" aria-label="Deadline" value={form.deadline} onChange={(e) => set('deadline', e.target.value)} />
              </Field>
              <Field label="Prioritas">
                <select className="input" aria-label="Prioritas" value={form.priority} onChange={(e) => set('priority', e.target.value)}>
                  {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </Field>
              <Field label="Tanggal produksi">
                <input type="date" className="input" aria-label="Tanggal produksi" value={form.production_date} onChange={(e) => set('production_date', e.target.value)} />
              </Field>
              <Field label="Operator">
                <select className="input" aria-label="Operator" value={form.operator_id} onChange={(e) => set('operator_id', e.target.value)}>
                  <option value="">Belum ditugaskan</option>
                  {operators.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </Field>
              {isEdit && (
                <Field label="Status produksi">
                  <select className="input" aria-label="Status produksi" value={form.status} onChange={(e) => set('status', e.target.value)}>
                    <option value="baru">Baru</option>
                    <option value="proses">Produksi</option>
                    <option value="selesai">Selesai</option>
                    {form.status === 'dibatalkan' && <option value="dibatalkan">Dibatalkan</option>}
                  </select>
                </Field>
              )}
              <Field label="Catatan customer" className="sm:col-span-2">
                <textarea className="input min-h-[70px]" aria-label="Catatan customer" rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)}
                  placeholder="Permintaan khusus, packing, pengiriman…" />
              </Field>
            </div>
          </div>

          <div className="card p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="font-bold text-ink-900">Item potong</h2>
                <p className="text-xs text-ink-500">Pilih layanan, jangan lupa periksa satuan dan harga.</p>
              </div>
              <button type="button" className="btn-secondary btn-sm" onClick={() => setItems((l) => [...l, blankItem()])}>
                <Plus size={14} /> Item
              </button>
            </div>

            <div className="space-y-3">
              {items.map((it, idx) => {
                const subtotal = Math.round((Number(it.qty) || 0) * (Number(it.unit_price) || 0))
                return (
                  <div key={idx} className="rounded-xl border border-slate-200 p-3 bg-slate-50/40">
                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-12 sm:col-span-5">
                        <label className="label">Layanan</label>
                        <select className="input" aria-label="Layanan item" value={it.service_id} onChange={(e) => setItem(idx, 'service_id', e.target.value)}>
                          <option value="">Custom / manual</option>
                          {services.map((s) => <option key={s.id} value={s.id}>{s.name} — {rupiah(s.price)}/{UNIT_LABEL[s.unit]}</option>)}
                        </select>
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <label className="label">Jumlah</label>
                        <input type="number" min="0" step="0.01" className="input" aria-label="Jumlah item" value={it.qty}
                          onChange={(e) => setItem(idx, 'qty', e.target.value)} />
                      </div>
                      <div className="col-span-4 sm:col-span-1">
                        <label className="label">Satuan</label>
                        <select className="input" aria-label="Satuan item" value={it.unit} onChange={(e) => setItem(idx, 'unit', e.target.value)}>
                          {Object.entries(UNIT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <label className="label">Harga</label>
                        <input type="number" min="0" step="1" className="input" aria-label="Harga satuan item" value={it.unit_price}
                          onChange={(e) => setItem(idx, 'unit_price', e.target.value)} />
                      </div>
                      <div className="col-span-12 sm:col-span-2 flex items-end justify-between gap-1">
                        <div className="flex-1">
                          <label className="label">Subtotal</label>
                          <p className="text-sm font-semibold py-2 tabular-nums">{rupiah(subtotal)}</p>
                        </div>
                        <button type="button" className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg mb-1"
                          onClick={() => setItems((l) => (l.length > 1 ? l.filter((_, i) => i !== idx) : l))}
                          aria-label="Hapus item">
                          <Trash2 size={15} />
                        </button>
                      </div>
                      <div className="col-span-12 sm:col-span-6">
                        <label className="label">Keterangan item</label>
                        <input className="input" aria-label="Keterangan item" value={it.description} placeholder="Detail potong, warna, ukuran…"
                          onChange={(e) => setItem(idx, 'description', e.target.value)} />
                      </div>
                      <div className="col-span-12 sm:col-span-6">
                        <label className="label">Desain item</label>
                        <input className="input" aria-label="Desain item" value={it.design} placeholder="Sama dengan desain order jika kosong"
                          onChange={(e) => setItem(idx, 'design', e.target.value)} />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="card p-5">
            <h2 className="font-bold text-ink-900 mb-4">Catatan produksi</h2>
            <textarea className="input min-h-[90px]" aria-label="Catatan produksi" value={form.production_notes} onChange={(e) => set('production_notes', e.target.value)}
              placeholder="Instruksi untuk operator, pengecekan, dsb." />
          </div>
        </div>

        <div className="space-y-4">
          <div className="card p-5 lg:sticky lg:top-20">
            <h2 className="font-bold text-ink-900 mb-4">Ringkasan</h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-ink-500">Jumlah item</span><span>{items.length} baris</span></div>
              <div className="flex justify-between"><span className="text-ink-500">Subtotal</span><span className="tabular-nums">{rupiah(itemsTotal)}</span></div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-ink-500">Diskon</span>
                <input type="number" min="0" step="1" className="input !w-32 text-right" aria-label="Diskon order" value={form.discount}
                  onChange={(e) => set('discount', e.target.value)} />
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-base font-bold">
                <span>Total</span><span className="tabular-nums">{rupiah(grandTotal)}</span>
              </div>
              <div className="flex justify-between text-xs text-ink-500">
                <span>Total qty</span><span>{num(items.reduce((s, i) => s + (Number(i.qty) || 0), 0), 2)}</span>
              </div>
            </div>
            <button type="submit" className="btn-primary w-full mt-5" disabled={saving}>
              {saving ? <Spinner size={16} /> : <Save size={16} />} {saving ? 'Menyimpan…' : 'Simpan order'}
            </button>
            <p className="text-[11px] text-ink-500 mt-2 text-center">Total dihitung otomatis dari item dikurangi diskon.</p>
          </div>
        </div>
      </div>
    </form>
  )
}
