import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { configDirectory, isFormalAppId, projectRoot } from './check-unicloud-config.mjs'

export function setupAuthConfig({ root = projectRoot, env = process.env } = {}) {
  const directory = path.join(root, configDirectory)
  const file = path.join(directory, 'config.json')
  if (fs.existsSync(file)) throw new Error('本地 config.json 已存在，初始化已停止；请编辑现有文件，不会覆盖密钥。')
  let template
  let manifest
  try {
    template = JSON.parse(fs.readFileSync(path.join(directory, 'config.example.json'), 'utf8'))
    manifest = JSON.parse(fs.readFileSync(path.join(root, 'src/manifest.json'), 'utf8'))
  } catch {
    throw new Error('无法读取 config.example.json 或 src/manifest.json；请确认文件存在且格式正确。')
  }
  if (env.DCLOUD_APPID && !isFormalAppId(env.DCLOUD_APPID)) {
    throw new Error('环境变量 DCLOUD_APPID 不是有效的正式 DCloud AppID。')
  }
  template.dcloudAppid = env.DCLOUD_APPID || (isFormalAppId(manifest.appid) ? manifest.appid : '')
  template.tokenSecret = randomBytes(32).toString('hex')
  const sms = template.service.sms
  sms.name = manifest.name || sms.name
  sms.smsKey = env.UNICLOUD_SMS_KEY || ''
  sms.smsSecret = env.UNICLOUD_SMS_SECRET || ''
  sms.scene['login-by-sms'].templateId = env.UNICLOUD_SMS_TEMPLATE_ID || ''
  fs.mkdirSync(directory, { recursive: true })
  // Exclusive creation also protects against another process creating config between checks.
  fs.writeFileSync(file, `${JSON.stringify(template, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
  return { file }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { file } = setupAuthConfig()
    console.log(`已创建本地配置：${file}`)
    console.log('随机 tokenSecret 已生成，未显示任何密钥。请在本地补齐 DCloud AppID 和短信信息。')
    console.log('下一步运行 node scripts/check-unicloud-config.mjs；本脚本没有上传云端或发送短信。')
  } catch (error) {
    console.error(error.code === 'EEXIST' ? 'config.json 已存在，不会覆盖。' : error.message)
    process.exitCode = 1
  }
}
