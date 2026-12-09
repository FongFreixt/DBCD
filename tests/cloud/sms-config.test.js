import { describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import vm from 'node:vm'

const source = fs.readFileSync('uniCloud-alipay/cloudfunctions/uni-id-co/module/verify/send-sms-code.js', 'utf8')
const params = { mobile: '13800138000', captcha: 'ABCD', scene: 'login-by-sms' }
const smsScene = {
  LOGIN_BY_SMS: 'login-by-sms', RESET_PWD_BY_SMS: 'reset-pwd-by-sms',
  BIND_MOBILE_BY_SMS: 'bind-mobile-by-sms', SET_PWD_BY_SMS: 'set-pwd-by-sms',
}

function handler(config) {
  const sendSmsCode = vi.fn().mockResolvedValue({ errCode: 0 })
  const verifyCaptcha = vi.fn().mockResolvedValue(undefined)
  const setMobileVerifyCode = vi.fn()
  const database = vi.fn(() => { throw new Error('Unexpected database access') })
  const modules = {
    '../../lib/utils/sms': { sendSmsCode },
    '../../lib/utils/captcha': { verifyCaptcha },
    '../../common/constants': { SMS_SCENE: smsScene },
    '../../common/error': { ERROR: { INVALID_PARAM: 'uni-id-invalid-param' } },
    '../../lib/utils/verify-code': { setMobileVerifyCode },
  }
  const module = { exports: {} }
  vm.runInNewContext(source, {
    module, uniCloud: { database },
    require: id => {
      if (!modules[id]) throw new Error(`Unexpected cloud dependency: ${id}`)
      return modules[id]
    },
  })
  const context = { config, middleware: { validate: vi.fn() } }
  return { context, invoke: input => module.exports.call(context, input), sendSmsCode,
    verifyCaptcha, setMobileVerifyCode, database }
}

describe('SMS login requires a configured template', () => {
  it.each([
    undefined, {}, { service: {} }, { service: { sms: {} } },
    ...[undefined, null, '', '---', 123, {}].map(templateId => ({
      service: { sms: { scene: { 'login-by-sms': { templateId } } } },
    })),
  ])('fails without writing a verification code or sending SMS when configuration is invalid: %j', async config => {
    const cloud = handler(config)
    await expect(cloud.invoke(params)).rejects.toMatchObject({
      errCode: 'uni-id-invalid-sms-template-id', errMsg: expect.stringContaining('短信服务尚未配置'),
    })
    expect(cloud.setMobileVerifyCode).not.toHaveBeenCalled()
    expect(cloud.database).not.toHaveBeenCalled()
    expect(cloud.sendSmsCode).not.toHaveBeenCalled()
  })

  it('keeps the official validation, captcha, and configured SMS dispatch behavior', async () => {
    const cloud = handler({ service: { sms: { scene: { 'login-by-sms': { templateId: 'template123' } } } } })
    await expect(cloud.invoke(params)).resolves.toEqual({ errCode: 0 })
    expect(cloud.context.middleware.validate).toHaveBeenCalledWith(params,
      { mobile: 'mobile', captcha: 'string', scene: 'string' })
    expect(cloud.verifyCaptcha).toHaveBeenCalledWith({ scene: 'send-sms-code', captcha: 'ABCD' })
    expect(cloud.sendSmsCode).toHaveBeenCalledWith({ mobile: params.mobile, scene: params.scene })
    expect(cloud.sendSmsCode.mock.contexts[0]).toBe(cloud.context)
    expect(cloud.setMobileVerifyCode).not.toHaveBeenCalled()
  })

  it('does not allow an unsupported scene to reach captcha or SMS dispatch', async () => {
    const cloud = handler({})
    await expect(cloud.invoke({ ...params, scene: 'unsupported' })).rejects.toMatchObject({
      errCode: 'uni-id-invalid-param',
    })
    expect(cloud.verifyCaptcha).not.toHaveBeenCalled()
    expect(cloud.sendSmsCode).not.toHaveBeenCalled()
    expect(cloud.setMobileVerifyCode).not.toHaveBeenCalled()
  })

  it('does not dispatch SMS when captcha validation fails', async () => {
    const cloud = handler({ service: { sms: { scene: { 'login-by-sms': { templateId: 'template123' } } } } })
    cloud.verifyCaptcha.mockRejectedValue({ errCode: 'uni-captcha-verify-fail' })
    await expect(cloud.invoke(params)).rejects.toMatchObject({ errCode: 'uni-captcha-verify-fail' })
    expect(cloud.sendSmsCode).not.toHaveBeenCalled()
    expect(cloud.setMobileVerifyCode).not.toHaveBeenCalled()
  })
})
