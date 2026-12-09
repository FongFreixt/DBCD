const { createHash } = require('node:crypto')

const INVALID_CODE = '邀请码无效，请核对后重试'
const INVALID = Object.freeze({ code: 'INVITE_INVALID', message: INVALID_CODE })

function authError(code, message) {
  return Object.assign(new Error(message), { code })
}

function normalizeInviteCode(value) {
  if (typeof value !== 'string' || value.length > 128) return ''
  return value.replace(/[\s-]/g, '').toUpperCase()
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

function createInviteLogin({
  db,
  deviceSessions,
  uniIdCommon,
  clientInfo = {},
  now = Date.now,
  maxAttempts = 10,
  windowMs = 15 * 60 * 1000
}) {
  return async function loginWithInvite(input) {
    const code = normalizeInviteCode(input?.code)
    if (!/^[0-9A-F]{32}$/.test(code)) throw authError(INVALID.code, INVALID.message)

    const currentTime = now()
    const ipDigest = sha256(typeof clientInfo.clientIP === 'string' && clientInfo.clientIP
      ? clientInfo.clientIP
      : 'unknown')
    const attempts = await db.incrementInviteAttempt({ ipDigest, now: currentTime, windowMs })
    if (attempts > maxAttempts) {
      throw authError('INVITE_TRY_LATER', '尝试次数过多，请稍后再试')
    }

    const invite = await db.findInviteByHash(sha256(code.toLowerCase()))
    if (!invite || invite.enabled !== true || typeof invite.uid !== 'string' || !invite.uid) {
      throw authError(INVALID.code, INVALID.message)
    }

    const user = await db.findUser(invite.uid)
    if (!user || user._id !== invite.uid || user.status !== 0) {
      throw authError(INVALID.code, INVALID.message)
    }

    const result = await uniIdCommon.createInstance({ clientInfo }).createToken({ uid: invite.uid })
    if (result?.errCode || typeof result?.token !== 'string' || !Number.isFinite(result.tokenExpired)) {
      throw authError('INVITE_LOGIN_FAILED', '登录暂不可用，请稍后重试')
    }
    const deviceCredential = await deviceSessions.issue(invite.uid)

    return {
      errCode: 0,
      uid: invite.uid,
      newToken: { token: result.token, tokenExpired: result.tokenExpired },
      userInfo: { _id: user._id, nickname: user.nickname || invite.display_name || '',
        ...(user.avatar_file?.url ? { avatar_file: user.avatar_file } : {}) },
      profileInitialized: invite.profile_initialized === true,
      deviceCredential,
    }
  }
}

module.exports = { createInviteLogin, normalizeInviteCode }
