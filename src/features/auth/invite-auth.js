import { mutations } from '../../uni_modules/uni-id-pages/common/store.js'
import { getInviteSession } from './invite-session.js'

function failure(message, code = 'INVITE_LOGIN_FAILED') {
  return Object.assign(new Error(message || '邀请码登录失败，请稍后重试'), { code })
}

export function createInviteAuth({
  cloudObject,
  setUserInfo = (userInfo, options) => mutations.setUserInfo(userInfo, options),
  emit = event => uni.$emit(event),
  setStorage = (key, value) => uni.setStorageSync(key, value),
  markAuthenticated = () => getInviteSession().markAuthenticated(),
  redirect = url => uni.redirectTo({
    url,
    fail: () => uni.switchTab({ url })
  }),
} = {}) {
  const authCloud = cloudObject || uniCloud.importObject('mahjong-auth')
  return {
    async loginWithInvite(code, redirectUrl = '') {
      if (typeof code !== 'string' || !code.trim()) throw failure('请输入邀请码', 'INVITE_INVALID')
      const result = await authCloud.loginWithInvite({ code })
      if (result?.errCode !== 0) throw failure(result?.errMsg, result?.code || result?.errCode)
      if (typeof result.uid !== 'string' || !result.uid ||
        !result.newToken || typeof result.newToken.token !== 'string' ||
        !Number.isFinite(result.newToken.tokenExpired) ||
        result.userInfo?._id !== result.uid ||
        !/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(result.deviceCredential || '')) {
        throw failure('登录信息无效，请重试')
      }

      const userInfo = { ...result.userInfo }
      setStorage('mahjong_invite_device_credential', result.deviceCredential)
      setStorage('mahjong_invite_device_uid', result.uid)
      setStorage('uni_id_token', result.newToken.token)
      setStorage('uni_id_token_expired', result.newToken.tokenExpired)
      markAuthenticated()
      setUserInfo(userInfo, { cover: true })
      emit('uni-id-pages-login-success')
      const profileInitialized = result.profileInitialized === true
      if (redirectUrl && profileInitialized) redirect(redirectUrl)
      return { uid: result.uid, userInfo, profileInitialized }
    }
  }
}

export const loginWithInvite = (code, redirectUrl = '') =>
  createInviteAuth().loginWithInvite(code, redirectUrl)
