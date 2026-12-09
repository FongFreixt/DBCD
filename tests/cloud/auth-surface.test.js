import { describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import vm from 'node:vm'

const root = 'uniCloud-alipay/cloudfunctions/uni-id-co'
const requiredMethods = ['loginUsername', 'registerWithSharedInvite',
  'logout', 'refreshToken', 'getSupportedLoginType', 'getAccountInfo', 'getRealNameInfo', 'setPushCid']

function evaluate(file, require, globals = {}) {
  const module = { exports: {} }
  vm.runInNewContext(fs.readFileSync(`${root}/${file}`, 'utf8'), { module, require, ...globals })
  return module.exports
}

function loadCloudObject() {
  const error = evaluate('common/error.js', () => { throw new Error('Unexpected error dependency') })
  const universal = evaluate('common/universal.js', id => {
    if (id === './error') return error
    throw new Error(`Unexpected universal dependency: ${id}`)
  })
  const accessControl = vi.fn().mockResolvedValue(undefined)
  const verifyRequestSign = vi.fn().mockResolvedValue(undefined)
  const checkClientInfo = vi.fn()
  const handlers = new Map()
  const moduleHandlers = new Proxy({}, {
    get: (_, name) => {
      if (!handlers.has(name)) handlers.set(name, vi.fn())
      return handlers.get(name)
    },
  })
  const imports = {
    'uni-id-common': { createInstance: () => ({}) },
    'uni-captcha': {},
    './common/utils': { getType: value => typeof value, checkIdCard: () => true },
    './common/validator': { checkClientInfo, Validator: class { mixin() {} } },
    './lib/utils/config': class { getPlatformConfig() { return {} } getHooks() { return {} } },
    './common/error': error,
    './middleware/index': { accessControl, verifyRequestSign },
    './common/universal': universal,
    './lang/index': { 'zh-Hans': {} },
  }
  const cloud = evaluate('index.obj.js', id => {
    if (id.startsWith('./module/')) return moduleHandlers
    if (id in imports) return imports[id]
    throw new Error(`Unexpected cloud dependency: ${id}`)
  }, { uniCloud: { initI18n: () => ({ locale: 'zh-Hans', t: message => message }) } })
  return { cloud, handlers, accessControl, verifyRequestSign, checkClientInfo }
}

function context(method, source = 'client') {
  return {
    getMethodName: () => method,
    getClientInfo: () => ({ source, appId: '__UNI_TEST', uniPlatform: 'app', locale: 'zh-Hans' }),
    getUniIdToken: () => 'token',
    getHttpInfo: vi.fn(() => { throw new Error('HTTP must be rejected before body parsing') }),
  }
}

describe('username-only uni-id cloud API', () => {
  it('exports only username login and invite-gated registration methods', () => {
    const { cloud, handlers } = loadCloudObject()
    expect(Object.keys(cloud).sort()).toEqual(['_before', '_after', ...requiredMethods].sort())
    for (const name of requiredMethods) expect(cloud[name]).toBe(handlers.get(name))
    for (const name of ['login', 'registerUser', 'registerAdmin', 'registerUserByEmail', 'sendSmsCode', 'loginBySms',
      'sendEmailCode', 'resetPwdByEmail', 'resetPwdBySms', 'externalRegister', 'externalLogin']) {
      expect(Object.hasOwn(cloud, name)).toBe(false)
    }
  })

  it.each(['sendEmailCode', 'loginBySms', 'login', 'registerUser', 'registerAdmin', 'registerUserByEmail',
    'resetPwdByEmail', 'externalLogin', 'constructor', '__proto__', '_before', '_after'])(
    'rejects unexposed method %s through callFunction before any middleware', async method => {
      const result = loadCloudObject()
      await expect(result.cloud._before.call(context(method, 'function'))).rejects.toMatchObject({
        errCode: 'uni-id-unsupported-request',
      })
      expect(result.checkClientInfo).not.toHaveBeenCalled()
      expect(result.accessControl).not.toHaveBeenCalled()
    })

  it.each(['client', 'function'])('retains official middleware and universal token access for %s calls', async source => {
    const result = loadCloudObject()
    const request = context('loginUsername', source)
    await expect(result.cloud._before.call(request)).resolves.toBeUndefined()
    expect(request.getUniversalClientInfo()).toMatchObject({ source })
    expect(request.getUniversalUniIdToken()).toBe('token')
    expect(result.checkClientInfo).toHaveBeenCalledOnce()
    expect(result.verifyRequestSign).toHaveBeenCalledOnce()
    expect(result.accessControl).toHaveBeenCalledOnce()
  })

  it('does not expose even allowed methods through URLized requests', async () => {
    const { cloud } = loadCloudObject()
    const request = context('loginUsername', 'http')
    await expect(cloud._before.call(request)).rejects.toMatchObject({ errCode: 'uni-id-unsupported-request' })
    expect(request.getHttpInfo).not.toHaveBeenCalled()
  })
})
