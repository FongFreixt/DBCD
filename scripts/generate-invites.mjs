import { createHash, randomBytes as secureRandomBytes, randomUUID as secureRandomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export function normalizeInviteCode(code) {
  if (typeof code !== 'string') return ''
  return code.replace(/[\s-]/g, '').toLowerCase()
}

export function hashInviteCode(code) {
  const normalized = normalizeInviteCode(code)
  if (!/^[a-f0-9]{32}$/.test(normalized)) throw new TypeError('邀请码格式不正确。')
  return createHash('sha256').update(normalized).digest('hex')
}

export function generateInviteBatch({ count, names, randomBytes = secureRandomBytes,
  randomUUID = secureRandomUUID, now = Date.now, uids } = {}) {
  if (!Number.isInteger(count) || count < 1 || count > 200) throw new RangeError('邀请码数量必须为 1 到 200。')
  if (!Array.isArray(names) || names.length !== count) throw new TypeError('显示名称数量必须与邀请码数量一致。')
  const normalizedNames = names.map(name => typeof name === 'string' ? name.trim() : '')
  if (normalizedNames.some(name => !name || name.length > 40)) throw new TypeError('每个显示名称必须为 1 到 40 个字符。')
  if (new Set(normalizedNames.map(name => name.toLocaleLowerCase())).size !== count) {
    throw new TypeError('显示名称不能重复。')
  }
  if (uids !== undefined && (!Array.isArray(uids) || uids.length !== count ||
    uids.some(uid => typeof uid !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) ||
    new Set(uids).size !== uids.length)) {
    throw new TypeError('已有 UID 数量必须与名称一致，且 UID 格式不能重复。')
  }

  const issuedCodes = []
  const users = []
  const invites = []
  const timestamp = now()
  for (const nickname of normalizedNames) {
    const uid = uids ? uids[issuedCodes.length] : randomUUID()
    const code = randomBytes(16).toString('hex').toUpperCase()
    if (!/^[A-F0-9]{32}$/.test(code)) throw new Error('随机数生成器未返回 16 字节。')
    issuedCodes.push({ nickname, code })
    if (!uids) users.push({ _id: uid, nickname, status: 0, register_date: timestamp })
    invites.push({
      _id: uid,
      uid,
      code_hash: hashInviteCode(code),
      display_name: nickname,
      profile_initialized: false,
      enabled: true,
      created_at: timestamp,
      updated_at: timestamp,
    })
  }
  return { users, invites, issuedCodes }
}

function parseArgs(argv) {
  const values = new Map()
  for (let i = 0; i < argv.length; i++) {
    const match = argv[i].match(/^--([a-z-]+)$/)
    if (!match || !argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error('用法：node scripts/generate-invites.mjs --names "甲,乙,丙,丁"')
    values.set(match[1], argv[++i])
  }
  if ([...values.keys()].some(key => key !== 'names' && key !== 'uids' && key !== 'output')) throw new Error('仅支持 --names、--uids 和 --output 参数。')
  const names = (values.get('names') || '').split(',').map(name => name.trim())
  if (!values.has('names') || names.some(name => !name)) throw new Error('请为每个邀请码提供名称，例如 --names "甲,乙"。')
  const uids = values.has('uids') ? values.get('uids').split(',').map(uid => uid.trim()) : undefined
  return { names, uids, output: values.get('output') }
}

export function writeInviteBatch({ names, uids, outputDirectory, randomBytes, randomUUID, now } = {}) {
  const batch = generateInviteBatch({ count: names?.length, names, uids, randomBytes, randomUUID, now })
  const directory = path.resolve(outputDirectory || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.local-invites', new Date().toISOString().replace(/[:.]/g, '-')))
  fs.mkdirSync(directory, { recursive: true })
  const writePrivate = (file, content) => fs.writeFileSync(path.join(directory, file), content, { flag: 'wx', mode: 0o600 })
  writePrivate('issued-codes.txt', `${batch.issuedCodes.map(({ nickname, code }) => `${nickname}\t${code}`).join('\n')}\n`)
  writePrivate('uni-id-users.init_data.json', `${JSON.stringify(batch.users, null, 2)}\n`)
  writePrivate('mahjong_invites.init_data.json', `${JSON.stringify(batch.invites, null, 2)}\n`)
  return { directory, count: batch.issuedCodes.length }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = writeInviteBatch(parseArgs(process.argv.slice(2)))
    console.log(`已生成 ${result.count} 个邀请码。仅本地文件已写入：${result.directory}`)
    console.log('请单独、安全地发放 issued-codes.txt 中的邀请码；导入数据库时只选两个 init_data 文件。不要分享或提交明文清单。')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
