import { hasValidToken } from './session.js'
import { getInviteSession } from './invite-session.js'

export const UNI_ID_LOGIN_PATH = '/pages/account/login'

export function makeRequireAuth({ getToken, getTokenExpired, now = Date.now, redirect, loginPath = UNI_ID_LOGIN_PATH }) {
  if (typeof getToken !== 'function' || typeof redirect !== 'function') {
    throw new TypeError('getToken and redirect functions are required')
  }
  return function requireAuth() {
    const token = getToken()
    const authenticated = typeof getTokenExpired === 'function'
      ? hasValidToken(token, getTokenExpired(), now)
      : typeof token === 'string' && token.trim().length > 0
    if (authenticated) return true
    redirect(loginPath)
    const error = new Error('AUTH_REQUIRED')
    error.code = 'AUTH_REQUIRED'
    throw error
  }
}

export function requireAuth(options = {}) {
  const inviteSession = getInviteSession()
  if (inviteSession.hasCredential() && inviteSession.state() !== 'authenticated') {
    const redirect = options.redirect ?? (path => uni.navigateTo({ url: path }))
    redirect(options.loginPath ?? UNI_ID_LOGIN_PATH)
    throw Object.assign(new Error('AUTH_REQUIRED'), { code: 'AUTH_REQUIRED' })
  }
  const getToken = options.getToken ?? (() => uni.getStorageSync('uni_id_token'))
  const getTokenExpired = options.getTokenExpired ?? (() => uni.getStorageSync('uni_id_token_expired'))
  const redirect = options.redirect ?? (path => uni.navigateTo({ url: path }))
  return makeRequireAuth({ ...options, getToken, getTokenExpired, redirect })()
}
