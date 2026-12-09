import { describe, expect, it, vi } from 'vitest'
vi.mock('../../src/uni_modules/uni-id-pages/common/store.js', () => ({ mutations: { setUserInfo: vi.fn() } }))
import { createPasswordAuth } from '../../src/features/auth/password-auth.js'

function setup() {
  const storage = new Map()
  const uniId = {
    registerWithSharedInvite: vi.fn(async () => ({ errCode: 0, uid: 'new-u', newToken: { token: 'register-token', tokenExpired: 2000000000000 } })),
    loginUsername: vi.fn(async () => ({ errCode: 0, uid: 'new-u', newToken: { token: 'login-token', tokenExpired: 2000000000000 } })),
  }
  const authCloud = { startAccountSession: vi.fn(async () => ({ errCode: 0, uid: 'new-u', deviceCredential: `${'a'.repeat(64)}.${'b'.repeat(64)}`, userInfo: { _id: 'new-u', username: 'alice', nickname: '' }, profileInitialized: false })) }
  const emit = vi.fn()
  const clear = vi.fn(() => storage.clear())
  const auth = createPasswordAuth({ uniId, authCloud, setStorage: (key, value) => storage.set(key, value),
    setUserInfo: vi.fn(), emit, clear, markAuthenticated: vi.fn() })
  return { auth, storage, uniId, authCloud, emit, clear }
}

describe('username password auth', () => {
  it('registers only with invite and stores a restart credential, never the invite or password', async () => {
    const state = setup()
    await expect(state.auth.register({ inviteCode: 'A'.repeat(32), username: 'alice', password: 'Abcdef12!' }))
      .resolves.toMatchObject({ uid: 'new-u', profileInitialized: false })
    expect(state.uniId.registerWithSharedInvite).toHaveBeenCalledWith({ inviteCode: 'A'.repeat(32), username: 'alice', password: 'Abcdef12!' })
    expect(state.storage.get('uni_id_token')).toBe('register-token')
    expect(state.storage.get('mahjong_invite_device_uid')).toBe('new-u')
    expect(state.storage.get('mahjong_invite_device_credential')).toContain('.')
    expect([...state.storage.values()].join(' ')).not.toContain('Abcdef12!')
    expect([...state.storage.values()].join(' ')).not.toContain('A'.repeat(32))
    expect(state.emit).toHaveBeenCalledWith('uni-id-pages-login-success')
  })

  it('logs in with username and password only', async () => {
    const state = setup()
    await state.auth.login({ username: 'alice', password: 'Abcdef12!' })
    expect(state.uniId.loginUsername).toHaveBeenCalledWith({ username: 'alice', password: 'Abcdef12!' })
    expect(state.storage.get('uni_id_token')).toBe('login-token')
  })

  it('clears the short session when device credential creation fails', async () => {
    const state = setup()
    state.authCloud.startAccountSession.mockRejectedValue(new Error('offline'))
    await expect(state.auth.login({ username: 'alice', password: 'Abcdef12!' })).rejects.toThrow('offline')
    expect(state.clear).toHaveBeenCalled()
    expect(state.emit).not.toHaveBeenCalled()
  })
})
