import { describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { createDeviceSessions } from '../../uniCloud-alipay/cloudfunctions/mahjong-auth/lib/device-sessions.js'

function fixture() {
  const records = new Map()
  const db = {
    insertDeviceSession: vi.fn(async record => { records.set(record._id, record) }),
    findDeviceSession: vi.fn(async selector => records.get(selector) || null),
    touchDeviceSession: vi.fn(async (selector, at) => { records.get(selector).last_used_at = at }),
    revokeDeviceSession: vi.fn(async (selector, at) => { records.get(selector).revoked_at = at }),
    revokeDeviceSessionsByUid: vi.fn(async (uid, at) => {
      for (const record of records.values()) if (record.uid === uid) record.revoked_at = at
    }),
  }
  let randomValue = 7
  const service = createDeviceSessions({ db, now: () => 100, randomBytes: size => Buffer.alloc(size, randomValue++) })
  return { db, records, service }
}

describe('invite device sessions', () => {
  it('stores only a secret digest and verifies the credential', async () => {
    const { service, records } = fixture()
    const credential = await service.issue('u1')
    expect(credential).toMatch(/^[a-f0-9]{64}\.[a-f0-9]{64}$/)
    const [selector, secret] = credential.split('.')
    expect(records.get(selector)).toMatchObject({
      uid: 'u1', secret_hash: createHash('sha256').update(secret).digest('hex'),
      created_at: 100, last_used_at: 100,
    })
    expect(JSON.stringify(records.get(selector))).not.toContain(secret)
    await expect(service.verify(credential)).resolves.toEqual({ uid: 'u1' })
  })

  it('returns the same rejection for malformed, unknown and wrong secrets', async () => {
    const { service } = fixture()
    const credential = await service.issue('u1')
    for (const candidate of ['', 'bad', `${'a'.repeat(64)}.${'b'.repeat(64)}`, `${credential.slice(0, -1)}0`]) {
      await expect(service.verify(candidate)).rejects.toMatchObject({ code: 'INVITE_SESSION_INVALID' })
    }
  })

  it('revokes one device without revoking the other', async () => {
    let value = 1
    const { db, records } = fixture()
    const service = createDeviceSessions({ db, now: () => 300, randomBytes: size => Buffer.alloc(size, value++) })
    const first = await service.issue('u1')
    const second = await service.issue('u1')
    await service.revoke(first)
    await expect(service.verify(first)).rejects.toMatchObject({ code: 'INVITE_SESSION_INVALID' })
    await expect(service.verify(second)).resolves.toEqual({ uid: 'u1' })
    expect(records.get(first.split('.')[0]).revoked_at).toBe(300)
  })

  it('revokes all sessions for one uid and rejects expired device credentials', async () => {
    const { service, db } = fixture()
    const credential = await service.issue('u1')
    await service.revokeAll('u1')
    expect(db.revokeDeviceSessionsByUid).toHaveBeenCalledWith('u1', 100)
    await expect(service.verify(credential)).rejects.toMatchObject({ code: 'INVITE_SESSION_INVALID' })

    let now = 1000
    let seq = 10
    const expiring = createDeviceSessions({ db, now: () => now, ttlMs: 5000, randomBytes: size => Buffer.alloc(size, seq++) })
    const fresh = await expiring.issue('u2')
    await expect(expiring.verify(fresh)).resolves.toEqual({ uid: 'u2' })
    now = 6000
    await expect(expiring.verify(fresh)).rejects.toMatchObject({ code: 'INVITE_SESSION_INVALID' })
  })
})
