import { useEffect, useState } from 'react'
import { api } from './api'

const DEFAULT = { name: 'LaserCut Manager', logo: '' }

let cache = null
let pending = null
const subs = new Set()

function setCache(value) {
  cache = value
  subs.forEach((fn) => fn(value))
}

export function refreshBusiness() {
  if (pending) return pending
  pending = api('/settings')
    .then((s) => {
      setCache({ name: (s.business_name || '').trim() || 'LaserCut Manager', logo: s.logo || '' })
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
