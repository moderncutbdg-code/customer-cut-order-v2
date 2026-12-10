import React from 'react'
import { rupiah } from '../utils'

export function GroupedBars({ data, keys, height = 180, valueFormat = rupiah }) {
  const max = Math.max(1, ...data.flatMap((d) => keys.map((k) => Number(d[k.key]) || 0)))
  return (
    <div>
      <div className="flex items-end gap-3 sm:gap-4" style={{ height }}>
        {data.map((d) => (
          <div key={d.month || d.label} className="flex-1 flex flex-col justify-end h-full group">
            <div className="flex items-end justify-center gap-1 h-full">
              {keys.map((k) => {
                const v = Number(d[k.key]) || 0
                const h = Math.max((v / max) * 100, v > 0 ? 2 : 0)
                return (
                  <div
                    key={k.key}
                    className="relative w-full max-w-[16px] rounded-t-md transition-all"
                    style={{ height: `${h}%`, backgroundColor: k.color }}
                    title={`${d.label} · ${k.label}: ${valueFormat(v)}`}
                  >
                    <span className="hidden group-hover:block absolute -top-1 left-1/2 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-ink-900 text-white text-[10px] px-1.5 py-0.5 z-10">
                      {valueFormat(v, true)}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-3 sm:gap-4 mt-2">
        {data.map((d) => (
          <p key={d.month || d.label} className="flex-1 text-center text-[10px] sm:text-[11px] text-ink-500">{d.label}</p>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-4 mt-3">
        {keys.map((k) => (
          <span key={k.key} className="flex items-center gap-1.5 text-[11px] text-ink-500">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: k.color }} /> {k.label}
          </span>
        ))}
      </div>
    </div>
  )
}

export function ProgressBar({ value, max, tone = 'bg-brand-600' }) {
  const pct = Math.min(Math.max((Number(value) / Math.max(Number(max), 1)) * 100, 0), 100)
  return (
    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

export function Donut({ segments, size = 120, thickness = 14 }) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1
  const radius = (size - thickness) / 2
  const circumference = 2 * Math.PI * radius
  let offset = 0
  return (
    <div className="relative inline-flex" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        {segments.map((s) => {
          const len = (s.value / total) * circumference
          const el = (
            <circle
              key={s.label} cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={s.color} strokeWidth={thickness}
              strokeDasharray={`${len} ${circumference - len}`} strokeDashoffset={-offset}
            />
          )
          offset += len
          return el
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xs text-ink-500">Total</span>
        <span className="text-sm font-bold text-ink-900">{segments.reduce((s, x) => s + x.value, 0).toLocaleString('id-ID')}</span>
      </div>
    </div>
  )
}
