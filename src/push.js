import { api, getToken } from './api'

export function pushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

export function pushAvailable() {
  return pushSupported() && Boolean(import.meta.env.PROD)
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i)
  return out
}

async function getRegistration() {
  if (!pushSupported()) return null
  const existing = await navigator.serviceWorker.getRegistration()
  if (existing) return navigator.serviceWorker.ready
  const reg = await navigator.serviceWorker.register('/sw.js')
  await navigator.serviceWorker.ready
  return reg
}

export async function getPushState() {
  const state = {
    supported: pushSupported(),
    available: pushAvailable(),
    permission: pushSupported() ? Notification.permission : 'unsupported',
    subscribed: false,
  }
  if (!state.available) return state
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = reg ? await reg.pushManager.getSubscription() : null
    state.subscribed = Boolean(sub && state.permission === 'granted')
  } catch {
    /* ignore */
  }
  return state
}

export async function enablePush() {
  if (!pushAvailable()) {
    throw new Error(
      pushSupported()
        ? 'Notifikasi push aktif setelah aplikasi dipasang lewat HTTPS (versi produksi).'
        : 'Browser ini tidak mendukung notifikasi push.'
    )
  }
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Izin notifikasi ditolak. Aktifkan izin notifikasi untuk situs ini di pengaturan browser.'
        : 'Izin notifikasi tidak diberikan.'
    )
  }
  const reg = await getRegistration()
  const { publicKey } = await api('/push/key')
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    })
  }
  await api('/push/subscribe', { method: 'POST', body: sub.toJSON() })
  return getPushState()
}

export async function disablePush() {
  if (!pushSupported()) return getPushState()
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = reg ? await reg.pushManager.getSubscription() : null
  if (sub) {
    try {
      await api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } })
    } catch {
      /* tetap batalkan di perangkat */
    }
    await sub.unsubscribe()
  }
  return getPushState()
}

export async function sendTestPush() {
  return api('/push/test', { method: 'POST' })
}

// Setelah login, daftarkan ulang langganan perangkat ini ke akun yang sedang aktif.
export async function syncPushSubscription() {
  if (!pushAvailable() || !getToken()) return
  try {
    if (Notification.permission !== 'granted') return
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = reg ? await reg.pushManager.getSubscription() : null
    if (sub) await api('/push/subscribe', { method: 'POST', body: sub.toJSON() })
  } catch {
    /* ignore */
  }
}
