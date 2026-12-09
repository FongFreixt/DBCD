import { expect, it } from 'vitest'
import ai from '../../uniCloud-alipay/cloudfunctions/mahjong-ai/index.obj.js'

it('returns a stable disabled AI response without invoking a model', async () => {
  await expect(ai.recommend({ hand: ['1w'] })).rejects.toMatchObject({
    code: 'AI_NOT_CONFIGURED', message: 'AI 推荐接口尚未配置',
  })
})

it('rejects malformed context', async () => {
  await expect(ai.recommend(null)).rejects.toMatchObject({ code: 'INVALID_CONTEXT' })
})
