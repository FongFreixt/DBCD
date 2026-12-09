import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'

const sourceUrl = new URL('../../uniCloud-alipay/cloudfunctions/mahjong-game/index.obj.js', import.meta.url)
const source = readFileSync(sourceUrl, 'utf8')
const sourceRequire = createRequire(sourceUrl)

// Only substitute the cloud-hosted identity service; execute the actual lifecycle hooks.
function loadCloud(checkToken = vi.fn().mockResolvedValue({ errCode: 0, uid: 'verified-user' }), invite = null) {
  const createInstance = vi.fn(() => ({ checkToken }))
  const database = vi.fn(() => ({ collection: name => ({ doc: uid => ({ get: async () => ({
    data: name === 'mahjong_invites' ? (invite ? [{ ...invite, uid }] : []) : [{ _id: uid, status: 0 }],
  }) }) }) }))
  const module = { exports: {} }
  runInNewContext(source, {
    module,
    uniCloud: { database },
    require: name => name === 'uni-id-common' ? { createInstance } : sourceRequire(name)
  }, { filename: fileURLToPath(sourceUrl) })
  return { cloud: module.exports, checkToken, createInstance, database }
}

function requestContext(token = 'signed-token') {
  const clientInfo = { appId: '__UNI__TEST', uniPlatform: 'app', locale: 'zh-Hans' }
  return { getUniIdToken: () => token, getClientInfo: () => clientInfo }
}

describe('Alipay mahjong-game identity lifecycle', () => {
  it('rejects an old valid token immediately after its invite is disabled', async () => {
    const { cloud } = loadCloud(undefined, { enabled: false })
    await expect(cloud._before.call(requestContext())).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  it('keeps phone accounts without an invite eligible', async () => {
    const { cloud } = loadCloud(undefined, null)
    await expect(cloud._before.call(requestContext())).resolves.toBeUndefined()
  })
  it.each(['', null, undefined, { uid: 'forged-user' }])('rejects absent or non-string tokens (%j)', async token => {
    const { cloud, checkToken } = loadCloud()
    const context = requestContext()
    context.getUniIdToken = () => token
    context.uid = 'previous-user'
    await expect(cloud._before.call(context)).rejects.toMatchObject({
      code: 'UNAUTHORIZED', errCode: 'uni-id-token-not-exist', errMsg: expect.any(String)
    })
    expect(context.uid).toBeUndefined()
    expect(checkToken).not.toHaveBeenCalled()
  })

  it('uses only the UID returned by token verification with this request clientInfo', async () => {
    const { cloud, createInstance, checkToken } = loadCloud()
    const context = { ...requestContext(), uid: 'forged-user' }
    await cloud._before.call(context)
    expect(context.uid).toBe('verified-user')
    expect(createInstance).toHaveBeenCalledWith({ clientInfo: context.getClientInfo() })
    expect(checkToken).toHaveBeenCalledWith('signed-token')
  })

  it('preserves Uni-ID expiration errors in the cloud response protocol', async () => {
    const { cloud } = loadCloud(vi.fn().mockResolvedValue({
      errCode: 'uni-id-token-expired', errMsg: '登录已过期', uid: 'untrusted-user'
    }))
    const context = requestContext()
    const failure = await cloud._before.call(context).catch(error => error)
    expect(failure).toMatchObject({ code: 'uni-id-token-expired', errCode: 'uni-id-token-expired' })
    expect(context.uid).toBeUndefined()
    expect(cloud._after.call(context, failure)).toMatchObject({
      errCode: 'uni-id-token-expired', errMsg: '登录已过期', code: 'uni-id-token-expired'
    })
  })

  it.each([undefined, '', '   ', 42, { uid: 'forged-user' }])('rejects malformed verified UIDs (%j)', async uid => {
    const { cloud } = loadCloud(vi.fn().mockResolvedValue({ errCode: 0, uid }))
    const context = requestContext()
    await expect(cloud._before.call(context)).rejects.toMatchObject({
      code: 'UNAUTHORIZED', errCode: 'uni-id-check-token-failed'
    })
    expect(context.uid).toBeUndefined()
  })

  it('returns refreshed token metadata for automatic client storage updates', async () => {
    const { cloud } = loadCloud(vi.fn().mockResolvedValue({
      errCode: 0, uid: 'verified-user', token: 'renewed-token', tokenExpired: 1900000000000
    }))
    const context = requestContext()
    await cloud._before.call(context)
    const result = { ok: true, data: { _id: 'game-1' } }
    expect(cloud._after.call(context, null, result)).toEqual({
      ...result, newToken: { token: 'renewed-token', tokenExpired: 1900000000000 }
    })
  })

  it('does not reuse renewal metadata across requests', async () => {
    const { cloud } = loadCloud()
    const context = { ...requestContext(), newToken: { token: 'old-token', tokenExpired: 1 } }
    await cloud._before.call(context)
    const result = { ok: true, data: {} }
    expect(cloud._after.call(context, null, result)).toEqual(result)
    expect(context.newToken).toBeUndefined()
  })

  it('does not disguise missing config or database failures as a login problem', async () => {
    const failure = new Error('Identity configuration unavailable')
    const { cloud } = loadCloud(vi.fn().mockRejectedValue(failure))
    const context = requestContext()
    await expect(cloud._before.call(context)).rejects.toBe(failure)
    expect(() => cloud._after.call(context, failure)).toThrow(failure)
    expect(failure).not.toHaveProperty('errCode', 'AUTH_REQUIRED')
    expect(context.uid).toBeUndefined()
  })
})
