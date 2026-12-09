function failure(code, message) { return Object.assign(new Error(message), { code }) }

function normalizeNickname(value) {
  if (typeof value !== 'string') return ''
  return value.trim().replace(/\s+/g, ' ')
}

function createCompleteProfile({ db, uid }) {
  return async function completeProfile(input) {
    if (typeof uid !== 'string' || !uid) throw failure('UNAUTHORIZED', '请先登录')
    const nickname = normalizeNickname(input?.nickname)
    if (nickname.length < 2 || nickname.length > 20 || /[<>\u0000-\u001f]/.test(nickname)) {
      throw failure('INVALID_NICKNAME', '名称需为 2–20 个字符')
    }
    const invite = await db.findInviteByUid(uid)
    if (invite && invite.enabled !== true) throw failure('INVITE_ACCOUNT_REQUIRED', '当前账号不是有效的邀请码账号')
    const user = await db.findUser(uid)
    if (!user || user._id !== uid || user.status !== 0) {
      if (!invite) throw failure('INVITE_ACCOUNT_REQUIRED', '当前账号不是有效的邀请码账号')
      throw failure('UNAUTHORIZED', '登录状态无效')
    }
    if (!invite && user.mahjong_account !== true) throw failure('INVITE_ACCOUNT_REQUIRED', '当前账号不是有效的邀请码账号')
    if (invite) {
      await db.updateUserNickname(uid, nickname)
      await db.markProfileInitialized(uid)
    } else {
      await db.updateAccountProfile(uid, nickname)
    }
    return { errCode: 0, userInfo: { _id: uid, nickname }, profileInitialized: true }
  }
}

module.exports = { createCompleteProfile, normalizeNickname }
