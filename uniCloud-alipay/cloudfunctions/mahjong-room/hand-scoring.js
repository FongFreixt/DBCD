const TILE_IDS = ['w', 't', 's'].flatMap(suit => Array.from({ length: 9 }, (_, index) => `${index + 1}${suit}`))

const BASE_FAN = {
  plain: 1, big_pairs: 2, pure_suit: 3, concealed_seven_pairs: 3,
  clean_pairs: 4, '258_pairs': 4, clean_seven_pairs: 5,
  heavenly: 6, earthly: 6,
}

function fail(code, detail) {
  const error = new Error(detail ? `${code}: ${detail}` : code)
  error.code = code
  throw error
}

function parseTile(tile) {
  if (typeof tile !== 'string' || !/^[1-9][wts]$/.test(tile)) fail('INVALID_HAND')
  return { suit: tile[1], rank: Number(tile[0]) }
}

function countTiles(tiles) {
  const result = new Map()
  for (const tile of tiles) result.set(tile, (result.get(tile) ?? 0) + 1)
  return result
}

function flattenMelds(melds) {
  if (!Array.isArray(melds)) fail('INVALID_MELDS')
  const tiles = []
  for (const meld of melds) {
    if (!meld || !['pung', 'concealed_kong', 'point_kong', 'added_kong'].includes(meld.type) || !Array.isArray(meld.tiles)) fail('INVALID_MELDS')
    const expected = meld.type === 'pung' ? 3 : 4
    if (meld.tiles.length !== expected || meld.tiles.some(tile => tile !== meld.tiles[0])) fail('INVALID_MELDS')
    tiles.push(...meld.tiles)
  }
  return tiles
}

function removeGroups(counts, groupsNeeded, found = 0) {
  const index = counts.findIndex(count => count > 0)
  if (index < 0) return found === groupsNeeded
  if (found < groupsNeeded && counts[index] >= 3) {
    counts[index] -= 3
    const done = removeGroups(counts, groupsNeeded, found + 1)
    counts[index] += 3
    if (done) return true
  }
  const { suit, rank } = parseTile(TILE_IDS[index])
  const next = TILE_IDS.indexOf(`${rank + 1}${suit}`)
  const last = TILE_IDS.indexOf(`${rank + 2}${suit}`)
  if (found < groupsNeeded && rank <= 7 && counts[next] > 0 && counts[last] > 0) {
    counts[index]--; counts[next]--; counts[last]--
    const done = removeGroups(counts, groupsNeeded, found + 1)
    counts[index]++; counts[next]++; counts[last]++
    if (done) return true
  }
  return false
}

function isStandardWin(hand, meldCount) {
  const groups = 4 - meldCount
  if (groups < 0 || hand.length !== groups * 3 + 2) return false
  const handCounts = countTiles(hand)
  const counts = TILE_IDS.map(tile => handCounts.get(tile) ?? 0)
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] < 2) continue
    counts[i] -= 2
    const done = removeGroups(counts, groups)
    counts[i] += 2
    if (done) return true
  }
  return false
}

function isSevenPairs(hand, meldCount) {
  if (meldCount !== 0 || hand.length !== 14) return false
  let pairs = 0
  for (const count of countTiles(hand).values()) {
    if (count > 4 || count % 2) return false
    pairs += count / 2
  }
  return pairs === 7
}

function isAllTriplets(hand, melds) {
  if (melds.some(meld => meld.type === 'sequence')) return false
  let pairs = 0
  let sets = 0
  for (const count of countTiles(hand).values()) {
    if (count === 2) pairs++
    else if (count === 3 || count === 4) sets++
    else return false
  }
  return pairs === 1 && sets + melds.length === 4
}

function classifyBase(hand, melds, winContext) {
  if (winContext.winEvent === 'heavenly' || winContext.winEvent === 'earthly') return winContext.winEvent
  const allTiles = [...hand, ...flattenMelds(melds)]
  const suits = new Set(allTiles.map(tile => parseTile(tile).suit))
  const oneSuit = suits.size === 1
  if (isSevenPairs(hand, melds.length)) return oneSuit ? 'clean_seven_pairs' : 'concealed_seven_pairs'
  if (isAllTriplets(hand, melds)) {
    if (allTiles.every(tile => [2, 5, 8].includes(parseTile(tile).rank))) return '258_pairs'
    return oneSuit ? 'clean_pairs' : 'big_pairs'
  }
  return oneSuit ? 'pure_suit' : 'plain'
}

function classifyWinningHand({ hand, melds = [], winContext = {} }) {
  if (!Array.isArray(hand) || !Array.isArray(melds) || !winContext || typeof winContext !== 'object') fail('INVALID_HAND')
  const meldTiles = flattenMelds(melds)
  const allTiles = [...hand, ...meldTiles]
  const counts = countTiles(allTiles)
  if (allTiles.some(tile => !TILE_IDS.includes(tile)) || [...counts.values()].some(count => count > 4)) fail('INVALID_HAND')
  if (!isStandardWin(hand, melds.length) && !isSevenPairs(hand, melds.length)) fail('HAND_NOT_WINNING')
  const basePattern = classifyBase(hand, melds, winContext)
  const baseFan = BASE_FAN[basePattern]
  const rootCount = [...counts.values()].filter(count => count === 4).length
  const kongAddOn = winContext.kongAddOn === true || ['kong_flower', 'kong_discard', 'rob_kong'].includes(winContext.winEvent)
  const heavenly = basePattern === 'heavenly' || basePattern === 'earthly'
  const exclude = heavenly && winContext.heavenlyExcludesAddOns === true
  const addOnFan = exclude ? 0 : rootCount + Number(kongAddOn)
  const totalFan = baseFan + addOnFan
  return { basePattern, baseFan, rootCount: exclude ? 0 : rootCount, addOnFan, totalFan, multiplier: 2n ** BigInt(totalFan - 1) }
}

function calculateMaxReadyFan({ hand, melds = [], missingSuit, options = {} }) {
  if (!Array.isArray(hand) || !['w', 't', 's'].includes(missingSuit)) fail('INVALID_READY_HAND')
  const meldTiles = flattenMelds(melds)
  if ([...hand, ...meldTiles].some(tile => parseTile(tile).suit === missingSuit)) return null
  const candidates = options.remainingTiles ?? TILE_IDS
  if (!Array.isArray(candidates)) fail('INVALID_READY_HAND')
  let best = null
  for (const tile of [...new Set(candidates)].sort()) {
    if (!TILE_IDS.includes(tile) || parseTile(tile).suit === missingSuit) continue
    if ((countTiles(hand).get(tile) ?? 0) + meldTiles.filter(item => item === tile).length >= 4) continue
    try {
      const pattern = classifyWinningHand({ hand: [...hand, tile], melds,
        winContext: { heavenlyExcludesAddOns: options.heavenlyExcludesAddOns } })
      if (!best || pattern.totalFan > best.totalFan || (pattern.totalFan === best.totalFan && tile < best.tile)) {
        best = { tile, pattern: pattern.basePattern, totalFan: pattern.totalFan }
      }
    } catch (error) {
      if (!['HAND_NOT_WINNING', 'INVALID_HAND'].includes(error.code)) throw error
    }
  }
  return best
}

module.exports = { classifyWinningHand, calculateMaxReadyFan }
