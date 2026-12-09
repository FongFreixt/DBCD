import { describe, expect, it } from 'vitest'
import { assertBalanced, calculateSettlement } from '../../src/domain/mahjong/scoring.js'
import { calculateMaxReadyFan } from '../../src/domain/mahjong/hand-scoring.js'

const players = ['a', 'b', 'c', 'd']
const scores = events => calculateSettlement({ players, events, baseScore: '6' })
const line = (result, playerId) => result.lines.find(entry => entry.playerId === playerId)

describe('unlimited-fan bloody-battle settlement', () => {
  it('charges each active opponent at baseScore × 2^(fan-1)', () => {
    const result = scores([{ type: 'self_draw', winnerId: 'a', totalFan: 8, activePlayerIds: players }])
    expect(line(result, 'a').autoScore).toBe('2304')
    expect(line(result, 'b').autoScore).toBe('-768')
    expect(line(result, 'a').scoreRecords).toEqual(players.slice(1).map(playerId =>
      ({ type: 'credit', category: 'win', playerId, amount: '768' })))
    expect(line(result, 'b').scoreRecords).toEqual([{ type: 'debit', category: 'win', playerId: 'a', amount: '768' }])
    expect(assertBalanced(result.lines)).toBe(true)
  })

  it('reconciles every gain and deduction record with the final score', () => {
    const result = scores([
      { type: 'kong', kongId: 'k1', kind: 'point', actorId: 'a', fromPlayerId: 'b', activePlayerIds: players },
      { type: 'discard_win', winnerId: 'c', loserId: 'd', totalFan: 2 },
    ])
    for (const entry of result.lines) {
      const total = entry.scoreRecords.reduce((sum, record) =>
        sum + (record.type === 'credit' ? 1n : -1n) * BigInt(record.amount), 0n)
      expect(total.toString()).toBe(entry.finalScore)
    }
    expect(line(result, 'a').scoreRecords[0].category).toBe('kong')
  })

  it('does not cap large fan or lose integer precision', () => {
    const result = scores([{ type: 'self_draw', winnerId: 'a', totalFan: 80, activePlayerIds: players }])
    expect(line(result, 'a').autoScore).toBe((3n * 6n * (2n ** 79n)).toString())
  })

  it('charges only active players who have not already won', () => {
    const result = scores([
      { type: 'discard_win', winnerId: 'd', loserId: 'b', totalFan: 1 },
      { type: 'self_draw', winnerId: 'a', totalFan: 2, activePlayerIds: ['a', 'b', 'c'] },
    ])
    expect(result.lines.map(entry => entry.autoScore)).toEqual(['24', '-18', '-12', '6'])
    expect(assertBalanced(result.lines)).toBe(true)
  })

  it('charges one discarder separately for each winner on a multi-win', () => {
    const result = scores([
      { type: 'discard_win', winnerId: 'a', loserId: 'd', totalFan: 1 },
      { type: 'discard_win', winnerId: 'b', loserId: 'd', totalFan: 2 },
    ])
    expect(result.lines.map(entry => entry.autoScore)).toEqual(['6', '12', '0', '-18'])
  })

  it('derives point, concealed, and added kong payments from kong facts', () => {
    const result = scores([
      { type: 'kong', kongId: 'point', kind: 'point', actorId: 'a', fromPlayerId: 'b', activePlayerIds: players },
      { type: 'kong', kongId: 'dark', kind: 'concealed', actorId: 'c', activePlayerIds: players },
      { type: 'kong', kongId: 'added', kind: 'added', actorId: 'd', activePlayerIds: players },
    ])
    expect(result.lines.map(entry => entry.autoScore)).toEqual(['-6', '-18', '12', '12'])
  })

  it('redirects an existing kong payment to the winner on kong-discard without duplicating it', () => {
    const result = scores([
      { type: 'kong', kongId: 'k1', kind: 'point', actorId: 'a', fromPlayerId: 'b', activePlayerIds: players },
      { type: 'kong_discard', kongId: 'k1', winnerId: 'c', totalFan: 1 },
    ])
    expect(result.lines.map(entry => entry.autoScore)).toEqual(['-6', '-6', '12', '0'])
  })

  it('redirects a full kong payout symmetrically and order-independently on a multi-win kong discard', () => {
    const forward = scores([
      { type: 'kong', kongId: 'k1', kind: 'concealed', actorId: 'a', activePlayerIds: players },
      { type: 'kong_discard', kongId: 'k1', winnerId: 'b', totalFan: 1 },
      { type: 'kong_discard', kongId: 'k1', winnerId: 'c', totalFan: 1 },
    ])
    const reversed = scores([
      { type: 'kong', kongId: 'k1', kind: 'concealed', actorId: 'a', activePlayerIds: players },
      { type: 'kong_discard', kongId: 'k1', winnerId: 'c', totalFan: 1 },
      { type: 'kong_discard', kongId: 'k1', winnerId: 'b', totalFan: 1 },
    ])
    expect(forward.lines.map(entry => entry.autoScore)).toEqual(['-30', '18', '18', '-6'])
    expect(reversed.lines.map(entry => entry.autoScore)).toEqual(['-30', '18', '18', '-6'])
    for (const entry of forward.lines) expect(entry.scoreRecords.reduce((sum, record) =>
      sum + (record.type === 'credit' ? 1n : -1n) * BigInt(record.amount), 0n).toString()).toBe(entry.finalScore)
    expect(assertBalanced(forward.lines)).toBe(true)
  })

  it('detects a flower pig who still holds their declared missing suit even with only two suits in hand', () => {
    const readyHand = ['1w', '2w', '3w', '4w', '5w', '6w', '7w', '8w', '9w', '1t', '2t', '3t', '5t']
    const twoSuitFlowerPig = ['1s', '2w', '4w', '6w', '8w', '2w', '4w', '6w', '8w', '1w', '3w', '5w', '7w']
    const result = scores([{
      type: 'wall_draw',
      players: [
        { playerId: 'a', hand: readyHand, melds: [], missingSuit: 's' },
        { playerId: 'b', hand: readyHand, melds: [], missingSuit: 's' },
        { playerId: 'c', hand: twoSuitFlowerPig, melds: [], missingSuit: 's' },
        { playerId: 'd', hand: readyHand, melds: [], missingSuit: 's' },
      ],
    }])
    expect(line(result, 'c').autoScore).toBe('-36')
    expect(assertBalanced(result.lines)).toBe(true)
  })

  it('charges rob-kong only to the kong actor for the win score', () => {
    const result = scores([{ type: 'rob_kong', winnerId: 'd', kongActorId: 'a', totalFan: 2 }])
    expect(result.lines.map(entry => entry.autoScore)).toEqual(['-12', '0', '0', '12'])
  })

  it('settles flower-pig and no-ready obligations independently using each ready player maximum', () => {
    const readyHand = ['1w', '2w', '3w', '4w', '5w', '6w', '7w', '8w', '9w', '1t', '2t', '3t', '5t']
    const maximumFan = calculateMaxReadyFan({ hand: readyHand, melds: [], missingSuit: 's' }).totalFan
    expect(maximumFan).toBe(1)
    const result = scores([{
      type: 'wall_draw',
      players: [
        { playerId: 'a', hand: readyHand, melds: [], missingSuit: 's' },
        { playerId: 'b', hand: readyHand, melds: [], missingSuit: 's' },
        { playerId: 'c', hand: ['1w', '4w', '7w', '2t', '5t', '8t', '3s', '6s', '9s', '1w', '2t', '3s', '5s'], melds: [], missingSuit: 'w' },
        { playerId: 'd', hand: ['1w', '2w', '4w', '6w', '8w', '2t', '3t', '5t', '7t', '9t', '1w', '5t', '7t'], melds: [], missingSuit: 's' },
      ],
    }])
    expect(result.lines.reduce((sum, entry) => sum + BigInt(entry.autoScore), 0n)).toBe(0n)
    expect(result.lines.map(entry => entry.autoScore)).toEqual(['18', '18', '-24', '-12'])
  })

  it('rejects client-authored kong transfers, capped fan fields, and unbalanced results', () => {
    expect(() => scores([{ type: 'kong', transfers: [{ playerId: 'a', amount: 999 }] }])).toThrow('INVALID_KONG_EVENT')
    expect(() => scores([{ type: 'self_draw', winnerId: 'a', fan: 3, activePlayerIds: players }])).toThrow('INVALID_FAN')
    expect(() => scores([{ type: 'self_draw', winnerId: 'missing', totalFan: 1, activePlayerIds: ['missing', 'a', 'b', 'c'] }])).toThrow('UNKNOWN_PLAYER')
  })

  it('uses automatic values as final values and serializes scores as decimal strings', () => {
    const result = scores([])
    expect(result.lines.every(entry => typeof entry.autoScore === 'string' && entry.finalScore === entry.autoScore)).toBe(true)
    expect(result.lines.every(entry => !('adjustment' in entry))).toBe(true)
    expect(assertBalanced(result.lines)).toBe(true)
  })
})
