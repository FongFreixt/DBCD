const keyFor = uid => `mahjong-bot-results:${uid}`
const defaultStorage = () => ({ get: key => uni.getStorageSync(key), set: (key, value) => uni.setStorageSync(key, value) })

export function readBotResults(uid, storage = defaultStorage()) {
  if (typeof uid !== 'string' || !uid) return []
  const value = storage.get(keyFor(uid))
  return Array.isArray(value) ? value.filter(item => item && typeof item.id === 'string') : []
}

export function appendBotResult(uid, result, storage = defaultStorage()) {
  if (typeof uid !== 'string' || !uid) throw new Error('请先登录')
  if (!result || typeof result.id !== 'string' || !Number.isFinite(result.score)) throw new Error('无效的人机战绩')
  const prior = readBotResults(uid, storage)
  if (prior.some(item => item.id === result.id)) return prior
  const next = [result, ...prior].slice(0, 100)
  storage.set(keyFor(uid), next)
  return next
}

export function summarizeBotResults(results) {
  const matches = results.length
  const wins = results.filter(item => item.won === true).length
  return {
    matches, wins, winRate: matches ? Math.round(wins / matches * 100) : 0,
    totalScore: results.reduce((sum, item) => sum + Number(item.score || 0), 0),
  }
}
