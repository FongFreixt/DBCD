import { createHash, randomBytes as secureRandomBytes } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export function writeSharedInvite({ outputDirectory, randomBytes = secureRandomBytes, now = Date.now } = {}) {
  const code = randomBytes(16).toString('hex').toUpperCase()
  if (!/^[0-9A-F]{32}$/.test(code)) throw new Error('随机数生成器未返回 16 字节')
  const directory = path.resolve(outputDirectory || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.local-invites', `shared-${new Date().toISOString().replace(/[:.]/g, '-')}`))
  fs.mkdirSync(directory, { recursive: true })
  const record = [{
    _id: 'main', code_hash: createHash('sha256').update(code.toLowerCase()).digest('hex'),
    enabled: true, created_at: now(), updated_at: now(),
  }]
  fs.writeFileSync(path.join(directory, 'shared-invite.txt'), `${code}\n`, { flag: 'wx', mode: 0o600 })
  fs.writeFileSync(path.join(directory, 'mahjong_registration_invites.init_data.json'), `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
  return { directory }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = writeSharedInvite()
    console.log(`已生成一个共用邀请码，明文仅保存在 ${path.join(result.directory, 'shared-invite.txt')}`)
    console.log('只将同目录的 mahjong_registration_invites.init_data.json 导入云数据库，不要上传 shared-invite.txt。')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
