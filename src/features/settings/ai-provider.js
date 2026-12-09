import { ref } from 'vue'

export const AI_PROVIDERS = [
  { id: 'deepseek', name: 'DeepSeek', endpoint: 'https://api.deepseek.com/chat/completions', model: 'deepseek-chat' },
  { id: 'qwen', name: '阿里百炼', endpoint: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', model: 'qwen-plus' },
  { id: 'siliconflow', name: '硅基流动', endpoint: 'https://api.siliconflow.cn/v1/chat/completions', model: '' },
  { id: 'custom', name: '其他兼容接口', endpoint: '', model: '' },
]

const STORAGE_KEY = 'mahjong-ai-provider-v1'
const sessionKey = ref('')
export const aiKeyPresent = ref(false)

export function setAiKey(value) {
  sessionKey.value = String(value || '').trim()
  aiKeyPresent.value = Boolean(sessionKey.value)
}

export function clearAiKey() { setAiKey('') }

export function getAiConfig() {
  let saved = {}
  try { saved = uni.getStorageSync(STORAGE_KEY) || {} } catch {}
  const provider = AI_PROVIDERS.find(item => item.id === saved.provider) || AI_PROVIDERS[0]
  return { provider: provider.id, endpoint: saved.endpoint || provider.endpoint, model: saved.model || provider.model }
}

export function saveAiConfig(input) {
  const provider = AI_PROVIDERS.find(item => item.id === input.provider)
  if (!provider) throw new Error('请选择 AI 服务商')
  const endpoint = String(input.endpoint || provider.endpoint).trim()
  const model = String(input.model || provider.model).trim()
  let url
  try { url = new URL(endpoint) } catch { throw new Error('请输入完整的 HTTPS 接口地址') }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash ||
    !url.pathname.endsWith('/chat/completions')) throw new Error('接口地址须为 HTTPS chat/completions 地址')
  if (!/^[\w./:-]{1,100}$/.test(model)) throw new Error('请输入有效模型名称')
  const config = { provider: provider.id, endpoint: url.toString(), model }
  uni.setStorageSync(STORAGE_KEY, config)
  return config
}

export function aiDiscardAvailability({ phase, legalActions = [], connected = true, hasHand = true } = {}) {
  if (!connected) return '连接恢复后才能获取 AI 建议'
  if (!hasHand) return '牌局加载后才能获取 AI 建议'
  if (legalActions.some(action => action.type === 'discard')) return ''
  if (phase === 'exchange3') return '先完成换三张，再获取舍牌建议'
  if (phase === 'select_suit') return '先定缺，再获取舍牌建议'
  if (phase === 'self_action') return '先选择胡、杠或“过”，进入出牌阶段后再获取建议'
  if (phase === 'finished') return '本局已结束，请开始下一局'
  return '还没轮到你出牌；轮到你时可获取 AI 建议'
}

export function requestAiRecommendation({ hand, missingSuit, legalTiles, visibleTiles = [], config = getAiConfig(), request = uni.request }) {
  if (!sessionKey.value) return Promise.reject(new Error('请先在“我的”页面输入 API Key'))
  if (!Array.isArray(hand) || !Array.isArray(legalTiles) || !legalTiles.length) return Promise.reject(new Error('当前没有可打出的牌'))
  const legal = [...new Set(legalTiles)].filter(tile => hand.includes(tile))
  if (!legal.length) return Promise.reject(new Error('当前没有可打出的牌'))
  const prompt = JSON.stringify({ rules: '四川麻将血战到底，先打完定缺花色', hand, missingSuit, legalDiscards: legal, visibleTiles })
  return new Promise((resolve, reject) => {
    request({
      url: config.endpoint, method: 'POST', timeout: 20000,
      header: { Authorization: `Bearer ${sessionKey.value}`, 'Content-Type': 'application/json' },
      data: { model: config.model, stream: false, messages: [
        { role: 'system', content: '你是四川麻将舍牌分析助手。只能从 legalDiscards 选一张牌。只输出 JSON：{"tile":"牌ID","reason":"简短中文理由"}。不要输出其他内容。' },
        { role: 'user', content: prompt },
      ] },
      success(response) {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(response.statusCode === 401 ? 'API Key 无效或已过期' : `AI 请求失败（${response.statusCode}）`)); return
        }
        try {
          const body = typeof response.data === 'string' ? JSON.parse(response.data) : response.data
          const raw = body?.choices?.[0]?.message?.content
          const content = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw.map(item => item.text || '').join('') : ''
          const match = content.match(/\{[\s\S]*\}/)
          const result = JSON.parse(match?.[0] || '')
          if (!legal.includes(result.tile)) throw new Error('AI 返回了不可打出的牌')
          resolve({ tile: result.tile, reason: String(result.reason || '').slice(0, 100) })
        } catch (error) { reject(new Error(error.message || 'AI 返回格式错误')) }
      },
      fail() { reject(new Error('AI 连接超时或网络不可用')) },
    })
  })
}
