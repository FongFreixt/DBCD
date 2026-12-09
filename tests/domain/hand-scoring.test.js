import { describe, expect, it } from 'vitest'
import { calculateMaxReadyFan, classifyWinningHand } from '../../src/domain/mahjong/hand-scoring.js'

const hand = (...groups) => groups.flatMap(([tile, count]) => Array(count).fill(tile))
const meld = (type, tile, count) => ({ type, tiles: Array(count).fill(tile) })

describe('user-defined unlimited-fan hand patterns', () => {
  it.each([
    ['平胡', hand(['1w', 1], ['2w', 1], ['3w', 1], ['4w', 1], ['5w', 1], ['6w', 1], ['7w', 1], ['8w', 1], ['9w', 1], ['1t', 1], ['2t', 1], ['3t', 1], ['5t', 2]), [], 1],
    ['对对胡', hand(['1w', 3], ['2w', 3], ['3w', 3], ['4t', 3], ['5t', 2]), [], 2],
    ['清一色', hand(['1w', 2], ['2w', 2], ['3w', 2], ['4w', 1], ['5w', 3], ['6w', 1], ['7w', 1], ['8w', 1], ['9w', 1]), [], 3],
    ['暗七对', hand(['1w', 2], ['2w', 2], ['3w', 2], ['4w', 2], ['5w', 2], ['6w', 2], ['7t', 2]), [], 3],
    ['清对', hand(['1w', 3], ['2w', 3], ['3w', 3], ['4w', 3], ['5w', 2]), [], 4],
    ['将对', hand(['2w', 3], ['5w', 3], ['8w', 3], ['2t', 3], ['5t', 2]), [], 4],
    ['清七对', hand(['1w', 2], ['2w', 2], ['3w', 2], ['4w', 2], ['5w', 2], ['6w', 2], ['7w', 2]), [], 5],
    ['杠后花', hand(['1w', 1], ['2w', 1], ['3w', 1], ['4w', 1], ['5w', 1], ['6w', 1], ['7w', 1], ['8w', 1], ['9w', 1], ['1t', 1], ['2t', 1], ['3t', 1], ['5t', 2]), [], 1, { winEvent: 'kong_flower' }],
  ])('%s uses its specified base fan', (label, tiles, melds, baseFan, winContext = {}) => {
    expect(classifyWinningHand({ hand: tiles, melds, winContext }).baseFan).toBe(baseFan)
  })

  it('uses combo values instead of adding their component base patterns', () => {
    const cleanTriplets = hand(['1w', 3], ['2w', 3], ['3w', 3], ['4w', 3], ['5w', 2])
    const cleanPairs = hand(['1w', 2], ['2w', 2], ['3w', 2], ['4w', 2], ['5w', 2], ['6w', 2], ['7w', 2])
    expect(classifyWinningHand({ hand: cleanTriplets, melds: [] })).toMatchObject({ basePattern: 'clean_pairs', baseFan: 4 })
    expect(classifyWinningHand({ hand: cleanPairs, melds: [] })).toMatchObject({ basePattern: 'clean_seven_pairs', baseFan: 5 })
  })

  it('counts every four-of-a-kind once, including a quad used as two seven pairs', () => {
    const result = classifyWinningHand({
      hand: hand(['1w', 4], ['2w', 4], ['3w', 2], ['4w', 2], ['5w', 2]),
      melds: [], winContext: { winEvent: 'kong_flower' },
    })
    expect(result).toMatchObject({ basePattern: 'clean_seven_pairs', baseFan: 5, rootCount: 2, addOnFan: 3, totalFan: 8, multiplier: 128n })
  })

  it.each([
    ['heavenly', { winEvent: 'heavenly' }],
    ['earthly', { winEvent: 'earthly' }],
  ])('uses six base fan for %s and applies the selected add-on rule', (_label, winContext) => {
    const tiles = hand(['1w', 4], ['2w', 2], ['3w', 2], ['4w', 2], ['5w', 2], ['6w', 2])
    const stacked = classifyWinningHand({ hand: tiles, melds: [], winContext: { ...winContext, kongAddOn: true } })
    const excluded = classifyWinningHand({ hand: tiles, melds: [], winContext: { ...winContext, kongAddOn: true, heavenlyExcludesAddOns: true } })
    expect(stacked).toMatchObject({ basePattern: winContext.winEvent, baseFan: 6, rootCount: 1, totalFan: 8, multiplier: 128n })
    expect(excluded).toMatchObject({ baseFan: 6, totalFan: 6, multiplier: 32n })
  })

  it('derives roots from the winning hand and exposed kongs, not caller totals', () => {
    const result = classifyWinningHand({
      hand: hand(['1w', 1], ['2w', 1], ['3w', 1], ['4w', 1], ['5w', 1], ['6w', 1], ['7w', 1], ['8w', 1], ['9w', 1], ['5t', 2]),
      melds: [meld('concealed_kong', '6t', 4)],
    })
    expect(result.rootCount).toBe(1)
  })

  it('finds the highest-fan legal wait rather than the first winning tile', () => {
    const result = calculateMaxReadyFan({
      hand: hand(['1w', 1], ['2w', 1], ['3w', 1], ['4w', 1], ['5w', 1], ['6w', 1], ['7w', 1], ['8w', 1], ['9w', 1], ['1t', 1], ['2t', 1], ['3t', 1], ['5t', 1]),
      melds: [], missingSuit: 's', options: { remainingTiles: ['5t', '5t', '5t', '4t', '4t', '4t'] },
    })
    expect(result.tile).toBe('5t')
    expect(result.totalFan).toBeGreaterThan(0)
  })
})
