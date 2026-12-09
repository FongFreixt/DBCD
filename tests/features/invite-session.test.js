import { describe, expect, it, vi } from 'vitest'
import { createInviteSession } from '../../src/features/auth/invite-session.js'

function fixture(restoreInviteSession) {
  const storage = new Map([['mahjong_invite_device_credential', 'selector.secret']])
  const authCloud = { restoreInviteSession: vi.fn(restoreInviteSession), revokeInviteSession: vi.fn(async () => ({ errCode: 0 })) }
  const setUserInfo = vi.fn()
  const emit = vi.fn()
  const logoutUniId = vi.fn(async () => {})
  const session = createInviteSession({ authCloud,
    getStorage: key => storage.get(key), setStorage: (key, value) => storage.set(key, value),
    removeStorage: key => storage.delete(key), setUserInfo, emit, logoutUniId,
  })
  return { session, storage, authCloud, setUserInfo, emit, logoutUniId }
}

const success = { errCode: 0, uid: 'u1', newToken: { token: 'fresh', tokenExpired: 1800000000000 },
  userInfo: { _id: 'u1', nickname: '甲' }, profileInitialized: true }

describe('invite session client', () => {
  it('accepts a fresh invite login without forcing a restore', () => {
    const state = fixture(async () => success)
    state.session.markAuthenticated()
    expect(state.session.state()).toBe('authenticated')
    expect(state.authCloud.restoreInviteSession).not.toHaveBeenCalled()
  })
  it('coalesces startup restoration and publishes identity only after token storage', async () => {
    let resolve
    const state = fixture(() => new Promise(done => { resolve = done }))
    const first = state.session.restore()
    const second = state.session.restore()
    expect(state.authCloud.restoreInviteSession).toHaveBeenCalledTimes(1)
    resolve(success)
    await expect(first).resolves.toMatchObject({ status: 'authenticated', uid: 'u1' })
    await expect(second).resolves.toMatchObject({ status: 'authenticated', uid: 'u1' })
    expect(state.storage.get('uni_id_token')).toBe('fresh')
    expect(state.storage.get('uni_id_token_expired')).toBe(1800000000000)
    expect(state.setUserInfo).toHaveBeenCalledWith(success.userInfo, { cover: true })
    expect(state.emit).toHaveBeenCalledWith('uni-id-pages-login-success')
  })

  it('retains credential on network error for a later retry', async () => {
    const state = fixture(async () => { throw new Error('network down') })
    await expect(state.session.restore()).resolves.toMatchObject({ status: 'offline' })
    expect(state.storage.get('mahjong_invite_device_credential')).toBe('selector.secret')
    expect(state.storage.has('uni_id_token')).toBe(false)
  })

  it('clears credential only on definitive server rejection', async () => {
    const state = fixture(async () => ({ errCode: 'INVITE_SESSION_INVALID' }))
    await expect(state.session.restore()).resolves.toMatchObject({ status: 'login-required' })
    expect(state.storage.has('mahjong_invite_device_credential')).toBe(false)
  })

  it('revokes before clearing on logout and never restores afterward', async () => {
    const state = fixture(async () => success)
    await state.session.restore()
    await state.session.logout()
    expect(state.authCloud.revokeInviteSession).toHaveBeenCalledWith({ credential: 'selector.secret' })
    expect(state.storage.has('mahjong_invite_device_credential')).toBe(false)
    expect(state.storage.has('uni_id_token')).toBe(false)
    await expect(state.session.restore()).resolves.toMatchObject({ status: 'login-required' })
  })
})
