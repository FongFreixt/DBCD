import { describe, expect, it, vi } from 'vitest'
import { createUsernameLogin } from '../../uniCloud-alipay/cloudfunctions/uni-id-co/module/login/login-username.js'

describe('username-only login', () => {
  function setup(record = { _id: 'u1', mahjong_account: true }) {
    const preLoginWithPassword = vi.fn(async () => ({ user: record, extraData: {} }))
    const postLogin = vi.fn(async () => ({ errCode: 0, uid: 'u1' }))
    const context = { middleware: { validate: vi.fn() } }
    return { login: createUsernameLogin({ preLoginWithPassword, postLogin }), context, preLoginWithPassword, postLogin }
  }
  it('accepts a registered username account through Uni-ID password verification', async () => {
    const state = setup()
    await expect(state.login.call(state.context, { username: 'alice', password: 'Abcdef12!' })).resolves.toMatchObject({ uid: 'u1' })
    expect(state.preLoginWithPassword).toHaveBeenCalledWith({ user: { username: 'alice' }, password: 'Abcdef12!' })
  })
  it('rejects mobile/email selectors and accounts outside the new registration flow', async () => {
    const state = setup({ _id: 'old-phone' })
    await expect(state.login.call(state.context, { mobile: '13800000000', password: 'Abcdef12!' })).rejects.toMatchObject({ errCode: 'uni-id-invalid-username' })
    await expect(state.login.call(state.context, { username: 'old', password: 'Abcdef12!' })).rejects.toMatchObject({ errCode: 'uni-id-account-not-exists' })
    expect(state.postLogin).not.toHaveBeenCalled()
  })
})
