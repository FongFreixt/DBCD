import { describe, expect, it } from 'vitest'
import { analyzeHand, effectiveDraws } from '../../src/domain/mahjong/hand-analysis.js'
import { recommendDiscards } from '../../src/domain/mahjong/recommender.js'
import { countTiles } from '../../src/domain/mahjong/tiles.js'

const hand = ['1w', '2w', '3w', '4w', '5w', '6w', '7w', '8w', '9w', '4s', '5s', '6s', '8t', '9t']

describe('recommendDiscards', () => {
  it('discards the missing suit before other suits', () => {
    const result = recommendDiscards({
      hand, missingSuit: 't', visibleTiles: [], opponentMissingSuits: ['w', 's', 'w'], turn: 2,
    })

    expect(result[0].tile.endsWith('t')).toBe(true)
    expect(result).toHaveLength(3)
    expect(result[0].reasons.length).toBeGreaterThan(0)
  })

  it('reports unique candidates with the complete public score fields', () => {
    const result = recommendDiscards({
      hand: [...hand.slice(0, -1), '8t'], missingSuit: 't', visibleTiles: [],
      opponentMissingSuits: ['w', 's', 'w'], turn: 2,
    })

    expect(new Set(result.map(({ tile }) => tile)).size).toBe(3)
    for (const item of result) {
      expect(item).toEqual({
        tile: expect.any(String), score: expect.any(Number), distance: expect.any(Number),
        effectiveCount: expect.any(Number), remainingCount: expect.any(Number),
        risk: expect.any(Number), reasons: expect.any(Array),
      })
      expect(item.reasons.every((reason) => /[\u3400-\u9fff]/u.test(reason))).toBe(true)
    }
  })

  it('reduces remaining effective copies when those tiles are visible', () => {
    const context = {
      hand, missingSuit: 't', visibleTiles: [], opponentMissingSuits: ['w', 's', 'w'], turn: 2,
    }
    const initial = recommendDiscards(context)
    const candidate = initial.find(({ tile }) => tile === '8t')
    const remainingHand = [...hand]
    remainingHand.splice(remainingHand.indexOf('8t'), 1)
    const visibleTiles = effectiveDraws(remainingHand, countTiles(hand))
      .flatMap(({ tile, remaining }) => Array(remaining).fill(tile))
    const updated = recommendDiscards({ ...context, visibleTiles })
    const updatedCandidate = updated.find(({ tile }) => tile === '8t')

    expect(candidate.remainingCount).toBeGreaterThan(0)
    expect(updatedCandidate.remainingCount).toBe(0)
    expect(updatedCandidate.score).toBeLessThan(candidate.score)
  })

  it('increases risk later when more opponents can use that suit', () => {
    const context = {
      hand, missingSuit: 't', visibleTiles: [], opponentMissingSuits: ['w', 's', 'w'], turn: 2,
    }
    const early = recommendDiscards(context)
    const late = recommendDiscards({ ...context, turn: 10, opponentMissingSuits: ['w', 'w', 'w'] })
    const safe = recommendDiscards({ ...context, turn: 10, opponentMissingSuits: ['t', 't', 't'] })

    expect(late[0].risk).toBeGreaterThan(early[0].risk)
    expect(safe.find(({ tile }) => tile === late[0].tile).risk).toBe(0)
    expect(late[0].risk).toBeLessThanOrEqual(40)
  })

  it('sorts equal scores by tile identifier and returns fewer than three for a small hand', () => {
    const result = recommendDiscards({
      hand: ['1w', '1t'], missingSuit: 's', visibleTiles: [],
      opponentMissingSuits: ['w', 't', 's'], turn: 1,
    })

    expect(result.map(({ tile }) => tile)).toEqual(['1t', '1w'])
  })

  it('applies the defined missing-suit, distance, effective-draw, and risk weights', () => {
    const result = recommendDiscards({
      hand, missingSuit: 't', visibleTiles: [], opponentMissingSuits: ['w', 's', 'w'], turn: 2,
    })
    const missing = result.find(({ tile }) => tile === '8t')

    expect(missing.score).toBe(
      1000 + (analyzeHand(hand).distance - missing.distance) * 120 +
      missing.effectiveCount * 12 + missing.remainingCount * 3 - missing.risk,
    )
  })

  it('rewards an isolated terminal', () => {
    const result = recommendDiscards({
      hand: ['1w'], missingSuit: 's', visibleTiles: [],
      opponentMissingSuits: ['w', 't', 's'], turn: 1,
    })

    expect(result[0].score).toBe(8)
  })

  it('penalizes breaking a complete sequence', () => {
    const meldHand = ['1w', '2w', '3w']
    const result = recommendDiscards({
      hand: meldHand, missingSuit: 's', visibleTiles: [],
      opponentMissingSuits: ['w', 't', 's'], turn: 1,
    })
    const first = result.find(({ tile }) => tile === '1w')

    expect(first.score).toBe(
      (analyzeHand(meldHand).distance - first.distance) * 120 +
      first.effectiveCount * 12 + first.remainingCount * 3 - 25,
    )
  })

  it('does not penalize a duplicate discard when the complete meld survives', () => {
    const duplicateHand = ['1w', '2w', '2w', '3w']
    const result = recommendDiscards({
      hand: duplicateHand, missingSuit: 's', visibleTiles: [],
      opponentMissingSuits: ['w', 't', 's'], turn: 1,
    })
    const duplicate = result.find(({ tile }) => tile === '2w')

    expect(duplicate.score).toBe(
      (analyzeHand(duplicateHand).distance - duplicate.distance) * 120 +
      duplicate.effectiveCount * 12 + duplicate.remainingCount * 3,
    )
    expect(duplicate.reasons).not.toContain('拆出完整顺子或刻子')
  })

  it('supports a concealed hand reduced by an exposed meld', () => {
    const result = recommendDiscards({
      hand: ['1t','2t','3t','4t','5t','6t','7t','8t','9t','5w','5w'],
      meldCount: 1, missingSuit: 's', visibleTiles: [], opponentMissingSuits: [], turn: 3,
    })
    expect(result).toHaveLength(3)
    const remaining = ['1t','2t','3t','4t','5t','6t','7t','8t','9t','5w','5w']
    remaining.splice(remaining.indexOf(result[0].tile), 1)
    expect(result[0].distance).toBe(analyzeHand(remaining, 1).distance)
  })
})
