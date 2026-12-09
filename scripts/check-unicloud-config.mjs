import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const projectRoot = fileURLToPath(new URL('../', import.meta.url))
export const configDirectory = 'uniCloud-alipay/cloudfunctions/common/uni-config-center/uni-id'

const provided = value => typeof value === 'string' && value.trim().length > 0 &&
  !/^(?:x+|your[-_ ].*|replace[-_ ].*|请填写.*|待填写.*)$/i.test(value.trim())

export function isFormalAppId(value) {
  return typeof value === 'string' && /^__UNI__[a-z0-9]+$/i.test(value) &&
    !/(?:xxxx|example|demo|test)/i.test(value)
}

function supportedPasswordSecret(value) {
  if (provided(value)) return true
  return Array.isArray(value) && value.length > 0 &&
    new Set(value.map(item => item?.version)).size === value.length &&
    value.every(item => Number.isSafeInteger(item?.version) && item.version > 0 &&
      (item.type === 'hmac-sha256' ||
        ((!item.type || item.type === 'hmac-sha1') && provided(item.value))))
}

export function validateAuthConfig(manifest, configuration) {
  const errors = []
  if (!isFormalAppId(manifest?.appid)) {
    errors.push('src/manifest.json 的 appid 仍为空或为占位值，请在 HBuilderX 获取正式 DCloud AppID。')
  }
  const config = Array.isArray(configuration)
    ? configuration.find(item => item?.dcloudAppid === manifest?.appid)
    : configuration
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    errors.push('Uni-ID 配置缺失，或没有与 manifest.json 对应的 dcloudAppid。')
    return errors
  }
  if (!isFormalAppId(config.dcloudAppid) || config.dcloudAppid !== manifest?.appid) {
    errors.push('config.json 的 dcloudAppid 必须与 src/manifest.json 的正式 appid 一致。')
  }
  // Match the official Uni-ID app-platform merge (nested service is replaced, not deep-merged).
  const effective = { tokenExpiresIn: 7200, tokenExpiresThreshold: 1200, ...config, ...config.app }
  if (!provided(effective.tokenSecret) || Buffer.byteLength(effective.tokenSecret, 'utf8') < 32) {
    errors.push('tokenSecret 缺失或过短；使用初始化脚本生成至少 32 字节的随机密钥。')
  }
  if (!supportedPasswordSecret(effective.passwordSecret)) {
    errors.push('passwordSecret 应使用 [{"type":"hmac-sha256","version":1}]，或有效的旧版密钥配置。')
  }
  if (!Number.isSafeInteger(effective.tokenExpiresIn) || effective.tokenExpiresIn <= 0) {
    errors.push('tokenExpiresIn 必须是正整数（秒）。')
  }
  if (!Number.isSafeInteger(effective.tokenExpiresThreshold) || effective.tokenExpiresThreshold < 0 ||
      effective.tokenExpiresThreshold >= effective.tokenExpiresIn) {
    errors.push('tokenExpiresThreshold 必须是非负整数，且小于 tokenExpiresIn。')
  }
  return errors
}

export function checkCloudDependencies(root = projectRoot) {
  const cloud = path.join(root, 'uniCloud-alipay/cloudfunctions')
  const errors = []
  const expected = ['mahjong-game', 'mahjong-auth', 'mahjong-room', 'uni-id-co', 'uni-captcha-co', 'common/uni-id-common',
    'common/uni-captcha', 'common/uni-config-center', 'common/uni-open-bridge-common', 'common/uni-cloud-s2s']
  for (const directory of expected) {
    if (!fs.existsSync(path.join(cloud, directory, 'package.json'))) {
      errors.push(`云模块缺失：${directory}/package.json。`)
    }
  }
  const packages = []
  for (const directory of [cloud, path.join(cloud, 'common')]) {
    if (!fs.existsSync(directory)) continue
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === 'node_modules') continue
      const filename = path.join(directory, entry.name, 'package.json')
      if (fs.existsSync(filename)) packages.push(filename)
    }
  }
  for (const filename of packages) {
    let metadata
    try { metadata = JSON.parse(fs.readFileSync(filename, 'utf8')) } catch {
      errors.push(`云模块 package.json 格式错误：${path.relative(cloud, filename)}。`)
      continue
    }
    for (const [name, version] of Object.entries(metadata.dependencies || {})) {
      if (typeof version !== 'string' || !version.startsWith('file:')) continue
      const target = path.resolve(path.dirname(filename), version.slice(5), 'package.json')
      if (!fs.existsSync(target)) errors.push(`本地公共模块依赖缺失：${path.relative(cloud, filename)} → ${name}。`)
    }
  }
  return errors
}

export function checkProject(root = projectRoot, { inviteOnly = false } = {}) {
  const errors = checkCloudDependencies(root)
  let manifest
  let config
  try { manifest = JSON.parse(fs.readFileSync(path.join(root, 'src/manifest.json'), 'utf8')) } catch {
    errors.push('src/manifest.json 缺失或不是有效 JSON。')
  }
  try { config = JSON.parse(fs.readFileSync(path.join(root, configDirectory, 'config.json'), 'utf8')) } catch {
    // Do not print JSON parse errors: their snippets can contain secret values.
    errors.push('本地 Uni-ID config.json 缺失或不是有效 JSON；先运行 node scripts/setup-unicloud-auth.mjs。')
  }
  if (manifest && config) errors.push(...validateAuthConfig(manifest, config))
  else if (manifest && !isFormalAppId(manifest.appid)) errors.push('src/manifest.json 尚未填写正式 DCloud AppID。')
  return errors
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.some(argument => argument !== '--invite-only') || args.filter(argument => argument === '--invite-only').length > 1) {
    console.error('用法：node scripts/check-unicloud-config.mjs [--invite-only]')
    process.exitCode = 2
  } else {
  const inviteOnly = args.includes('--invite-only')
  const errors = checkProject(projectRoot, { inviteOnly })
  console.log('当前为共用邀请码注册与账号密码登录，短信配置无需填写。')
  if (errors.length) {
    console.error('账号登录尚缺以下本地配置（未连接云端）：')
    errors.forEach(error => console.error(`- ${error}`))
    process.exitCode = 1
  } else {
    console.log('本地登录配置和公共模块依赖检查通过。仍需上传支付宝云并完成真机验收。')
  }
  }
}
