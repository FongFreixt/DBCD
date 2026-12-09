import { describe, expect, it, vi } from 'vitest'
import { createInviteAccess } from '../../uniCloud-alipay/cloudfunctions/mahjong-auth/lib/invite-access.js'
import { createRestoreInviteSession, createRevokeInviteSession } from '../../uniCloud-alipay/cloudfunctions/mahjong-auth/lib/invite-session-auth.js'

function fixture({ enabled = true, status = 0, invite = true, account = false } = {}) {
  const db = {
    findInviteByUidAnyStatus: vi.fn(async () => invite ? { uid: 'u1', enabled, profile_initialized: true, display_name: '甲' } : null),
    findUser: vi.fn(async () => ({ _id: 'u1', status, nickname: '甲', username: 'alice', mahjong_account: account, profile_initialized: account })),
    incrementInviteAttempt: vi.fn(async () => 1),
  }
  const deviceSessions = {
    verify: vi.fn(async () => ({ uid: 'u1' })),
    revoke: vi.fn(async () => ({ uid: 'u1' })),
  }
  const uniIdCommon = { createInstance: vi.fn(() => ({
    createToken: vi.fn(async () => ({ errCode: 0, token: 'fresh', tokenExpired: 1800000000000 })),
  })) }
  const clientInfo = { clientIP: '192.0.2.2' }
  return { db, deviceSessions, uniIdCommon, clientInfo }
}

describe('cloud invite session authentication', () => {
  it('restores with an expired old Uni-ID token without requiring that token', async () => {
    const state = fixture()
    const restore = createRestoreInviteSession(state)
    await expect(restore({ credential: 'selector.secret' })).resolves.toMatchObject({
      errCode: 0, uid: 'u1', newToken: { token: 'fresh', tokenExpired: 1800000000000 },
      userInfo: { _id: 'u1', nickname: '甲' }, profileInitialized: true,
    })
    expect(state.deviceSessions.verify).toHaveBeenCalledWith('selector.secret')
  })

  it.each([{ enabled: false }, { status: 1 }, { invite: false }])('rejects disabled, banned or missing invite accounts (%j)', async options => {
    const state = fixture(options)
    await expect(createRestoreInviteSession(state)({ credential: 'selector.secret' }))
      .rejects.toMatchObject({ code: 'INVITE_SESSION_INVALID' })
    expect(state.uniIdCommon.createInstance).not.toHaveBeenCalled()
  })

  it('rate-limits attempts in an isolated restore bucket before reading a credential', async () => {
    const state = fixture()
    state.db.incrementInviteAttempt.mockResolvedValue(61)
    await expect(createRestoreInviteSession(state)({ credential: 'bad' }))
      .rejects.toMatchObject({ code: 'INVITE_TRY_LATER' })
    expect(state.db.incrementInviteAttempt).toHaveBeenCalledWith(expect.objectContaining({
      ipDigest: expect.stringMatching(/^restore-[a-f0-9]{64}$/),
    }))
    expect(state.deviceSessions.verify).not.toHaveBeenCalled()
  })

  it('restores a registered username account without a legacy per-user invite', async () => {
    const state = fixture({ invite: false, account: true })
    await expect(createRestoreInviteSession(state)({ credential: 'selector.secret' }))
      .resolves.toMatchObject({ uid: 'u1', profileInitialized: true, userInfo: { username: 'alice' } })
  })

  it('does not restore a disabled username account', async () => {
    const state = fixture({ invite: false, account: true, status: 1 })
    await expect(createRestoreInviteSession(state)({ credential: 'selector.secret' }))
      .rejects.toMatchObject({ code: 'INVITE_SESSION_INVALID' })
  })

  it('revokes online logout and does not reveal a missing record', async () => {
    const state = fixture()
    const revoke = createRevokeInviteSession(state)
    await expect(revoke({ credential: 'selector.secret' })).resolves.toEqual({ errCode: 0 })
    expect(state.deviceSessions.revoke).toHaveBeenCalledWith('selector.secret')
    state.deviceSessions.revoke.mockRejectedValue(Object.assign(new Error('invalid'), { code: 'INVITE_SESSION_INVALID' }))
    await expect(revoke({ credential: 'missing.secret' })).resolves.toEqual({ errCode: 0 })
  })

  it('lets a phone uid with no invite through the shared old-token gate', async () => {
    const state = fixture({ invite: false })
    await expect(createInviteAccess({ db: state.db }).assertAllowed('u1'))
      .resolves.toEqual({ kind: 'phone' })
  })
})
