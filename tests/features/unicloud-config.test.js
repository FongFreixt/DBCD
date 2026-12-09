import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { validateAuthConfig, checkCloudDependencies } from '../../scripts/check-unicloud-config.mjs'
import { setupAuthConfig } from '../../scripts/setup-unicloud-auth.mjs'

const temporaryRoots = []
const configRelative = 'uniCloud-alipay/cloudfunctions/common/uni-config-center/uni-id'
const manifest = { appid: '__UNI__A1B2C3D', name: '四川麻将记牌器' }
function validConfig() {
  return {
    dcloudAppid: manifest.appid,
    tokenSecret: 'unit-test-value-not-a-production-secret',
    passwordSecret: [{ type: 'hmac-sha256', version: 1 }],
    tokenExpiresIn: 7200,
    tokenExpiresThreshold: 1200,
    service: { sms: {
      name: manifest.name, codeExpiresIn: 180,
      smsKey: 'unit-test-key', smsSecret: 'unit-test-secret',
      scene: { 'login-by-sms': { templateId: 'unit-test-template' } }
    } }
  }
}
function projectFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mahjong-auth-config-'))
  temporaryRoots.push(root)
  fs.mkdirSync(path.join(root, 'src'), { recursive: true })
  fs.writeFileSync(path.join(root, 'src/manifest.json'), JSON.stringify(manifest))
  const directory = path.join(root, configRelative)
  fs.mkdirSync(directory, { recursive: true })
  const example = validConfig()
  example.dcloudAppid = ''
  example.tokenSecret = ''
  example.service.sms.smsKey = ''
  example.service.sms.smsSecret = ''
  example.service.sms.scene['login-by-sms'].templateId = ''
  fs.writeFileSync(path.join(directory, 'config.example.json'), JSON.stringify(example))
  return { root, file: path.join(directory, 'config.json') }
}
afterEach(() => {
  for (const root of temporaryRoots.splice(0)) fs.rmSync(root, { recursive: true, force: true })
})

describe('Uni-ID local deployment configuration', () => {
  it('accepts the official SHA-256 password config without SMS', () => {
    expect(validateAuthConfig(manifest, validConfig())).toEqual([])
    const config = validConfig()
    delete config.service
    expect(validateAuthConfig(manifest, config)).toEqual([])
  })

  it('requires valid token identity but no SMS credentials', () => {
    const config = validConfig()
    config.service.sms = {}
    expect(validateAuthConfig(manifest, config, { inviteOnly: true })).toEqual([])
    expect(validateAuthConfig(manifest, config)).toEqual([])
    config.tokenSecret = ''
    expect(validateAuthConfig(manifest, config, { inviteOnly: true }).join('\n')).toContain('tokenSecret')
  })

  it('rejects placeholder and mismatched application IDs', () => {
    expect(validateAuthConfig({ appid: '__UNI__SICHUAN_MAHJONG_TRACKER' }, validConfig()).join('\n'))
      .toContain('manifest.json')
    const config = validConfig()
    config.dcloudAppid = '__UNI__7654321'
    expect(validateAuthConfig(manifest, config).join('\n')).toContain('dcloudAppid')
  })

  it('reports credential fields without exposing their values', () => {
    const config = validConfig()
    config.tokenSecret = 'short-private-key'
    config.service.sms.smsKey = ''
    config.service.sms.smsSecret = ''
    const result = validateAuthConfig(manifest, config).join('\n')
    expect(result).toContain('tokenSecret')
    expect(result).not.toContain('smsKey')
    expect(result).not.toContain('smsSecret')
    expect(result).not.toContain('short-private-key')
  })

  it('validates renewal settings and supported password-secret shapes', () => {
    const config = validConfig()
    config.tokenExpiresThreshold = config.tokenExpiresIn
    config.passwordSecret = [{ type: 'hmac-sha1', version: 1 }]
    const errors = validateAuthConfig(manifest, config).join('\n')
    expect(errors).toContain('tokenExpiresThreshold')
    expect(errors).toContain('passwordSecret')
  })

  it('selects matching per-app configuration and checks the effective app override', () => {
    const config = validConfig()
    config.app = { tokenSecret: '' }
    expect(validateAuthConfig(manifest, [{ dcloudAppid: '__UNI__7654321' }, config]).join('\n'))
      .toContain('tokenSecret')
  })

  it('detects a missing local cloud dependency', () => {
    const { root } = projectFixture()
    const game = path.join(root, 'uniCloud-alipay/cloudfunctions/mahjong-game')
    fs.mkdirSync(game, { recursive: true })
    fs.writeFileSync(path.join(game, 'package.json'), JSON.stringify({
      dependencies: { 'uni-id-common': 'file:../common/uni-id-common' }
    }))
    expect(checkCloudDependencies(root).join('\n')).toContain('uni-id-common')
  })

  it('generates a unique local token secret and leaves SMS credentials empty', () => {
    const first = projectFixture()
    const second = projectFixture()
    setupAuthConfig({ root: first.root, env: {} })
    setupAuthConfig({ root: second.root, env: {} })
    const config = JSON.parse(fs.readFileSync(first.file, 'utf8'))
    const other = JSON.parse(fs.readFileSync(second.file, 'utf8'))
    expect(config.tokenSecret).toMatch(/^[a-f0-9]{64}$/)
    expect(config.tokenSecret).not.toBe(other.tokenSecret)
    expect(config.dcloudAppid).toBe(manifest.appid)
    expect(config.service.sms.smsSecret).toBe('')
    expect(config.service.sms.scene['login-by-sms'].templateId).toBe('')
  })

  it('uses supplied private environment values without returning secrets', () => {
    const { root, file } = projectFixture()
    const result = setupAuthConfig({ root, env: {
      DCLOUD_APPID: manifest.appid,
      UNICLOUD_SMS_KEY: 'private-key-from-environment',
      UNICLOUD_SMS_SECRET: 'private-secret-from-environment',
      UNICLOUD_SMS_TEMPLATE_ID: 'private-template-from-environment'
    } })
    const config = JSON.parse(fs.readFileSync(file, 'utf8'))
    expect(config.service.sms.smsSecret).toBe('private-secret-from-environment')
    expect(JSON.stringify(result)).not.toContain('private-secret-from-environment')
    expect(validateAuthConfig(manifest, config)).toEqual([])
  })

  it('refuses to overwrite an existing local configuration', () => {
    const { root, file } = projectFixture()
    fs.writeFileSync(file, '{"existing":"keep"}')
    expect(() => setupAuthConfig({ root, env: {} })).toThrow('已存在')
    expect(fs.readFileSync(file, 'utf8')).toBe('{"existing":"keep"}')
  })
})
