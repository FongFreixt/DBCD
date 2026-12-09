import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { writeSharedInvite } from '../../scripts/generate-shared-invite.mjs'

describe('shared invite generator', () => {
  it('writes exactly one plaintext code locally and one hash-only import record', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'mahjong-shared-invite-'))
    const result = writeSharedInvite({ outputDirectory: directory, randomBytes: () => Buffer.alloc(16, 0xab), now: () => 1234 })
    expect(result.directory).toBe(directory)
    expect(readdirSync(directory).sort()).toEqual(['mahjong_registration_invites.init_data.json', 'shared-invite.txt'])
    const code = readFileSync(path.join(directory, 'shared-invite.txt'), 'utf8').trim()
    expect(code).toBe('AB'.repeat(16))
    const [record] = JSON.parse(readFileSync(path.join(directory, 'mahjong_registration_invites.init_data.json'), 'utf8'))
    expect(record).toEqual({ _id: 'main', code_hash: createHash('sha256').update(code.toLowerCase()).digest('hex'), enabled: true, created_at: 1234, updated_at: 1234 })
    expect(JSON.stringify(record)).not.toContain(code)
  })
})
