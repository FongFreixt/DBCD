const { createHash, timingSafeEqual } = require('node:crypto')

const invalid = () => ({ errCode: 'REGISTRATION_INVITE_INVALID', errMsg: '邀请码无效' })
const digest = value => createHash('sha256').update(value).digest('hex')
const first = result => Array.isArray(result?.data) ? result.data[0] || null : result?.data || null

function createRegistrationDb() {
  const db = uniCloud.database()
  const attempts = db.collection('mahjong_invite_attempts')
  return {
    async getGate() { return first(await db.collection('mahjong_registration_invites').doc('main').get()) },
    async reserveUsername(username, at) {
      try { await db.collection('mahjong_username_claims').add({ _id: username, created_at: at }) }
      catch (error) {
        if (/duplicate|exist|已存在|重复/i.test(String(error?.message || error?.errMsg || ''))) {
          throw { errCode: 'uni-id-account-exists', errMsg: '用户名已被使用' }
        }
        throw error
      }
    },
    async releaseUsername(username) { await db.collection('mahjong_username_claims').doc(username).remove() },
    async incrementAttempt({ ipDigest, now, windowMs }) {
      const id = `registration-${ipDigest}`
      const record = first(await attempts.doc(id).get())
      if (!record) {
        try {
          await attempts.add({ _id: id, window_started_at: now, attempt_count: 1, updated_at: now })
          return 1
        } catch (error) {
          if (!/duplicate|exist|已存在/i.test(String(error?.message || ''))) throw error
        }
      }
      if (record && now - Number(record.window_started_at) >= windowMs) {
        await attempts.doc(id).update({ window_started_at: now, attempt_count: 1, updated_at: now })
        return 1
      }
      await attempts.doc(id).update({ attempt_count: db.command.inc(1), updated_at: now })
      return Number(first(await attempts.doc(id).get())?.attempt_count || 0)
    }
  }
}

function createSharedInviteRegistration({
  db,
  preRegisterWithPassword: preRegister,
  postRegister: finishRegister,
  now = Date.now,
  maxAttempts = 100,
  windowMs = 15 * 60 * 1000,
} = {}) {
  return async function registerWithSharedInvite(params = {}) {
    const registrationDb = db || createRegistrationDb()
    const registerUtils = preRegister && finishRegister ? null : require('../../lib/utils/register')
    const code = typeof params.inviteCode === 'string'
      ? params.inviteCode.replace(/[\s-]/g, '').toLowerCase() : ''
    if (!/^[0-9a-f]{32}$/.test(code)) throw invalid()
    const clientIP = this.getUniversalClientInfo().clientIP || 'unknown'
    const count = await registrationDb.incrementAttempt({ ipDigest: digest(clientIP), now: now(), windowMs })
    if (count > maxAttempts) throw { errCode: 'REGISTRATION_TRY_LATER', errMsg: '尝试次数过多，请稍后再试' }
    const gate = await registrationDb.getGate()
    const hash = gate?.code_hash
    if (gate?.enabled !== true || typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash) ||
      !timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(digest(code), 'hex'))) throw invalid()

    this.middleware.validate(params, { username: 'username', password: 'password' })
    if (params.username.length < 3 || params.username.length > 24) {
      throw { errCode: 'uni-id-invalid-username', errMsg: '用户名需为 3–24 个字母、数字、下划线或连字符' }
    }
    const normalizedUsername = params.username.toLowerCase()
    await registrationDb.reserveUsername(normalizedUsername, now())
    try {
      const { user, extraData } = await (preRegister || registerUtils.preRegisterWithPassword).call(this, { user: { username: normalizedUsername }, password: params.password })
      return await (finishRegister || registerUtils.postRegister).call(this, { user, extraData: { ...extraData, status: 0, mahjong_account: true, profile_initialized: false } })
    } catch (error) {
      await registrationDb.releaseUsername(normalizedUsername)
      throw error
    }
  }
}

module.exports = { createSharedInviteRegistration, registerWithSharedInvite: createSharedInviteRegistration() }
