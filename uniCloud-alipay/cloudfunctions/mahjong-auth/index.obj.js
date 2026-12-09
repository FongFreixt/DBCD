const { createInviteLogin } = require('./lib/invite-login')
const { createCompleteProfile } = require('./lib/invite-profile')
const { createDeviceSessions } = require('./lib/device-sessions')
const { createRestoreInviteSession, createRevokeInviteSession } = require('./lib/invite-session-auth')
const { createInviteAccess } = require('./lib/invite-access')
const { createStartAccountSession } = require('./lib/account-session')
const { normalizeAvatarFile } = require('./lib/avatar-profile')

function createInviteDb() {
  const db = uniCloud.database()
  const command = db.command
  const first = result => Array.isArray(result?.data) ? result.data[0] ?? null : result?.data ?? null

  return {
    async findInviteByHash(codeHash) {
      const result = await db.collection('mahjong_invites')
        .where({ code_hash: codeHash, enabled: true })
        .limit(1)
        .get()
      return first(result)
    },
    async findUser(uid) {
      const result = await db.collection('uni-id-users').doc(uid).get()
      return first(result)
    },
    async findInviteByUid(uid) {
      const result = await db.collection('mahjong_invites').where({ uid, enabled: true }).limit(1).get()
      return first(result)
    },
    async findInviteByUidAnyStatus(uid) {
      return first(await db.collection('mahjong_invites').doc(uid).get())
    },
    async updateUserNickname(uid, nickname) {
      await db.collection('uni-id-users').doc(uid).update({ nickname })
    },
    async markProfileInitialized(uid) {
      await db.collection('mahjong_invites').where({ uid, enabled: true }).update({ profile_initialized: true, updated_at: Date.now() })
    },
    async updateAccountProfile(uid, nickname) {
      await db.collection('uni-id-users').doc(uid).update({ nickname, profile_initialized: true })
    },
    async updateUserAvatar(uid, avatarFile) {
      await db.collection('uni-id-users').doc(uid).update({ avatar_file: avatarFile })
    },
    async insertDeviceSession(record) {
      await db.collection('mahjong_device_sessions').add(record)
    },
    async findDeviceSession(selector) {
      return first(await db.collection('mahjong_device_sessions').doc(selector).get())
    },
    async touchDeviceSession(selector, at) {
      await db.collection('mahjong_device_sessions').doc(selector).update({ last_used_at: at })
    },
    async revokeDeviceSession(selector, at) {
      await db.collection('mahjong_device_sessions').doc(selector).update({ revoked_at: at })
    },
    async revokeDeviceSessionsByUid(uid, at) {
      await db.collection('mahjong_device_sessions').where({ uid }).update({ revoked_at: at })
    },
    async incrementInviteAttempt({ ipDigest, now, windowMs }) {
      const collection = db.collection('mahjong_invite_attempts')
      const record = first(await collection.doc(ipDigest).get())
      if (!record) {
        try {
          await collection.add({
            _id: ipDigest,
            window_started_at: now,
            attempt_count: 1,
            updated_at: now
          })
          return 1
        } catch (error) {
          // A concurrent first request may have created this fixed per-IP record.
          if (!/duplicate|exist|已存在/i.test(String(error?.message || ''))) throw error
          await collection.doc(ipDigest).update({ attempt_count: command.inc(1), updated_at: now })
          return Number(first(await collection.doc(ipDigest).get())?.attempt_count || 0)
        }
      }

      if (now - Number(record.window_started_at) >= windowMs) {
        await collection.doc(ipDigest).update({
          window_started_at: now,
          attempt_count: 1,
          updated_at: now
        })
        return 1
      }

      await collection.doc(ipDigest).update({ attempt_count: command.inc(1), updated_at: now })
      return Number(first(await collection.doc(ipDigest).get())?.attempt_count || 0)
    }
  }
}

module.exports = {
  async startAccountSession() {
    const db = createInviteDb()
    return createStartAccountSession({
      db, deviceSessions: createDeviceSessions({ db }),
      uniIdCommon: require('uni-id-common'), token: this.getUniIdToken(), clientInfo: this.getClientInfo(),
    })()
  },
  async loginWithInvite(input) {
    const clientInfo = this.getClientInfo()
    const db = createInviteDb()
    const login = createInviteLogin({
      db,
      deviceSessions: createDeviceSessions({ db }),
      uniIdCommon: require('uni-id-common'),
      clientInfo
    })
    return login(input)
  },
  async restoreInviteSession(input) {
    const db = createInviteDb()
    return createRestoreInviteSession({
      db, deviceSessions: createDeviceSessions({ db }),
      uniIdCommon: require('uni-id-common'), clientInfo: this.getClientInfo(),
    })(input)
  },
  async revokeInviteSession(input) {
    const db = createInviteDb()
    return createRevokeInviteSession({ deviceSessions: createDeviceSessions({ db }) })(input)
  },
  async completeProfile(input) {
    const token = this.getUniIdToken()
    if (typeof token !== 'string' || !token.trim()) throw Object.assign(new Error('请先登录'), { code: 'UNAUTHORIZED' })
    const checked = await require('uni-id-common').createInstance({ clientInfo: this.getClientInfo() }).checkToken(token)
    if (checked?.errCode || typeof checked?.uid !== 'string' || !checked.uid) {
      throw Object.assign(new Error('登录状态无效'), { code: 'UNAUTHORIZED' })
    }
    const db = createInviteDb()
    await createInviteAccess({ db }).assertAllowed(checked.uid)
    const response = await createCompleteProfile({ db, uid: checked.uid })(input)
    if (typeof checked.token === 'string' && checked.token && Number.isFinite(checked.tokenExpired)) {
      return { ...response, newToken: { token: checked.token, tokenExpired: checked.tokenExpired } }
    }
    return response
  },
  async updateAvatar(input) {
    const token = this.getUniIdToken()
    if (typeof token !== 'string' || !token.trim()) throw Object.assign(new Error('请先登录'), { code: 'UNAUTHORIZED' })
    const checked = await require('uni-id-common').createInstance({ clientInfo: this.getClientInfo() }).checkToken(token)
    if (checked?.errCode || typeof checked?.uid !== 'string' || !checked.uid) {
      throw Object.assign(new Error('登录状态无效'), { code: 'UNAUTHORIZED' })
    }
    const db = createInviteDb()
    await createInviteAccess({ db }).assertAllowed(checked.uid)
    const user = await db.findUser(checked.uid)
    if (!user || user.status !== 0) throw Object.assign(new Error('登录状态无效'), { code: 'UNAUTHORIZED' })
    const avatarFile = normalizeAvatarFile(input?.avatarFile, checked.uid)
    await db.updateUserAvatar(checked.uid, avatarFile)
    const response = { errCode: 0, avatarFile }
    if (typeof checked.token === 'string' && checked.token && Number.isFinite(checked.tokenExpired)) {
      return { ...response, newToken: { token: checked.token, tokenExpired: checked.tokenExpired } }
    }
    return response
  },
  async revokeAllDeviceSessions() {
    const token = this.getUniIdToken()
    if (typeof token !== 'string' || !token.trim()) throw Object.assign(new Error('请先登录'), { code: 'UNAUTHORIZED' })
    const checked = await require('uni-id-common').createInstance({ clientInfo: this.getClientInfo() }).checkToken(token)
    if (checked?.errCode || typeof checked?.uid !== 'string' || !checked.uid) {
      throw Object.assign(new Error('登录状态无效'), { code: 'UNAUTHORIZED' })
    }
    const db = createInviteDb()
    await createInviteAccess({ db }).assertAllowed(checked.uid)
    await createDeviceSessions({ db }).revokeAll(checked.uid)
    const response = { errCode: 0 }
    if (typeof checked.token === 'string' && checked.token && Number.isFinite(checked.tokenExpired)) {
      return { ...response, newToken: { token: checked.token, tokenExpired: checked.tokenExpired } }
    }
    return response
  },
  _after(error, result) {
    if (!error) return result
    if (['INVITE_INVALID', 'INVITE_TRY_LATER', 'INVITE_LOGIN_FAILED', 'INVITE_SESSION_INVALID', 'UNAUTHORIZED', 'INVALID_NICKNAME', 'INVALID_AVATAR', 'INVITE_ACCOUNT_REQUIRED'].includes(error.code)) {
      return { errCode: error.code, errMsg: error.message, code: error.code }
    }
    console.error('[mahjong-auth]', error)
    throw error
  }
}

Object.defineProperty(module.exports, 'createInviteDb', { value: createInviteDb })
