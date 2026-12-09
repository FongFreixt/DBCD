const { createHash } = require('node:crypto')

function authError(code, message) {
  return Object.assign(new Error(message), { code })
}

function createRestoreInviteSession({
  db, deviceSessions, uniIdCommon, clientInfo = {}, now = Date.now,
  maxAttempts = 60, windowMs = 15 * 60 * 1000,
}) {
  return async function restoreInviteSession(input) {
    const currentTime = now()
    // Keep restore attempts isolated from loginWithInvite so shared Wi-Fi households
    // reopening the app do not exhaust the invite-code brute-force budget.
    const ipDigest = `restore-${createHash('sha256').update(clientInfo.clientIP || 'unknown').digest('hex')}`
    const attempts = await db.incrementInviteAttempt({ ipDigest, now: currentTime, windowMs })
    if (attempts > maxAttempts) throw authError('INVITE_TRY_LATER', '尝试次数过多，请稍后再试')
    const { uid } = await deviceSessions.verify(input?.credential)
    const invite = await db.findInviteByUidAnyStatus(uid)
    const user = await db.findUser(uid)
    if (!user || user._id !== uid || user.status !== 0 ||
      (invite ? invite.enabled !== true : user.mahjong_account !== true)) {
      throw authError('INVITE_SESSION_INVALID', '登录状态无效，请重新登录')
    }
    const result = await uniIdCommon.createInstance({ clientInfo }).createToken({ uid })
    if (result?.errCode || typeof result?.token !== 'string' || !Number.isFinite(result.tokenExpired)) {
      throw authError('INVITE_LOGIN_FAILED', '登录暂不可用，请稍后重试')
    }
    return {
      errCode: 0, uid,
      newToken: { token: result.token, tokenExpired: result.tokenExpired },
      userInfo: { _id: uid, nickname: user.nickname || invite?.display_name || '', username: user.username || '',
        ...(user.avatar_file?.url ? { avatar_file: user.avatar_file } : {}) },
      profileInitialized: invite ? invite.profile_initialized === true : user.profile_initialized === true,
    }
  }
}

function createRevokeInviteSession({ deviceSessions }) {
  return async function revokeInviteSession(input) {
    try { await deviceSessions.revoke(input?.credential) }
    catch (error) { if (error?.code !== 'INVITE_SESSION_INVALID') throw error }
    return { errCode: 0 }
  }
}

module.exports = { createRestoreInviteSession, createRevokeInviteSession }
