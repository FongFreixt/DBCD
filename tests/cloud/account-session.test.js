import { describe, expect, it, vi } from 'vitest'
import { createStartAccountSession } from '../../uniCloud-alipay/cloudfunctions/mahjong-auth/lib/account-session.js'

describe('username account device session', () => {
  const setup = (user = { _id: 'u1', status: 0, mahjong_account: true, username: 'alice' }) => {
    const db = { findUser: vi.fn(async () => user) }
    const deviceSessions = { issue: vi.fn(async () => 'selector.secret') }
    const uniIdCommon = { createInstance: () => ({ checkToken: vi.fn(async () => ({ errCode: 0, uid: 'u1' })) }) }
    return { db, deviceSessions, uniIdCommon }
  }
  it('issues a persistent credential only after validating the Uni-ID token', async () => {
    const state = setup()
    await expect(createStartAccountSession({ ...state, token: 'valid' })()).resolves.toMatchObject({ uid: 'u1', deviceCredential: 'selector.secret' })
    expect(state.deviceSessions.issue).toHaveBeenCalledWith('u1')
  })
  it('returns the saved cloud avatar when signing in on another device', async () => {
    const avatar_file = { url: 'cloud://bucket/mahjong-avatars/u1/photo.jpg', name: 'mahjong-avatars/u1/photo.jpg', extname: 'jpg' }
    const state = setup({ _id: 'u1', status: 0, mahjong_account: true, avatar_file })
    const session = await createStartAccountSession({ ...state, token: 'valid' })()
    expect(session.userInfo.avatar_file).toEqual(avatar_file)
  })
  it.each([null, { _id: 'u1', status: 0 }, { _id: 'u1', status: 1, mahjong_account: true }])('rejects a non-registered or banned account', async user => {
    const state = setup(user)
    await expect(createStartAccountSession({ ...state, token: 'valid' })()).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    expect(state.deviceSessions.issue).not.toHaveBeenCalled()
  })
})
