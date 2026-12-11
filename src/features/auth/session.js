export const AUTH_CHANGED_EVENT = 'auth:changed'

export function hasValidToken(token, tokenExpired, now = Date.now) {
  const timestamp = typeof now === 'function' ? now() : now
  return typeof token === 'string' && token.trim().length > 0 &&
    Number.isFinite(Number(tokenExpired)) && Number(tokenExpired) > Number(timestamp)
}

const defaultGetStorage = key => uni.getStorageSync(key)
const defaultRemoveStorage = key => uni.removeStorageSync(key)

export function getAuthSession({
  getStorage = defaultGetStorage,
  getCurrentUserInfo = () => typeof uniCloud !== 'undefined' && typeof uniCloud.getCurrentUserInfo === 'function'
    ? uniCloud.getCurrentUserInfo() : null,
  now = Date.now,
} = {}) {
  const authenticated = hasValidToken(getStorage('uni_id_token'), getStorage('uni_id_token_expired'), now)
  const storedUserInfo = authenticated ? getStorage('uni-id-pages-userInfo') : null
  let userInfo = storedUserInfo && typeof storedUserInfo === 'object' && !Array.isArray(storedUserInfo)
    ? storedUserInfo : {}
  let tokenUserInfo
  if (authenticated) {
    try { tokenUserInfo = getCurrentUserInfo() } catch { tokenUserInfo = null }
  }
  const tokenUid = typeof tokenUserInfo?.uid === 'string' ? tokenUserInfo.uid : ''
  const uid = tokenUid || (typeof userInfo._id === 'string' ? userInfo._id : '')
  if (tokenUid && userInfo._id && userInfo._id !== tokenUid) userInfo = {}
  return { authenticated, uid, userInfo }
}

export function clearAuthSession({ removeStorage = defaultRemoveStorage, emit,
  preserveInviteCredential = false } = {}) {
  const keys = ['uni_id_token', 'uni_id_token_expired', 'uni-id-pages-userInfo', 'mahjong-current-game', 'mahjong-current-room']
  if (!preserveInviteCredential) keys.push('mahjong_invite_device_credential', 'mahjong_invite_device_uid')
  for (const key of keys) {
    removeStorage(key)
  }
  if (typeof emit === 'function') emit(AUTH_CHANGED_EVENT)
}
