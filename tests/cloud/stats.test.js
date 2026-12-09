import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { nextStats } = require('../../uniCloud-alipay/cloudfunctions/mahjong-game/stats.js')

const line = (playerId, finalScore, wins = 0) => ({
  playerId, finalScore, wins, selfDraws: 0, discards: 0
})

describe('round statistics', () => {
  it('counts the top-scoring player as first without a win', () => {
    const result = nextStats(null, line('a', '9007199254740993'), 9007199254740993n, 1000, 'u1')
    expect(result).toMatchObject({ wins: 0, first_places: 1, total_score: '9007199254740993' })
  })

  it('counts every player tied for the highest final score', () => {
    const first = nextStats(null, line('a', '2'), 2n, 1000, 'u1')
    const tied = nextStats(null, line('b', '2'), 2n, 1000, 'u1')
    const lower = nextStats(null, line('c', '0', 1), 2n, 1000, 'u1')
    expect([first.first_places, tied.first_places, lower.first_places]).toEqual([1, 1, 0])
    expect(lower.wins).toBe(1)
  })
})
