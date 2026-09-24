import { TILE_IDS, countTiles } from './tiles.js'

const TILE_INDEX = new Map(TILE_IDS.map((tile, index) => [tile, index]))

export function analyzeHand(tiles, meldCount = 0) {
  const counts = Array.from({ length: 3 }, () => Array(9).fill(0))
  for (const [tile, count] of countTiles(tiles)) {
    const index = TILE_INDEX.get(tile)
    if (index === undefined) throw new TypeError(`Unknown tile identifier: ${String(tile)}`)
    if (count > 4) throw new RangeError(`Tile ${tile} appears more than four times`)
    counts[Math.floor(index / 9)][index % 9] = count
  }

  if (!Number.isInteger(meldCount) || meldCount < 0 || meldCount > 4) {
    throw new RangeError('meldCount must be an integer from 0 to 4')
  }

  const meldSlots = 4 - meldCount
  const visited = new Set()
  let best = { distance: Infinity, melds: 0, pairs: 0, partials: 0 }

  function search(melds, pairs, partials) {
    const key = `${counts.map((suit) => suit.join('')).join('|')}|${melds}|${pairs}|${partials}`
    if (visited.has(key)) return
    visited.add(key)

    const suit = counts.find((row) => row.some((count) => count > 0))
    if (!suit) {
      const totalMelds = meldCount + melds
      const usablePartials = Math.min(partials, 4 - totalMelds)
      const distance = 8 - 2 * totalMelds - pairs - usablePartials
      if (distance < best.distance ||
        (distance === best.distance && totalMelds > best.melds)) {
        best = { distance, melds: totalMelds, pairs, partials: usablePartials }
      }
      return
    }

    const rank = suit.findIndex((count) => count > 0)
    if (melds < meldSlots) {
      if (suit[rank] >= 3) {
        suit[rank] -= 3
        search(melds + 1, pairs, partials)
        suit[rank] += 3
      }
      if (rank <= 6 && suit[rank + 1] && suit[rank + 2]) {
        suit[rank]--
        suit[rank + 1]--
        suit[rank + 2]--
        search(melds + 1, pairs, partials)
        suit[rank]++
        suit[rank + 1]++
        suit[rank + 2]++
      }
    }

    if (suit[rank] >= 2) {
      suit[rank] -= 2
      if (!pairs) search(melds, 1, partials)
      if (partials < meldSlots - melds) search(melds, pairs, partials + 1)
      suit[rank] += 2
    }

    if (partials < meldSlots - melds) {
      for (const offset of [1, 2]) {
        if (rank + offset > 8 || !suit[rank + offset]) continue
        suit[rank]--
        suit[rank + offset]--
        search(melds, pairs, partials + 1)
        suit[rank]++
        suit[rank + offset]++
      }
    }

    suit[rank]--
    search(melds, pairs, partials)
    suit[rank]++
  }

  search(0, 0, 0)
  return best
}

export function effectiveDraws(tiles, visibleCounts, meldCount = 0) {
  const currentDistance = analyzeHand(tiles, meldCount).distance
  const handCounts = countTiles(tiles)
  const draws = []

  for (const tile of TILE_IDS) {
    const remaining = 4 - (visibleCounts.get(tile) ?? 0)
    if (remaining <= 0 || (handCounts.get(tile) ?? 0) >= 4) continue

    const nextDistance = analyzeHand([...tiles, tile], meldCount).distance
    if (nextDistance < currentDistance) draws.push({ tile, remaining, nextDistance })
  }

  return draws
}
