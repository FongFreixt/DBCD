function createUsernameLogin({ preLoginWithPassword, postLogin } = {}) {
  return async function loginUsername(params = {}) {
    if (typeof params.username !== 'string' || !/^(?!\d+$)[A-Za-z0-9_-]{3,24}$/.test(params.username) ||
      Object.keys(params).some(key => key !== 'username' && key !== 'password')) {
      throw { errCode: 'uni-id-invalid-username', errMsg: '用户名格式不正确' }
    }
    this.middleware.validate(params, { username: 'username', password: 'password' })
    const utils = preLoginWithPassword && postLogin ? null : require('../../lib/utils/login')
    const { user, extraData } = await (preLoginWithPassword || utils.preLoginWithPassword).call(this, {
      user: { username: params.username }, password: params.password,
    })
    if (user?.mahjong_account !== true) throw { errCode: 'uni-id-account-not-exists', errMsg: '账号或密码错误' }
    return (postLogin || utils.postLogin).call(this, { user, extraData })
  }
}

module.exports = { createUsernameLogin, loginUsername: createUsernameLogin() }
