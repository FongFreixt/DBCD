const { createHash, randomBytes: secureRandomBytes, timingSafeEqual } = require('node:crypto')

const CREDENTIAL_PATTERN = /^([a-f0-9]{64})\.([a-f0-9]{64})$/

function invalidSession() {
  return Object.assign(new Error('登录状态无效，请重新登录'), { code: 'INVITE_SESSION_INVALID' })
}

function digest(secret) {
  return createHash('sha256').update(secret).digest('hex')
}

const DEFAULT_TTL_MS = 90 * 24 * 60 * 60 * 1000

function createDeviceSessions({ db, now = Date.now, randomBytes = secureRandomBytes, ttlMs = DEFAULT_TTL_MS }) {
  async function issue(uid) {
    if (typeof uid !== 'string' || !uid) throw invalidSession()
    const selector = randomBytes(32).toString('hex')
    const secret = randomBytes(32).toString('hex')
    const at = now()
    await db.insertDeviceSession({
      _id: selector, uid, secret_hash: digest(secret),
      created_at: at, last_used_at: at, expires_at: at + ttlMs,
    })
    return `${selector}.${secret}`
  }

  async function verify(credential) {
    const match = typeof credential === 'string' ? CREDENTIAL_PATTERN.exec(credential) : null
    if (!match) throw invalidSession()
    const [, selector, secret] = match
    const record = await db.findDeviceSession(selector)
    const expected = record?.secret_hash
    if (!record || record.revoked_at != null ||
      (Number.isFinite(record.expires_at) && now() >= record.expires_at) ||
      typeof record.uid !== 'string' ||
      typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected)) throw invalidSession()
    const actual = digest(secret)
    if (!timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(actual, 'hex'))) throw invalidSession()
    await db.touchDeviceSession(selector, now())
    return { uid: record.uid }
  }

  async function revoke(credential) {
    const { uid } = await verify(credential)
    const selector = credential.split('.')[0]
    await db.revokeDeviceSession(selector, now())
    return { uid }
  }

  async function revokeAll(uid) {
    if (typeof uid !== 'string' || !uid) throw invalidSession()
    await db.revokeDeviceSessionsByUid(uid, now())
  }

  return { issue, verify, revoke, revokeAll }
}

module.exports = { createDeviceSessions }
