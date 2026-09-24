import { describe, expect, it } from 'vitest'
import { calculateSettlement, applyAdjustments, assertBalanced } from '../../src/domain/mahjong/scoring.js'

describe('bloody-battle scoring', () => {
  const players = ['a', 'b', 'c', 'd']
  const settle = (events = [], options = {}) => calculateSettlement({
    players, events, baseScore: 1, maxFan: 4, ...options,
  })
  const line = (lines, playerId) => lines.find((entry) => entry.playerId === playerId)

  it('charges each active opponent for a self draw and records the win', () => {
    const lines = settle([{ type: 'self_draw', winnerId: 'a', fan: 2, activePlayerIds: players }])

    expect(lines).toEqual([
      { playerId: 'a', autoScore: 12, adjustment: 0, finalScore: 12, wins: 1, selfDraws: 1, discards: 0 },
      { playerId: 'b', autoScore: -4, adjustment: 0, finalScore: -4, wins: 0, selfDraws: 0, discards: 0 },
      { playerId: 'c', autoScore: -4, adjustment: 0, finalScore: -4, wins: 0, selfDraws: 0, discards: 0 },
      { playerId: 'd', autoScore: -4, adjustment: 0, finalScore: -4, wins: 0, selfDraws: 0, discards: 0 },
    ])
    expect(assertBalanced(lines)).toBe(true)
  })

  it('charges only remaining active opponents and caps fan', () => {
    const lines = settle([{ type: 'self_draw', winnerId: 'b', fan: 8, activePlayerIds: ['b', 'c'] }])

    expect(line(lines, 'b').autoScore).toBe(16)
    expect(line(lines, 'c').autoScore).toBe(-16)
    expect(line(lines, 'a').autoScore).toBe(0)
    expect(line(lines, 'd').autoScore).toBe(0)
  })

  it('charges the discarder and counts a discard win', () => {
    const lines = settle([{ type: 'discard_win', winnerId: 'a', loserId: 'c', fan: 1 }], { baseScore: 3 })

    expect(line(lines, 'a')).toMatchObject({ autoScore: 6, wins: 1, selfDraws: 0 })
    expect(line(lines, 'c')).toMatchObject({ autoScore: -6, discards: 1 })
    expect(assertBalanced(lines)).toBe(true)
  })

  it('allows distinct winners in one round', () => {
    const lines = settle([
      { type: 'discard_win', winnerId: 'a', loserId: 'd', fan: 0 },
      { type: 'discard_win', winnerId: 'b', loserId: 'd', fan: 0 },
    ])

    expect(line(lines, 'd')).toMatchObject({ autoScore: -2, discards: 2 })
    expect(line(lines, 'a').wins).toBe(1)
    expect(line(lines, 'b').wins).toBe(1)
  })

  it('applies explicit signed kong transfers', () => {
    const lines = settle([{ type: 'kong', transfers: [
      { playerId: 'a', amount: 3 },
      { playerId: 'b', amount: -1 },
      { playerId: 'c', amount: -1 },
      { playerId: 'd', amount: -1 },
    ] }])

    expect(lines.map((entry) => entry.autoScore)).toEqual([3, -1, -1, -1])
    expect(assertBalanced(lines)).toBe(true)
  })

  it('applies adjustments immutably and rejects an unbalanced final score', () => {
    const original = settle()
    const adjusted = applyAdjustments(original, { a: 2, b: -2 })

    expect(original.map((entry) => entry.adjustment)).toEqual([0, 0, 0, 0])
    expect(adjusted.map((entry) => entry.finalScore)).toEqual([2, -2, 0, 0])
    expect(assertBalanced(adjusted)).toBe(true)
    expect(() => assertBalanced(applyAdjustments(original, { a: 1 }))).toThrow('SCORE_NOT_BALANCED')
  })

  it.each([
    [{ type: 'self_draw', winnerId: 'missing', fan: 0, activePlayerIds: players }, 'UNKNOWN_PLAYER'],
    [{ type: 'discard_win', winnerId: 'a', loserId: 'missing', fan: 0 }, 'UNKNOWN_PLAYER'],
    [{ type: 'self_draw', winnerId: 'a', fan: 0, activePlayerIds: ['a', 'missing'] }, 'UNKNOWN_PLAYER'],
    [{ type: 'self_draw', winnerId: 'a', fan: -1, activePlayerIds: players }, 'INVALID_FAN'],
  ])('rejects invalid scoring event %#', (event, code) => {
    expect(() => settle([event])).toThrow(code)
  })

  it('rejects the same player winning twice', () => {
    expect(() => settle([
      { type: 'self_draw', winnerId: 'a', fan: 0, activePlayerIds: players },
      { type: 'discard_win', winnerId: 'a', loserId: 'b', fan: 0 },
    ])).toThrow('DUPLICATE_WINNER')
  })

  it('rejects unbalanced kong transfers', () => {
    expect(() => settle([{ type: 'kong', transfers: [{ playerId: 'a', amount: 1 }] }]))
      .toThrow('SCORE_NOT_BALANCED')
  })

  it('rejects unknown players and non-integer adjustments', () => {
    const lines = settle()
    expect(() => applyAdjustments(lines, { missing: 1 })).toThrow('UNKNOWN_PLAYER')
    expect(() => applyAdjustments(lines, { a: 0.5 })).toThrow('INVALID_AMOUNT')
  })
})
