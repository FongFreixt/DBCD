import { expect, it } from 'vitest'
import { mapStats, mapTrend } from '../../src/features/stats/stats-mappers.js'

it('calculates rates safely and parses arbitrary-precision score totals', () => {
  expect(mapStats({ rounds: 0, wins: 0, first_places: 0, self_draws: 0, discards: 0, score_total: '0' }))
    .toMatchObject({ winRate: 0, firstPlaceRate: 0, selfDrawRate: 0, discardRate: 0, averageScore: 0 })
  expect(mapStats({ rounds: 2, wins: 1, first_places: 1, self_draws: 1, discards: 0, score_total: '9007199254740993' }).scoreTotal)
    .toBe('9007199254740993')
})

it('orders trends by round sequence and retains exact score strings', () => {
  expect(mapTrend([{ sequence: 2, score: '-2' }, { sequence: 1, score: '5' }]))
    .toEqual([{ sequence: 1, score: '5' }, { sequence: 2, score: '-2' }])
})

it('maps persisted stat fields and divides large decimal score totals exactly', () => {
  expect(mapStats({ player_id: 'p1', total_rounds: 4, wins: 2, first_places: 1,
    self_draws: 1, discards: 1, total_score: '9007199254740993', best_streak: 2 }))
    .toMatchObject({ playerId: 'p1', rounds: 4, wins: 2, scoreTotal: '9007199254740993',
      averageScore: '2251799813685248.25', bestStreak: 2 })
})

it('orders the newest thirty settlement results chronologically without numeric score conversion', () => {
  expect(mapTrend([{ round_id: 'r2', created_at: 20, final_score: '-9007199254740993' },
    { round_id: 'r1', created_at: 10, final_score: '9007199254740993' }]))
    .toMatchObject([{ roundId: 'r1', score: '9007199254740993' },
      { roundId: 'r2', score: '-9007199254740993' }])
})
