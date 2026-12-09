import { describe, expect, it, vi } from 'vitest'
vi.mock('../../src/uni_modules/uni-id-pages/common/store.js', () => ({
  mutations: { setUserInfo: vi.fn() },
}))
import { createInviteAuth } from '../../src/features/auth/invite-auth.js'

function setup(response = {
  errCode: 0,
  uid: 'invite-user',
  newToken: { token: 'token-1', tokenExpired: 2000000000000 },
  userInfo: { _id: 'invite-user', nickname: '竹影' },
  profileInitialized: true,
  deviceCredential: `${'a'.repeat(64)}.${'b'.repeat(64)}`,
}) {
  const cloudObject = { loginWithInvite: vi.fn(async () => response) }
  const setUserInfo = vi.fn()
  const emit = vi.fn()
  const redirect = vi.fn()
  const events = []
  const setStorage = vi.fn((key, value) => events.push(['storage', key, value]))
  const trackedEmit = vi.fn(event => { events.push(['event', event]); emit(event) })
  const markAuthenticated = vi.fn()
  return {
    auth: createInviteAuth({ cloudObject, setUserInfo, emit: trackedEmit, redirect, setStorage, markAuthenticated }),
    cloudObject, setUserInfo, emit, redirect, setStorage, markAuthenticated, events,
  }
}

describe('invite auth client integration', () => {
  it('calls the cloud verifier and stores only the verified user on success', async () => {
    const state = setup()
    await expect(state.auth.loginWithInvite('ABCD')).resolves.toMatchObject({ uid: 'invite-user' })
    expect(state.cloudObject.loginWithInvite).toHaveBeenCalledWith({ code: 'ABCD' })
    expect(state.setUserInfo).toHaveBeenCalledWith({ _id: 'invite-user', nickname: '竹影' }, { cover: true })
    expect(state.emit).toHaveBeenCalledWith('uni-id-pages-login-success')
    expect(state.setStorage).toHaveBeenCalledWith('mahjong_invite_device_credential', `${'a'.repeat(64)}.${'b'.repeat(64)}`)
    expect(state.markAuthenticated).toHaveBeenCalledOnce()
    expect(state.events.findIndex(event => event[0] === 'storage')).toBeLessThan(
      state.events.findIndex(event => event[0] === 'event')
    )
  })

  it.each([
    { errCode: 'INVITE_INVALID', errMsg: '邀请码无效' },
    { errCode: 0, uid: 'forged', newToken: null, userInfo: { _id: 'forged' } },
    { errCode: 0, uid: 'user-a', newToken: { token: 't', tokenExpired: 2000000000000 }, userInfo: { _id: 'user-b' } },
  ])('does not mutate session for invalid cloud result %#', async response => {
    const state = setup(response)
    await expect(state.auth.loginWithInvite('ABCD')).rejects.toBeInstanceOf(Error)
    expect(state.setUserInfo).not.toHaveBeenCalled()
    expect(state.emit).not.toHaveBeenCalled()
  })

  it('redirects only after success and never stores the submitted code', async () => {
    const state = setup()
    await state.auth.loginWithInvite('ONLY-ONCE-CODE', '/pages/profile/index')
    expect(state.redirect).toHaveBeenCalledWith('/pages/profile/index')
    expect(state.setUserInfo.mock.calls.flat()).not.toContain('ONLY-ONCE-CODE')
  })

  it('defers the original redirect until a first-time nickname is set', async () => {
    const state = setup({
      errCode: 0, uid: 'invite-user',
      newToken: { token: 'token-1', tokenExpired: 2000000000000 },
      userInfo: { _id: 'invite-user', nickname: '临时名称' },
      profileInitialized: false,
      deviceCredential: `${'a'.repeat(64)}.${'b'.repeat(64)}`,
    })
    await expect(state.auth.loginWithInvite('ABCD', '/pages/games/index')).resolves.toMatchObject({ profileInitialized: false })
    expect(state.redirect).not.toHaveBeenCalled()
  })
})
