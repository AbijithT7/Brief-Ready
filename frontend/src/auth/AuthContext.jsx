import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { mockMode, request } from '../services/api'
import {
  SESSION_CHANGED, TOKEN_KEY, clearAuth, getStoredToken, setSessionOwner, storeAuth,
} from '../services/session'

const AuthContext = createContext(null)
const anonymous = { status: 'anonymous', user: null }
const loading = { status: 'loading', user: null }

function profile(data) {
  if (typeof data?.owner !== 'string' || !data.owner) throw new Error('The session response is incomplete.')
  return { owner: data.owner, email: data.email || '', demo: Boolean(data.demo) }
}

export function AuthProvider({ children }) {
  const [state, setState] = useState(loading)
  const restoreRequest = useRef(null)

  const restore = useCallback(async () => {
    restoreRequest.current?.abort()
    const token = getStoredToken()
    setSessionOwner()
    if (!token || mockMode) {
      setState(anonymous)
      return
    }
    const controller = new AbortController()
    restoreRequest.current = controller
    setState(loading)
    try {
      const user = profile(await request('/api/auth/me', { signal: controller.signal }))
      if (controller.signal.aborted || getStoredToken() !== token) return
      setSessionOwner(user.owner)
      setState({ status: 'authenticated', user })
    } catch (error) {
      if (controller.signal.aborted || getStoredToken() !== token) return
      if (error.status === 401 || error.status === 403) {
        clearAuth(token)
        setState({ ...anonymous, expired: true })
      } else {
        setState({ status: 'unavailable', user: null })
      }
    }
  }, [])

  useEffect(() => {
    let active = true
    queueMicrotask(() => { if (active) restore() })
    const onStorage = event => {
      if (event.key === TOKEN_KEY || event.key === null) restore()
    }
    const onSessionChanged = () => {
      restoreRequest.current?.abort()
      setState({ ...anonymous, expired: true })
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener(SESSION_CHANGED, onSessionChanged)
    return () => {
      active = false
      restoreRequest.current?.abort()
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(SESSION_CHANGED, onSessionChanged)
    }
  }, [restore])

  const login = useCallback(result => {
    const user = profile(result)
    if (typeof result.token !== 'string' || !result.token) throw new Error('The session response is incomplete.')
    restoreRequest.current?.abort()
    storeAuth(result.token)
    setSessionOwner(user.owner)
    setState({ status: 'authenticated', user })
  }, [])

  const logout = useCallback(async () => {
    const token = getStoredToken()
    try {
      await request('/api/auth/logout', { method: 'POST' })
    } catch (error) {
      if (error.status !== 401) throw new Error('Could not sign out. Check your connection and try again.')
    }
    if (!clearAuth(token)) return false
    restoreRequest.current?.abort()
    setState({ ...anonymous, signedOut: true })
    return true
  }, [])

  const value = useMemo(() => ({
    ...state,
    isAuthenticated: state.status === 'authenticated',
    isDemo: Boolean(state.user?.demo),
    isLoading: state.status === 'loading',
    login,
    logout,
    refresh: restore,
    mockMode,
  }), [state, login, logout, restore])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider')
  return value
}
