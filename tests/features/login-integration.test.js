import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { UNI_ID_LOGIN_PATH } from '../../src/features/auth/require-auth.js'
import loginConfig from '../../src/features/auth/login-config.js'
import { checkCloudDependencies } from '../../scripts/check-unicloud-config.mjs'

const pages = JSON.parse(fs.readFileSync('src/pages.json', 'utf8'))
const pagePaths = pages.pages.map(page => page.path)
describe('shared invite username deployment integration', () => {
  it('resolves login and register pages', () => {
    const entry = UNI_ID_LOGIN_PATH.split('?')[0].slice(1)
    for (const page of [entry, 'pages/account/register']) {
      expect(pagePaths).toContain(page)
      expect(fs.existsSync(`src/${page}.vue`)).toBe(true)
    }
    expect(pages.uniIdRouter.loginPage).toBe(entry)
    expect(pages.uniIdRouter.resToLogin).toBe(true)
    expect(loginConfig.loginTypes).toEqual(['username'])
  })

  it('installs every declared frontend dependency and keeps cloud configuration out of client source', () => {
    const modules = 'src/uni_modules'
    for (const entry of fs.readdirSync(modules, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
      const metadata = JSON.parse(fs.readFileSync(path.join(modules, entry.name, 'package.json')))
      for (const dependency of metadata.uni_modules?.dependencies || []) {
        expect(fs.existsSync(path.join(modules, dependency, 'package.json')), dependency).toBe(true)
      }
    }
    const clientManifest = fs.readFileSync('src/manifest.json', 'utf8')
    expect(clientManifest).not.toMatch(/tokenSecret|smsKey|smsSecret/)
    expect(checkCloudDependencies()).toEqual([])
  })

  it('installs server login and invite-gate schemas', () => {
    for (const table of ['uni-id-users', 'mahjong_registration_invites', 'uni-id-log', 'opendb-device']) {
      expect(fs.existsSync(`uniCloud-alipay/database/${table}.schema.json`), table).toBe(true)
    }
    for (const name of ['uni-id-co', 'uni-captcha-co']) {
      expect(fs.existsSync(`uniCloud-alipay/cloudfunctions/${name}/index.obj.js`), name).toBe(true)
    }
  })

  it('deploys private invite registration without an SMS route', () => {
    expect(pagePaths).toContain('pages/account/login')
    expect(pagePaths).toContain('pages/account/register')
    expect(pagePaths).not.toContain('uni_modules/uni-id-pages/pages/login/login-withoutpwd')
    expect(loginConfig.loginTypes).toEqual(['username'])
    expect(fs.existsSync('uniCloud-alipay/database/mahjong_invites.schema.json')).toBe(true)
    expect(fs.existsSync('uniCloud-alipay/database/mahjong_invite_attempts.schema.json')).toBe(true)
    expect(fs.existsSync('uniCloud-alipay/cloudfunctions/mahjong-auth/index.obj.js')).toBe(true)
  })

  it('starts invite restoration before uni-id page initialization and revokes on profile logout', () => {
    const app = fs.readFileSync('src/App.vue', 'utf8')
    const profile = fs.readFileSync('src/pages/profile/index.vue', 'utf8')
    expect(app).toContain('getInviteSession')
    expect(app.indexOf('await inviteSession.restore()')).toBeLessThan(app.indexOf('await uniIdPageInit()'))
    expect(app).toContain("profileInitialized === false")
    expect(app).toContain("/pages/account/setup-name")
    expect(app).toContain('async onShow()')
    expect(profile).toContain('await getInviteSession().logout()')
    expect(fs.readFileSync('src/pages/account/login.vue', 'utf8')).toContain('重试恢复登录')
  })

  it('resolves consent links to local pages instead of placeholder URLs', () => {
    for (const url of [loginConfig.agreements.serviceUrl, loginConfig.agreements.privacyUrl]) {
      const page = url.split('?')[0].slice(1)
      expect(pagePaths).toContain(page)
      expect(fs.existsSync(`src/${page}.vue`)).toBe(true)
    }
    expect(loginConfig.agreements.scope).toContain('register')
  })
})
