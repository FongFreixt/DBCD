import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import { parse } from '@vue/compiler-sfc'
import pages from '../../src/pages.json'
import { UNI_ID_LOGIN_PATH } from '../../src/features/auth/require-auth.js'

const paths = pages.pages.map(page => page.path)
const login = fs.readFileSync('src/pages/account/login.vue', 'utf8')
const register = fs.existsSync('src/pages/account/register.vue') ? fs.readFileSync('src/pages/account/register.vue', 'utf8') : ''
const { descriptor } = parse(register || '<template></template>')

describe('username login and shared-invite registration screens', () => {
  it('routes auth guards and Uni-ID automatic login to username login', () => {
    expect(UNI_ID_LOGIN_PATH).toBe('/pages/account/login')
    expect(paths).toContain('pages/account/login')
    expect(pages.uniIdRouter.loginPage).toBe('pages/account/login')
  })

  it('offers username login with a separate registration route', () => {
    expect(login).toContain('账号密码登录')
    expect(login).toContain('/pages/account/register')
    expect(login).toContain('uniIdRedirectUrl')
    expect(paths).toContain('pages/account/register')
    expect(paths).not.toContain('pages/account/invite-login')
    expect(paths).not.toContain('uni_modules/uni-id-pages/pages/login/login-smscode')
  })

  it('keeps the shared invite on registration only', () => {
    expect(descriptor.template.content).toContain('邀请码')
    expect(descriptor.template.content).toContain('确认密码')
    expect(login).not.toContain('邀请码')
    expect(descriptor.template.content).not.toContain('验证码')
    expect(descriptor.template.content).toMatch(/maxlength="64"/)
  })
})
