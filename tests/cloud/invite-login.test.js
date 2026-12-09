import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { createInviteLogin } from '../../uniCloud-alipay/cloudfunctions/mahjong-auth/lib/invite-login.js'

const digest = code => createHash('sha256').update(code.toLowerCase()).digest('hex')

function setup({ enabled = true, hasUser = true, userStatus = 0, attempts = 0, token = 'signed-token' } = {}) {
  const code = '0123456789ABCDEF0123456789ABCDEF'
  const invite = { uid: 'uid-甲', code_hash: digest(code), display_name: '甲', enabled, profile_initialized: false }
  const user = hasUser ? { _id: 'uid-甲', nickname: '甲', status: userStatus } : null
  const db = {
    findInviteByHash: vi.fn(async hash => hash === invite.code_hash ? invite : null),
    findUser: vi.fn(async uid => uid === user?._id ? user : null),
    incrementInviteAttempt: vi.fn(async () => ++attempts),
  }
  const deviceSessions = { issue: vi.fn(async () => `${'a'.repeat(64)}.${'b'.repeat(64)}`) }
  const uniIdCommon = {
    createInstance: vi.fn(() => ({ createToken: vi.fn(async () => ({ errCode: 0, token, tokenExpired: 1800000000000 })) })),
  }
  const clientInfo = { clientIP: '192.0.2.1', appId: 'test-app' }
  return { code, db, uniIdCommon, clientInfo, invite, user, deviceSessions }
}

describe('invite login service', () => {
  it('issues an existing Uni-ID token for the uid attached to a valid code', async () => {
    const state = setup()
    const login = createInviteLogin({ ...state, now: () => 1700000000000 })

    await expect(login({ code: state.code })).resolves.toEqual({
      errCode: 0,
      uid: 'uid-甲',
      newToken: { token: 'signed-token', tokenExpired: 1800000000000 },
      userInfo: { _id: 'uid-甲', nickname: '甲' },
      profileInitialized: false,
      deviceCredential: `${'a'.repeat(64)}.${'b'.repeat(64)}`,
    })
    expect(state.deviceSessions.issue).toHaveBeenCalledWith('uid-甲')
    expect(state.db.findInviteByHash).toHaveBeenCalledWith(digest(state.code))
    expect(state.uniIdCommon.createInstance).toHaveBeenCalledWith({ clientInfo: state.clientInfo })
  })

  it('normalizes spaces and hyphens without changing the account lookup', async () => {
    const state = setup()
    const login = createInviteLogin(state)
    await login({ code: ` ${state.code.slice(0, 8)}-${state.code.slice(8)} ` })
    expect(state.db.findInviteByHash).toHaveBeenCalledWith(digest(state.code))
  })

  it('uses the same public failure for malformed, unknown, and disabled codes', async () => {
    const state = setup({ enabled: false })
    const login = createInviteLogin(state)
    const disabled = login({ code: state.code })
    const unknown = login({ code: 'FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF' })
    const malformed = login({ code: 'bad' })
    await expect(disabled).rejects.toMatchObject({ code: 'INVITE_INVALID', message: '邀请码无效，请核对后重试' })
    await expect(unknown).rejects.toMatchObject({ code: 'INVITE_INVALID', message: '邀请码无效，请核对后重试' })
    await expect(malformed).rejects.toMatchObject({ code: 'INVITE_INVALID', message: '邀请码无效，请核对后重试' })
    expect(state.db.findInviteByHash).not.toHaveBeenCalledWith(digest('bad'))
  })

  it('limits repeated attempts before looking up another code', async () => {
    const state = setup({ attempts: 2 })
    const login = createInviteLogin({ ...state, maxAttempts: 2 })

    await expect(login({ code: state.code })).rejects.toMatchObject({ code: 'INVITE_TRY_LATER' })
    expect(state.db.findInviteByHash).not.toHaveBeenCalled()
    expect(state.db.incrementInviteAttempt).toHaveBeenCalledWith(expect.objectContaining({
      ipDigest: digest('192.0.2.1'),
    }))
  })

  it('does not issue a token for missing user records or token failures', async () => {
    const missing = setup({ hasUser: false })
    await expect(createInviteLogin(missing)({ code: missing.code })).rejects.toMatchObject({ code: 'INVITE_INVALID' })

    const failedToken = setup()
    failedToken.uniIdCommon.createInstance.mockReturnValue({
      createToken: async () => ({ errCode: 'TOKEN_FAILED', errMsg: 'failed' }),
    })
    await expect(createInviteLogin(failedToken)({ code: failedToken.code })).rejects.toMatchObject({ code: 'INVITE_LOGIN_FAILED' })
  })

  it('rejects a banned Uni-ID user while accepting the normal status in generated records', async () => {
    const banned = setup({ userStatus: 1 })
    await expect(createInviteLogin(banned)({ code: banned.code })).rejects.toMatchObject({ code: 'INVITE_INVALID' })
    expect(banned.uniIdCommon.createInstance).not.toHaveBeenCalled()
  })

  it('never returns or logs the submitted secret', async () => {
    const state = setup()
    const logger = vi.spyOn(console, 'log').mockImplementation(() => {})
    const result = await createInviteLogin(state)({ code: state.code })
    expect(JSON.stringify(result)).not.toContain(state.code)
    expect(logger).not.toHaveBeenCalled()
    logger.mockRestore()
  })
})
