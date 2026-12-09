import { describe, expect, it, vi } from 'vitest'
import { AUTH_CHANGED_EVENT, clearAuthSession, getAuthSession } from '../../src/features/auth/session.js'

const now = () => 1_800_000_000_000
function session(storage) {
  return getAuthSession({ getStorage: key => storage[key], now })
}

describe('authenticated session', () => {
  it('returns the cached user only while the token is valid', () => {
    const userInfo = { _id: 'user-1', nickname: '玩家', mobile: '13800138000' }
    expect(session({ uni_id_token: 'token', uni_id_token_expired: now() + 1000,
      'uni-id-pages-userInfo': userInfo })).toEqual({ authenticated: true, uid: 'user-1', userInfo })
  })

  it.each([
    { uni_id_token: '', uni_id_token_expired: now() + 1000 },
    { uni_id_token: '  ', uni_id_token_expired: now() + 1000 },
    { uni_id_token: 'token', uni_id_token_expired: now() },
    { uni_id_token: 'token' },
    { uni_id_token: 'token', uni_id_token_expired: 'invalid' },
    { uni_id_token: 'token', uni_id_token_expired: Infinity },
  ])('does not expose stale user information for an invalid session: %j', tokenData => {
    expect(session({ ...tokenData, 'uni-id-pages-userInfo': { _id: 'previous-user' } }))
      .toEqual({ authenticated: false, uid: '', userInfo: {} })
  })

  it.each([undefined, 'malformed', [], { _id: 10 }])('tolerates missing or malformed cached profile: %j', userInfo => {
    const result = session({ uni_id_token: 'token', uni_id_token_expired: now() + 1000,
      'uni-id-pages-userInfo': userInfo })
    expect(result.authenticated).toBe(true)
    expect(result.uid).toBe('')
    expect(result.userInfo).toBeTypeOf('object')
  })

  it('gets the authenticated uid from the token while the profile has not loaded', () => {
    const storage = { uni_id_token: 'token', uni_id_token_expired: now() + 1000 }
    expect(getAuthSession({ getStorage: key => storage[key], now,
      getCurrentUserInfo: () => ({ uid: 'token-user' }) }))
      .toEqual({ authenticated: true, uid: 'token-user', userInfo: {} })
  })

  it('discards another account profile when the token belongs to the new account', () => {
    const storage = { uni_id_token: 'token', uni_id_token_expired: now() + 1000,
      'uni-id-pages-userInfo': { _id: 'old-user', nickname: '旧账号' } }
    expect(getAuthSession({ getStorage: key => storage[key], now,
      getCurrentUserInfo: () => ({ uid: 'new-user' }) }))
      .toEqual({ authenticated: true, uid: 'new-user', userInfo: {} })
  })

  it('does not use the token uid after the session expires', () => {
    const storage = { uni_id_token: 'token', uni_id_token_expired: now() }
    const getCurrentUserInfo = vi.fn(() => ({ uid: 'previous-user' }))
    expect(getAuthSession({ getStorage: key => storage[key], now, getCurrentUserInfo }))
      .toEqual({ authenticated: false, uid: '', userInfo: {} })
    expect(getCurrentUserInfo).not.toHaveBeenCalled()
  })

  it('clears authentication and the previous user game before notifying listeners', () => {
    const storage = new Map([
      ['uni_id_token', 'token'], ['uni_id_token_expired', now() + 1000],
      ['uni-id-pages-userInfo', { _id: 'user-1' }], ['mahjong-current-game', { gameId: 'game-1' }],
      ['unrelated-preference', 'green'],
    ])
    const emit = vi.fn(event => {
      expect(event).toBe(AUTH_CHANGED_EVENT)
      expect([...storage.keys()]).toEqual(['unrelated-preference'])
    })
    clearAuthSession({ removeStorage: key => storage.delete(key), emit })
    expect(emit).toHaveBeenCalledOnce()
    expect(storage.get('unrelated-preference')).toBe('green')
  })

  it('can clear without an event emitter', () => {
    const removeStorage = vi.fn()
    expect(() => clearAuthSession({ removeStorage })).not.toThrow()
    expect(removeStorage).toHaveBeenCalledWith('uni_id_token_expired')
  })
})
