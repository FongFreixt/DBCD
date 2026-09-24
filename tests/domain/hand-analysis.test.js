import { describe, expect, it } from 'vitest'
import { analyzeHand, effectiveDraws } from '../../src/domain/mahjong/hand-analysis.js'

describe('hand analysis', () => {
  it('recognizes a completed standard hand', () => {
    const hand = ['1w', '2w', '3w', '4w', '5w', '6w', '7w', '8w', '9w', '2t', '2t', '2t', '5s', '5s']

    expect(analyzeHand(hand).distance).toBe(-1)
  })

  it('reports a hand waiting for one tile as distance zero', () => {
    const hand = ['1w', '2w', '3w', '4w', '5w', '6w', '7w', '8w', '9w', '2t', '2t', '5s', '5s']

    expect(analyzeHand(hand).distance).toBe(0)
  })

  it('counts an existing open meld toward the four required melds', () => {
    const concealedTiles = ['1w', '2w', '3w', '4w', '5w', '6w', '7w', '8w', '9w', '5s', '5s']

    expect(analyzeHand(concealedTiles, 1).distance).toBe(-1)
  })

  it('reports remaining effective tiles and their resulting distance', () => {
    const hand = ['1w', '2w', '3w', '4w', '5w', '6w', '7w', '8w', '9w', '2t', '2t', '5s', '5s']
    const draws = effectiveDraws(hand, new Map([['2t', 3]]))

    expect(draws.find((item) => item.tile === '2t')).toEqual({
      tile: '2t',
      remaining: 1,
      nextDistance: -1,
    })
  })

  it('excludes exhausted tile types from effective draws', () => {
    const hand = ['1w', '2w', '3w', '4w', '5w', '6w', '7w', '8w', '9w', '2t', '2t', '5s', '5s']
    const draws = effectiveDraws(hand, new Map([['2t', 4]]))

    expect(draws.some((item) => item.tile === '2t')).toBe(false)
  })
})
