import { expect, it } from 'vitest'
import { getAiCapability } from '../../src/features/settings/ai-capability.js'

it('exposes the same disabled AI message used by the cloud contract', () => {
  expect(getAiCapability()).toEqual({ enabled: false, code: 'AI_NOT_CONFIGURED', message: 'AI 推荐接口尚未配置' })
})
