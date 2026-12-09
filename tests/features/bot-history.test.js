import { describe, expect, it } from 'vitest'
import { appendBotResult, readBotResults, summarizeBotResults } from '../../src/features/games/bot-history.js'

describe('bot practice history', () => {
  it('isolates results by account and computes win rate from completed matches', () => {
    const data = new Map()
    const storage = { get: key => data.get(key), set: (key, value) => data.set(key, value) }
    appendBotResult('user-a', { id: 'one', score: 12, won: true, finishedAt: 1 }, storage)
    appendBotResult('user-a', { id: 'two', score: -6, won: false, finishedAt: 2 }, storage)
    expect(readBotResults('user-b', storage)).toEqual([])
    expect(summarizeBotResults(readBotResults('user-a', storage))).toMatchObject({ matches: 2, wins: 1, winRate: 50, totalScore: 6 })
  })
})
