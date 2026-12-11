import { mutations } from '../../uni_modules/uni-id-pages/common/store.js'
import { clearAuthSession } from './session.js'
import { getInviteSession } from './invite-session.js'

function authError(result) {
  return Object.assign(new Error(result?.errMsg || '登录暂不可用，请稍后重试'), { code: result?.errCode || result?.code || 'ACCOUNT_AUTH_FAILED' })
}

const defaultSetStorage = (key, value) => uni.setStorageSync(key, value)
const defaultEmit = event => uni.$emit(event)

export function createPasswordAuth({
  uniId,
  authCloud,
  setStorage = defaultSetStorage,
  setUserInfo = (value, options) => mutations.setUserInfo(value, options),
  emit = defaultEmit,
  clear = () => clearAuthSession(),
  markAuthenticated = () => getInviteSession().markAuthenticated(),
} = {}) {
  const idCloud = uniId || uniCloud.importObject('uni-id-co')
  const accountCloud = authCloud || uniCloud.importObject('mahjong-auth')

  async function finish(result) {
    if (result?.errCode !== 0 || typeof result.uid !== 'string' || !result.uid ||
      typeof result.newToken?.token !== 'string' || !Number.isFinite(result.newToken.tokenExpired)) throw authError(result)
    setStorage('uni_id_token', result.newToken.token)
    setStorage('uni_id_token_expired', result.newToken.tokenExpired)
    try {
      const device = await accountCloud.startAccountSession()
      if (device?.errCode !== 0 || device.uid !== result.uid ||
        !/^[a-f0-9]{64}\.[a-f0-9]{64}$/.test(device.deviceCredential || '') ||
        device.userInfo?._id !== result.uid) throw authError(device)
      setStorage('mahjong_invite_device_credential', device.deviceCredential)
      setStorage('mahjong_invite_device_uid', result.uid)
      markAuthenticated()
      setUserInfo(device.userInfo, { cover: true })
      emit('uni-id-pages-login-success')
      return { uid: result.uid, userInfo: device.userInfo, profileInitialized: device.profileInitialized === true }
    } catch (error) {
      clear()
      throw error
    }
  }

  return {
    async register({ inviteCode, username, password }) {
      return finish(await idCloud.registerWithSharedInvite({ inviteCode, username, password }))
    },
    async login({ username, password }) {
      return finish(await idCloud.loginUsername({ username, password }))
    },
  }
}

export const passwordAuth = () => createPasswordAuth()
