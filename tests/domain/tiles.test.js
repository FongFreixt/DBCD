import { describe, expect, it } from 'vitest'
import { TILE_IDS, countTiles, parseTile, validateHand } from '../../src/domain/mahjong/tiles.js'

describe('tiles', () => {
  it('defines 27 suited Sichuan tiles', () => {
    expect(TILE_IDS).toHaveLength(27)
    expect(TILE_IDS).toEqual(expect.arrayContaining(['1w', '9w', '1t', '9t', '1s', '9s']))
  })

  it('parses a tile identifier', () => {
    expect(parseTile('7t')).toEqual({ suit: 't', rank: 7 })
  })

  it('rejects identifiers outside the canonical tile set', () => {
    expect(() => parseTile('0w')).toThrow()
    expect(() => parseTile('1z')).toThrow()
  })

  it('counts each tile in a hand', () => {
    expect(countTiles(['1w', '1w', '2t'])).toEqual(new Map([['1w', 2], ['2t', 1]]))
  })

  it('rejects five identical tiles', () => {
    expect(validateHand(['1w', '1w', '1w', '1w', '1w']).valid).toBe(false)
  })

  it('reports unknown identifiers and an unexpected hand size', () => {
    const result = validateHand(['1w', 'bad'], 3)
    expect(result.valid).toBe(false)
    expect(result.errors).toHaveLength(2)
  })

  it('accepts a correctly sized hand with legal tile counts', () => {
    expect(validateHand(['1w', '1w', '2t'], 3)).toEqual({ valid: true, errors: [] })
  })
})
