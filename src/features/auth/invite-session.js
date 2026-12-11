export const INVITE_CREDENTIAL_KEY = 'mahjong_invite_device_credential'
export const INVITE_DEVICE_UID_KEY = 'mahjong_invite_device_uid'

function validResult(result) {
  return result?.errCode === 0 && typeof result.uid === 'string' && result.uid &&
    typeof result.newToken?.token === 'string' && Number.isFinite(result.newToken?.tokenExpired) &&
    result.userInfo?._id === result.uid
}

const defaultGetStorage = key => uni.getStorageSync(key)
const defaultSetStorage = (key, value) => uni.setStorageSync(key, value)
const defaultRemoveStorage = key => uni.removeStorageSync(key)
const defaultSetUserInfo = userInfo => uni.setStorageSync('uni-id-pages-userInfo', userInfo)
const defaultEmit = event => uni.$emit(event)

export function createInviteSession({
  authCloud,
  getStorage = defaultGetStorage,
  setStorage = defaultSetStorage,
  removeStorage = defaultRemoveStorage,
  setUserInfo = defaultSetUserInfo,
  emit = defaultEmit,
  logoutUniId = async () => {},
} = {}) {
  const cloud = () => authCloud || uniCloud.importObject('mahjong-auth')
  let status = getStorage(INVITE_CREDENTIAL_KEY) ? 'restoring' : 'login-required'
  let inflight = null
  let loggingOut = false

  function clearShortSession() {
    for (const key of ['uni_id_token', 'uni_id_token_expired', 'uni-id-pages-userInfo']) removeStorage(key)
  }

  function clearAll() {
    clearShortSession()
    removeStorage(INVITE_CREDENTIAL_KEY)
    removeStorage(INVITE_DEVICE_UID_KEY)
    removeStorage('mahjong-current-game')
    removeStorage('mahjong-current-room')
    status = 'login-required'
    emit('auth:changed')
  }

  function restore() {
    if (inflight) return inflight
    const credential = getStorage(INVITE_CREDENTIAL_KEY)
    if (typeof credential !== 'string' || !credential) {
      status = 'login-required'
      return Promise.resolve({ status })
    }
    status = 'restoring'
    clearShortSession()
    inflight = (async () => {
      try {
        const result = await cloud().restoreInviteSession({ credential })
        if (result?.errCode === 'INVITE_SESSION_INVALID' || result?.code === 'INVITE_SESSION_INVALID') {
          clearAll()
          return { status }
        }
        if (!validResult(result)) {
          status = 'offline'
          return { status }
        }
        setStorage('uni_id_token', result.newToken.token)
        setStorage('uni_id_token_expired', result.newToken.tokenExpired)
        setStorage(INVITE_DEVICE_UID_KEY, result.uid)
        setUserInfo(result.userInfo, { cover: true })
        status = 'authenticated'
        emit('uni-id-pages-login-success')
        return { status, uid: result.uid, profileInitialized: result.profileInitialized === true }
      } catch (error) {
        if (error?.code === 'INVITE_SESSION_INVALID' || error?.errCode === 'INVITE_SESSION_INVALID') {
          clearAll()
          return { status }
        }
        status = 'offline'
        return { status }
      } finally {
        inflight = null
      }
    })()
    return inflight
  }

  async function logout() {
    if (loggingOut) return
    loggingOut = true
    const credential = getStorage(INVITE_CREDENTIAL_KEY)
    try {
      if (typeof credential === 'string' && credential) {
        try { await cloud().revokeInviteSession({ credential }) } catch { /* offline logout clears locally */ }
      }
      await logoutUniId()
    } finally {
      clearAll()
      loggingOut = false
    }
  }

  return { restore, logout, markAuthenticated: () => { status = 'authenticated' }, state: () => status,
    hasCredential: () => Boolean(getStorage(INVITE_CREDENTIAL_KEY)) }
}

let singleton
export function configureInviteSession(options) {
  singleton = createInviteSession(options)
  return singleton
}
export function getInviteSession(options) {
  if (!singleton) singleton = createInviteSession(options)
  return singleton
}
