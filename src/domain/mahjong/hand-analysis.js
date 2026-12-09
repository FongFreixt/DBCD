import { TILE_IDS, countTiles } from './tiles.js'

const TILE_INDEX = new Map(TILE_IDS.map((tile, index) => [tile, index]))
const SUIT_CACHE = new Map()

// For a single suit (9 ranks), compute max achievable partials for every
// (melds in 0..4, pair in 0..1) combination. Suits are independent, so
// decoupling + memoizing shrinks shanten analysis by >100x while remaining exact.
function analyzeSuit(row) {
  const cacheKey = row.join('')
  const cached = SUIT_CACHE.get(cacheKey)
  if (cached) return cached

  const bestPartials = new Int8Array(10).fill(-1)
  const visited = new Set()

  function search(rank, melds, pair, partials) {
    while (rank < 9 && row[rank] === 0) rank++
    if (rank >= 9) {
      const slot = melds * 2 + pair
      if (partials > bestPartials[slot]) bestPartials[slot] = partials
      return
    }
    const stateKey = `${row.join('')}|${melds}|${pair}|${partials}`
    if (visited.has(stateKey)) return
    visited.add(stateKey)

    if (melds < 4) {
      if (row[rank] >= 3) {
        row[rank] -= 3
        search(rank, melds + 1, pair, partials)
        row[rank] += 3
      }
      if (rank <= 6 && row[rank + 1] > 0 && row[rank + 2] > 0) {
        row[rank]--; row[rank + 1]--; row[rank + 2]--
        search(rank, melds + 1, pair, partials)
        row[rank]++; row[rank + 1]++; row[rank + 2]++
      }
    }

    if (row[rank] >= 2) {
      row[rank] -= 2
      if (!pair) search(rank, melds, 1, partials)
      if (melds + partials < 4) search(rank, melds, pair, partials + 1)
      row[rank] += 2
    }

    if (melds + partials < 4) {
      if (rank + 1 <= 8 && row[rank + 1] > 0) {
        row[rank]--; row[rank + 1]--
        search(rank, melds, pair, partials + 1)
        row[rank]++; row[rank + 1]++
      }
      if (rank + 2 <= 8 && row[rank + 2] > 0) {
        row[rank]--; row[rank + 2]--
        search(rank, melds, pair, partials + 1)
        row[rank]++; row[rank + 2]++
      }
    }

    row[rank]--
    search(rank, melds, pair, partials)
    row[rank]++
  }

  search(0, 0, 0, 0)
  const entries = []
  for (let melds = 0; melds <= 4; melds++) {
    for (let pair = 0; pair <= 1; pair++) {
      const partials = bestPartials[melds * 2 + pair]
      if (partials >= 0) entries.push([melds, pair, partials])
    }
  }
  if (SUIT_CACHE.size < 20000) SUIT_CACHE.set(cacheKey, entries)
  return entries
}

export function analyzeHand(tiles, meldCount = 0) {
  const counts = [new Int8Array(9), new Int8Array(9), new Int8Array(9)]
  let totalTiles = 0
  for (const [tile, count] of countTiles(tiles)) {
    const index = TILE_INDEX.get(tile)
    if (index === undefined) throw new TypeError(`Unknown tile identifier: ${String(tile)}`)
    if (count > 4) throw new RangeError(`Tile ${tile} appears more than four times`)
    counts[Math.floor(index / 9)][index % 9] = count
    totalTiles += count
  }

  if (!Number.isInteger(meldCount) || meldCount < 0 || meldCount > 4) {
    throw new RangeError('meldCount must be an integer from 0 to 4')
  }

  const meldSlots = 4 - meldCount
  const [wEntries, tEntries, sEntries] = counts.map(analyzeSuit)
  let best = { distance: Infinity, melds: 0, pairs: 0, partials: 0 }

  for (const [mw, pw, tw] of wEntries) {
    if (mw > meldSlots) continue
    for (const [mt, pt, tt] of tEntries) {
      const mwt = mw + mt
      const pwt = pw + pt
      if (mwt > meldSlots || pwt > 1) continue
      for (const [ms, ps, ts] of sEntries) {
        const melds = mwt + ms
        const pairs = pwt + ps
        if (melds > meldSlots || pairs > 1) continue
        const totalMelds = meldCount + melds
        const usablePartials = Math.min(tw + tt + ts, 4 - totalMelds)
        const distance = 8 - 2 * totalMelds - pairs - usablePartials
        if (distance < best.distance ||
          (distance === best.distance && totalMelds > best.melds)) {
          best = { distance, melds: totalMelds, pairs, partials: usablePartials }
        }
      }
    }
  }

  if (meldCount === 0 && totalTiles >= 13) {
    let sevenPairs = 0
    for (const row of counts) for (let i = 0; i < 9; i++) sevenPairs += Math.floor(row[i] / 2)
    const sevenDistance = 6 - sevenPairs
    if (sevenDistance < best.distance) {
      best = { distance: sevenDistance, melds: 0, pairs: sevenPairs, partials: 0 }
    }
  }

  return best
}

export function effectiveDraws(tiles, visibleCounts, meldCount = 0, { missingSuit = null, currentDistance = null } = {}) {
  const baseDistance = currentDistance ?? analyzeHand(tiles, meldCount).distance
  const handCounts = countTiles(tiles)
  const draws = []

  for (const tile of TILE_IDS) {
    if (missingSuit && tile[1] === missingSuit) continue
    const remaining = 4 - (visibleCounts.get(tile) ?? 0)
    if (remaining <= 0 || (handCounts.get(tile) ?? 0) >= 4) continue

    const nextDistance = analyzeHand([...tiles, tile], meldCount).distance
    if (nextDistance < baseDistance) draws.push({ tile, remaining, nextDistance })
  }

  return draws
}
