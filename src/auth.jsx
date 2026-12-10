import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { api, getToken, setToken } from './api'
import { resetBusiness } from './business'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  const loadMe = useCallback(async () => {
    if (!getToken()) {
      setUser(null)
      setLoading(false)
      return
    }
    try {
      const me = await api('/auth/me')
      setUser(me)
    } catch {
      setToken(null)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadMe()
    const onUnauthorized = () => setUser(null)
    window.addEventListener('lasercut:unauthorized', onUnauthorized)
    return () => window.removeEventListener('lasercut:unauthorized', onUnauthorized)
  }, [loadMe])

  const login = async (username, password) => {
    const res = await api('/auth/login', { method: 'POST', body: { username, password } })
    setToken(res.token)
    setUser(res.user)
    return res.user
  }

  const logout = async () => {
    try {
      await api('/auth/logout', { method: 'POST' })
    } catch {
      /* ignore */
    }
    setToken(null)
    setUser(null)
    resetBusiness()
  }

  const can = (perm) => {
    if (!user) return false
    return user.role === 'admin' || (user.permissions || []).includes(perm)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, can, refresh: loadMe }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
