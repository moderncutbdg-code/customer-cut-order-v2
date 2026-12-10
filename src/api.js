const TOKEN_KEY = 'lasercut_token'

export function getToken() {
  return localStorage.getItem(TOKEN_KEY)
}
export function setToken(t) {
  if (t) localStorage.setItem(TOKEN_KEY, t)
  else localStorage.removeItem(TOKEN_KEY)
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

export async function api(path, { method = 'GET', body, formData } = {}) {
  const headers = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  let payload
  if (formData) {
    payload = formData
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  const res = await fetch(`/api${path}`, { method, headers, body: payload })
  if (res.status === 401) {
    setToken(null)
    window.dispatchEvent(new Event('lasercut:unauthorized'))
  }
  const text = await res.text()
  let data
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = { error: text }
  }
  if (!res.ok) throw new ApiError(data?.error || 'Permintaan gagal.', res.status)
  return data
}

export const apiGet = (p) => api(p)
export const apiPost = (p, body) => api(p, { method: 'POST', body })
export const apiPut = (p, body) => api(p, { method: 'PUT', body })
export const apiPatch = (p, body) => api(p, { method: 'PATCH', body })
export const apiDelete = (p) => api(p, { method: 'DELETE' })

export function downloadFile(path, filename) {
  const token = getToken()
  return fetch(`/api${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
    .then(async (res) => {
      if (!res.ok) {
        let msg = 'Unduhan gagal.'
        try { msg = (await res.json()).error || msg } catch { /* ignore */ }
        throw new ApiError(msg, res.status)
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
    })
}
