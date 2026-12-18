export const TOKEN_KEY = 'briefready.session'
export const SESSION_CHANGED = 'briefready:session-changed'

let migrated = false
let fallbackToken = ''
let verifiedOwner = ''

function storage(name, action) {
  try { return action(window[name]) } catch { return undefined }
}

export function setSessionOwner(owner = '') {
  verifiedOwner = owner
}

export function getStoredOwner() {
  return verifiedOwner
}

export function getStoredToken() {
  if (!migrated) {
    migrated = true
    const previous = storage('sessionStorage', store => store.getItem(TOKEN_KEY))
    const current = storage('localStorage', store => store.getItem(TOKEN_KEY))
    if (!current && previous) storeAuth(previous)
    else discardLegacyStorage()
  }
  return fallbackToken || storage('localStorage', store => store.getItem(TOKEN_KEY)) || ''
}

function discardLegacyStorage() {
  storage('sessionStorage', store => store.removeItem(TOKEN_KEY))
  for (const name of ['localStorage', 'sessionStorage']) {
    storage(name, store => {
      store.removeItem('briefready.owner')
      store.removeItem('briefready.auth')
    })
  }
}

export function storeAuth(token) {
  migrated = true
  fallbackToken = storage('localStorage', store => {
    store.setItem(TOKEN_KEY, token)
    return true
  }) ? '' : token
  discardLegacyStorage()
}

export function clearAuth(expectedToken) {
  if (getStoredToken() !== expectedToken) return false
  fallbackToken = ''
  setSessionOwner()
  storage('localStorage', store => store.removeItem(TOKEN_KEY))
  discardLegacyStorage()
  return true
}

export function notifySessionChanged() {
  window.dispatchEvent(new Event(SESSION_CHANGED))
}

export function safeDestination(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')
      || value.includes('\\') || Array.from(value).some(character => character.charCodeAt(0) < 32)) return null
  const url = new URL(value, window.location.origin)
  if (url.origin !== window.location.origin ||
      !/^\/(?:new\/?|workspace\/?|account\/?|library\/?|example\/?|analyses\/[^/]+\/?|)$/.test(url.pathname)) return null
  return url.pathname + url.search + url.hash
}
