import { describe, expect, it, vi } from 'vitest'
import { createSharedInviteRegistration } from '../../uniCloud-alipay/cloudfunctions/uni-id-co/module/register/register-with-shared-invite.js'
import { createHash } from 'node:crypto'

const digest = code => createHash('sha256').update(code.toLowerCase()).digest('hex')
function fixture({ enabled = true, hash = digest('A'.repeat(32)), attempts = 1 } = {}) {
  const gate = { code_hash: hash, enabled }
  const db = {
    getGate: vi.fn(async () => gate),
    incrementAttempt: vi.fn(async () => attempts),
    reserveUsername: vi.fn(async () => {}),
    releaseUsername: vi.fn(async () => {}),
  }
  const preRegisterWithPassword = vi.fn(async ({ user }) => ({ user, extraData: { password: 'HASHED' } }))
  const postRegister = vi.fn(async ({ user }) => ({ errCode: 0, uid: `uid-${user.username}` }))
  const validate = vi.fn()
  const context = { middleware: { validate }, getUniversalClientInfo: () => ({ clientIP: '192.0.2.4' }) }
  const register = createSharedInviteRegistration({ db, preRegisterWithPassword, postRegister, now: () => 1000 })
  return { db, preRegisterWithPassword, postRegister, validate, context, register }
}

describe('shared invite registration', () => {
  it('rejects absent, wrong and disabled codes before creating an account', async () => {
    for (const options of [{}, { hash: digest('B'.repeat(32)) }, { enabled: false }]) {
      const state = fixture(options)
      await expect(state.register.call(state.context, { inviteCode: options.hash ? 'A'.repeat(32) : '', username: 'alice', password: 'Abcdef12!' }))
        .rejects.toMatchObject({ errCode: 'REGISTRATION_INVITE_INVALID' })
      expect(state.postRegister).not.toHaveBeenCalled()
    }
  })

  it('allows multiple distinct accounts with the same code and hashes passwords via Uni-ID', async () => {
    const state = fixture()
    for (const username of ['alice', 'bob']) {
      await expect(state.register.call(state.context, { inviteCode: 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA', username, password: 'Abcdef12!' }))
        .resolves.toMatchObject({ uid: `uid-${username}` })
    }
    expect(state.preRegisterWithPassword).toHaveBeenCalledTimes(2)
    expect(state.db.reserveUsername).toHaveBeenCalledWith('alice', 1000)
    expect(state.db.reserveUsername).toHaveBeenCalledWith('bob', 1000)
    expect(state.postRegister.mock.calls[0][0].extraData).toMatchObject({ password: 'HASHED', status: 0, mahjong_account: true, profile_initialized: false })
    expect(state.postRegister.mock.calls[1][0].extraData).toMatchObject({ password: 'HASHED', mahjong_account: true })
  })

  it('passes username and password to Uni-ID validation and preserves duplicate-account rejection', async () => {
    const state = fixture()
    state.preRegisterWithPassword.mockRejectedValue({ errCode: 'uni-id-account-exists' })
    await expect(state.register.call(state.context, { inviteCode: 'A'.repeat(32), username: 'alice', password: 'Abcdef12!' }))
      .rejects.toMatchObject({ errCode: 'uni-id-account-exists' })
    expect(state.db.releaseUsername).toHaveBeenCalledWith('alice')
    expect(state.validate).toHaveBeenCalledWith(expect.objectContaining({ username: 'alice' }),
      { username: 'username', password: 'password' })
  })

  it('rejects a concurrent registration after the username is already reserved', async () => {
    const state = fixture()
    state.db.reserveUsername.mockRejectedValue({ errCode: 'uni-id-account-exists' })
    await expect(state.register.call(state.context, { inviteCode: 'A'.repeat(32), username: 'Alice', password: 'Abcdef12!' }))
      .rejects.toMatchObject({ errCode: 'uni-id-account-exists' })
    expect(state.preRegisterWithPassword).not.toHaveBeenCalled()
    expect(state.db.releaseUsername).not.toHaveBeenCalled()
  })

  it('limits registration attempts before checking the shared code', async () => {
    const state = fixture({ attempts: 101 })
    await expect(state.register.call(state.context, { inviteCode: 'A'.repeat(32), username: 'alice', password: 'Abcdef12!' }))
      .rejects.toMatchObject({ errCode: 'REGISTRATION_TRY_LATER' })
    expect(state.db.getGate).not.toHaveBeenCalled()
  })
})
