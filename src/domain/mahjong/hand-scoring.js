import { TILE_IDS, countTiles, parseTile, validateHand } from './tiles.js'

const BASE_FAN = {
  plain: 1,
  big_pairs: 2,
  pure_suit: 3,
  concealed_seven_pairs: 3,
  clean_pairs: 4,
  '258_pairs': 4,
  clean_seven_pairs: 5,
  heavenly: 6,
  earthly: 6,
}

function fail(code, detail) {
  const error = new Error(detail ? `${code}: ${detail}` : code)
  error.code = code
  throw error
}

function flattenMelds(melds) {
  if (!Array.isArray(melds)) fail('INVALID_MELDS')
  const tiles = []
  for (const meld of melds) {
    if (!meld || !['pung', 'concealed_kong', 'point_kong', 'added_kong'].includes(meld.type) || !Array.isArray(meld.tiles)) {
      fail('INVALID_MELDS')
    }
    const expectedLength = meld.type === 'pung' ? 3 : 4
    if (meld.tiles.length !== expectedLength || meld.tiles.some(tile => tile !== meld.tiles[0])) fail('INVALID_MELDS')
    tiles.push(...meld.tiles)
  }
  return tiles
}

function removeStandardGroups(counts, groupsNeeded, groupsFound = 0) {
  const index = counts.findIndex(count => count > 0)
  if (index < 0) return groupsFound === groupsNeeded

  if (groupsFound < groupsNeeded && counts[index] >= 3) {
    counts[index] -= 3
    const complete = removeStandardGroups(counts, groupsNeeded, groupsFound + 1)
    counts[index] += 3
    if (complete) return true
  }

  const tile = TILE_IDS[index]
  const { suit, rank } = parseTile(tile)
  const second = TILE_IDS.indexOf(`${rank + 1}${suit}`)
  const third = TILE_IDS.indexOf(`${rank + 2}${suit}`)
  if (groupsFound < groupsNeeded && rank <= 7 && counts[second] > 0 && counts[third] > 0) {
    counts[index]--
    counts[second]--
    counts[third]--
    const complete = removeStandardGroups(counts, groupsNeeded, groupsFound + 1)
    counts[index]++
    counts[second]++
    counts[third]++
    if (complete) return true
  }
  return false
}

function isStandardWin(hand, meldCount) {
  const concealedGroups = 4 - meldCount
  if (concealedGroups < 0 || hand.length !== concealedGroups * 3 + 2) return false
  const counts = TILE_IDS.map(tile => countTiles(hand).get(tile) ?? 0)
  for (let pair = 0; pair < counts.length; pair++) {
    if (counts[pair] < 2) continue
    counts[pair] -= 2
    const complete = removeStandardGroups(counts, concealedGroups)
    counts[pair] += 2
    if (complete) return true
  }
  return false
}

function isSevenPairs(hand, meldCount) {
  if (meldCount !== 0 || hand.length !== 14) return false
  const counts = countTiles(hand)
  let pairCount = 0
  for (const count of counts.values()) {
    if (count % 2 !== 0 || count > 4) return false
    pairCount += count / 2
  }
  return pairCount === 7
}

function allTriplets(hand, melds) {
  if (melds.some(meld => meld.type === 'sequence')) return false
  const counts = countTiles(hand)
  let pairCount = 0
  let concealedTriplets = 0
  for (const count of counts.values()) {
    if (count === 2) pairCount++
    else if (count === 3) concealedTriplets++
    else return false
  }
  return pairCount === 1 && concealedTriplets + melds.length === 4
}

function deriveRootCount(allTiles) {
  return [...countTiles(allTiles).values()].filter(count => count === 4).length
}

function classifyBasePattern(hand, melds, winContext) {
  if (winContext.winEvent === 'heavenly') return 'heavenly'
  if (winContext.winEvent === 'earthly') return 'earthly'

  const allTiles = [...hand, ...flattenMelds(melds)]
  const suits = new Set(allTiles.map(tile => parseTile(tile).suit))
  const oneSuit = suits.size === 1

  if (isSevenPairs(hand, melds.length)) return oneSuit ? 'clean_seven_pairs' : 'concealed_seven_pairs'

  if (allTriplets(hand, melds)) {
    const all258 = allTiles.every(tile => [2, 5, 8].includes(parseTile(tile).rank))
    if (all258) return '258_pairs'
    if (oneSuit) return 'clean_pairs'
    return 'big_pairs'
  }

  if (oneSuit) return 'pure_suit'
  return 'plain'
}

function validateScoringHand(hand, melds) {
  if (!Array.isArray(hand) || !Array.isArray(melds)) fail('INVALID_HAND')
  const meldTiles = flattenMelds(melds)
  const allTiles = [...hand, ...meldTiles]
  const validation = validateHand(allTiles)
  if (!validation.valid) fail('INVALID_HAND', validation.errors.join(', '))
  if (!isStandardWin(hand, melds.length) && !isSevenPairs(hand, melds.length)) fail('HAND_NOT_WINNING')
}

export function classifyWinningHand({ hand, melds = [], winContext = {} }) {
  if (!winContext || typeof winContext !== 'object' || Array.isArray(winContext)) fail('INVALID_WIN_CONTEXT')
  validateScoringHand(hand, melds)

  const basePattern = classifyBasePattern(hand, melds, winContext)
  const baseFan = BASE_FAN[basePattern]
  const rootCount = deriveRootCount([...hand, ...flattenMelds(melds)])
  const kongAddOn = winContext.kongAddOn === true ||
    ['kong_flower', 'kong_discard', 'rob_kong'].includes(winContext.winEvent)
  const heavenly = basePattern === 'heavenly' || basePattern === 'earthly'
  const excludeAddOns = heavenly && winContext.heavenlyExcludesAddOns === true
  const addOnFan = excludeAddOns ? 0 : rootCount + (kongAddOn ? 1 : 0)
  const totalFan = baseFan + addOnFan

  return {
    basePattern,
    baseFan,
    rootCount: excludeAddOns ? 0 : rootCount,
    addOnFan,
    totalFan,
    multiplier: 2n ** BigInt(totalFan - 1),
  }
}

export function calculateMaxReadyFan({ hand, melds = [], missingSuit, options = {} }) {
  if (!Array.isArray(hand) || !['w', 't', 's'].includes(missingSuit)) fail('INVALID_READY_HAND')
  if ([...hand, ...flattenMelds(melds)].some(tile => parseTile(tile).suit === missingSuit)) return null
  const candidates = options.remainingTiles ?? TILE_IDS
  if (!Array.isArray(candidates)) fail('INVALID_READY_HAND')
  let best = null

  for (const tile of [...new Set(candidates)].sort()) {
    if (!TILE_IDS.includes(tile) || parseTile(tile).suit === missingSuit) continue
    if ((countTiles(hand).get(tile) ?? 0) + flattenMelds(melds).filter(item => item === tile).length >= 4) continue
    let pattern
    try {
      pattern = classifyWinningHand({
        hand: [...hand, tile], melds,
        winContext: { heavenlyExcludesAddOns: options.heavenlyExcludesAddOns },
      })
    } catch (error) {
      if (error.code === 'HAND_NOT_WINNING' || error.code === 'INVALID_HAND') continue
      throw error
    }
    if (!best || pattern.totalFan > best.totalFan ||
      (pattern.totalFan === best.totalFan && tile < best.tile)) {
      best = { tile, pattern: pattern.basePattern, totalFan: pattern.totalFan }
    }
  }
  return best
}
