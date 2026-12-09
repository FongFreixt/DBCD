import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeRequireAuth, requireAuth, UNI_ID_LOGIN_PATH } from '../../src/features/auth/require-auth.js'

afterEach(() => vi.unstubAllGlobals())

describe('phone-login route guard', () => {
  it('allows authenticated users through', () => {
    const redirect = vi.fn()
    expect(makeRequireAuth({ getToken: () => 'session', redirect })()).toBe(true)
    expect(redirect).not.toHaveBeenCalled()
  })

  it('redirects unauthenticated users to uni-id-pages and blocks the action', () => {
    const redirect = vi.fn()
    const requireAuth = makeRequireAuth({ getToken: () => '', redirect })
    expect(() => requireAuth()).toThrow('AUTH_REQUIRED')
    expect(redirect).toHaveBeenCalledWith('/pages/account/login')
  })

  it.each([undefined, '', 0, 1000, 999, 'invalid'])('blocks a token with expired or missing expiry: %s', expired => {
    const redirect = vi.fn()
    const guard = makeRequireAuth({ getToken: () => 'session', getTokenExpired: () => expired,
      now: () => 1000, redirect })
    expect(() => guard()).toThrow('AUTH_REQUIRED')
    expect(redirect).toHaveBeenCalledOnce()
  })

  it('allows a valid session without navigation', () => {
    const redirect = vi.fn()
    const guard = makeRequireAuth({ getToken: () => 'session', getTokenExpired: () => 1001,
      now: () => 1000, redirect })
    expect(guard()).toBe(true)
    expect(redirect).not.toHaveBeenCalled()
  })

  it('checks stored expiration when called with real defaults', () => {
    const storage = { uni_id_token: 'stale-session' }
    const navigateTo = vi.fn()
    vi.stubGlobal('uni', { getStorageSync: key => storage[key], navigateTo })
    expect(() => requireAuth({ now: () => 1000 })).toThrow('AUTH_REQUIRED')
    expect(navigateTo).toHaveBeenCalledWith({ url: UNI_ID_LOGIN_PATH })
    storage.uni_id_token_expired = 1001
    expect(requireAuth({ now: () => 1000 })).toBe(true)
  })
})
