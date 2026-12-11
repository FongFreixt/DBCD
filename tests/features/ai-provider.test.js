import { afterEach, describe, expect, it, vi } from 'vitest'
import { aiDiscardAvailability, clearAiKey, getAiConfig, requestAiRecommendation, saveAiConfig, setAiKey } from '../../src/features/settings/ai-provider.js'

afterEach(() => { clearAiKey(); vi.unstubAllGlobals() })

describe('user supplied AI provider', () => {
  it('explains why AI advice is unavailable before the discard phase', () => {
    expect(aiDiscardAvailability({ phase: 'exchange3' })).toContain('换三张')
    expect(aiDiscardAvailability({ phase: 'select_suit' })).toContain('定缺')
    expect(aiDiscardAvailability({ phase: 'self_action' })).toContain('过')
    expect(aiDiscardAvailability({ phase: 'discard', legalActions: [{ type: 'discard', tile: '3w' }] })).toBe('')
  })
  it('stores provider settings without persisting the API key', () => {
    const store = new Map()
    vi.stubGlobal('uni', { getStorageSync: key => store.get(key), setStorageSync: (key, value) => store.set(key, value) })
    expect(getAiConfig()).toMatchObject({ provider: 'deepseek', model: 'deepseek-chat' })
    setAiKey('private-key')
    saveAiConfig({ provider: 'deepseek', model: 'deepseek-chat' })
    expect(getAiConfig().model).toBe('deepseek-chat')
    expect(JSON.stringify([...store.values()])).not.toContain('private-key')
  })

  it('saves preset providers such as qwen even in App runtimes without global URL', () => {
    const store = new Map()
    vi.stubGlobal('uni', { getStorageSync: key => store.get(key), setStorageSync: (key, value) => store.set(key, value) })
    vi.stubGlobal('URL', undefined)
    const saved = saveAiConfig({ provider: 'qwen', model: 'qwen-plus', endpoint: '' })
    expect(saved).toEqual({
      provider: 'qwen',
      endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
      model: 'qwen-plus',
    })
    expect(() => saveAiConfig({ provider: 'custom', model: 'demo', endpoint: 'http://example.com/v1/chat/completions' }))
      .toThrow('HTTPS chat/completions')
    expect(() => saveAiConfig({ provider: 'custom', model: 'demo', endpoint: 'not-a-url' }))
      .toThrow('请输入完整的 HTTPS 接口地址')
  })

  it('returns only a currently legal discard from a provider response', async () => {
    setAiKey('private-key')
    const request = vi.fn(options => options.success({
      statusCode: 200, data: { choices: [{ message: { content: '{"tile":"3w","reason":"先打定缺"}' } }] },
    }))
    await expect(requestAiRecommendation({
      hand: ['3w', '4t'], missingSuit: 'w', legalTiles: ['3w'],
      config: { endpoint: 'https://example.com/v1/chat/completions', model: 'example' }, request,
    })).resolves.toEqual({ tile: '3w', reason: '先打定缺' })
    expect(request.mock.calls[0][0].header.Authorization).toBe('Bearer private-key')
  })

  it('rejects a provider suggestion outside the legal discard set', async () => {
    setAiKey('private-key')
    const request = options => options.success({
      statusCode: 200, data: { choices: [{ message: { content: '{"tile":"9s","reason":"试试看"}' } }] },
    })
    await expect(requestAiRecommendation({
      hand: ['3w', '4t'], missingSuit: 'w', legalTiles: ['3w'],
      config: { endpoint: 'https://example.com/v1/chat/completions', model: 'example' }, request,
    })).rejects.toThrow('不可打出的牌')
  })
})
