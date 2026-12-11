import { useEffect, useState } from 'react'
import { api, getToken } from './api'

const DEFAULT = { name: 'LaserCut Manager', logo: '', templates: {} }

let cache = null
let pending = null
const subs = new Set()

function setCache(value) {
  cache = value
  subs.forEach((fn) => fn(value))
}

export function refreshBusiness() {
  if (pending) return pending
  const token = getToken()
  const EMPTY_TEMPLATES = { wa_template_reminder: '', wa_template_ready: '', wa_template_general: '' }
  // Belum login: endpoint publik cukup untuk nama + logo.
  pending = (token ? api('/settings') : api('/business/settings').then((s) => ({ ...s, ...EMPTY_TEMPLATES })))
    .then((s) => {
      setCache({
        name: (s.business_name || '').trim() || 'LaserCut Manager',
        logo: s.logo || '',
        templates: {
          reminder: s.wa_template_reminder || '',
          ready: s.wa_template_ready || '',
          general: s.wa_template_general || '',
        },
      })
      return cache
    })
    .catch(() => {
      if (!cache) setCache(DEFAULT)
      return cache
    })
    .finally(() => {
      pending = null
    })
  return pending
}

export function resetBusiness() {
  cache = null
  subs.forEach((fn) => fn(DEFAULT))
}

export function useBusiness() {
  const [biz, setBiz] = useState(cache || DEFAULT)
  useEffect(() => {
    subs.add(setBiz)
    if (!cache) refreshBusiness()
    return () => subs.delete(setBiz)
  }, [])
  return biz
}
