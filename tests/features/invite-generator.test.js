import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { generateInviteBatch, writeInviteBatch } from '../../scripts/generate-invites.mjs'

function fixedRandomBytes() {
  let value = 1
  return size => Buffer.alloc(size, value++)
}

describe('invite code generator', () => {
  it('generates a distinct long-term code and UID for each named invite', () => {
    const batch = generateInviteBatch({
      count: 2, names: ['甲', '乙'], randomBytes: fixedRandomBytes(),
      randomUUID: (() => { let id = 0; return () => `uid-${++id}` })(),
      now: () => 1700000000000,
    })

    expect(batch.issuedCodes).toHaveLength(2)
    expect(batch.issuedCodes[0].code).toMatch(/^[A-F0-9]{32}$/)
    expect(batch.issuedCodes[0].code).not.toBe(batch.issuedCodes[1].code)
    expect(batch.invites.map(item => item.uid)).toEqual(['uid-1', 'uid-2'])
    expect(batch.users.map(item => item.nickname)).toEqual(['甲', '乙'])
  })

  it('stores only the normalized SHA-256 digest in invite records', () => {
    const batch = generateInviteBatch({ count: 1, names: ['东家'], randomBytes: fixedRandomBytes(), randomUUID: () => 'uid-1' })
    const issued = batch.issuedCodes[0].code

    expect(batch.invites[0].code_hash).toBe(createHash('sha256').update(issued.toLowerCase()).digest('hex'))
    expect(JSON.stringify({ users: batch.users, invites: batch.invites })).not.toContain(issued)
    expect(batch.invites[0]).not.toHaveProperty('code')
  })

  it('can rotate a code for an existing UID without generating or reseeding a new user', () => {
    const batch = generateInviteBatch({ count: 1, names: ['东家'], uids: ['existing-uid'], randomBytes: fixedRandomBytes() })
    expect(batch.users).toEqual([])
    expect(batch.invites[0]._id).toBe('existing-uid')
    expect(batch.invites[0].uid).toBe('existing-uid')
    expect(batch.issuedCodes).toHaveLength(1)
  })

  it('rejects missing names, duplicate names, and invalid counts', () => {
    expect(() => generateInviteBatch({ count: 1, names: [] })).toThrow()
    expect(() => generateInviteBatch({ count: 2, names: ['同名', '同名'] })).toThrow()
    expect(() => generateInviteBatch({ count: 0, names: [] })).toThrow()
  })

  it('writes plaintext codes separately from importable hashed seeds', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'mahjong-invite-test-'))
    try {
      writeInviteBatch({ names: ['东家'], outputDirectory: directory,
        randomBytes: fixedRandomBytes(), randomUUID: () => 'uid-1', now: () => 1700000000000 })
      const issued = readFileSync(path.join(directory, 'issued-codes.txt'), 'utf8')
      const users = readFileSync(path.join(directory, 'uni-id-users.init_data.json'), 'utf8')
      const invites = readFileSync(path.join(directory, 'mahjong_invites.init_data.json'), 'utf8')
      const code = issued.trim().split('\t')[1]

      expect(code).toMatch(/^[A-F0-9]{32}$/)
      expect(users).not.toContain(code)
      expect(invites).not.toContain(code)
      expect(JSON.parse(invites)[0].code_hash).toBe(createHash('sha256').update(code.toLowerCase()).digest('hex'))
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
