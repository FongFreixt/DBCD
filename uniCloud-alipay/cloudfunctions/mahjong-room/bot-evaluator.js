const SUITS = ['w', 't', 's']
const TILES = SUITS.flatMap(suit => Array.from({ length: 9 }, (_, index) => `${index + 1}${suit}`))
const SUIT_CACHE = new Map()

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
    const key = `${row.join('')}|${melds}|${pair}|${partials}`
    if (visited.has(key)) return
    visited.add(key)
    if (melds < 4) {
      if (row[rank] >= 3) {
        row[rank] -= 3; search(rank, melds + 1, pair, partials); row[rank] += 3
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
        row[rank]--; row[rank + 1]--; search(rank, melds, pair, partials + 1); row[rank]++; row[rank + 1]++
      }
      if (rank + 2 <= 8 && row[rank + 2] > 0) {
        row[rank]--; row[rank + 2]--; search(rank, melds, pair, partials + 1); row[rank]++; row[rank + 2]++
      }
    }
    row[rank]--; search(rank, melds, pair, partials); row[rank]++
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

function handDistance(hand, meldCount = 0) {
  const rows = [new Int8Array(9), new Int8Array(9), new Int8Array(9)]
  for (const tile of hand) {
    const suitIndex = SUITS.indexOf(tile[1])
    if (suitIndex >= 0) rows[suitIndex][Number(tile[0]) - 1]++
  }
  const slots = 4 - meldCount
  const [wEntries, tEntries, sEntries] = rows.map(analyzeSuit)
  let best = Infinity
  for (const [mw, pw, tw] of wEntries) {
    if (mw > slots) continue
    for (const [mt, pt, tt] of tEntries) {
      const mwt = mw + mt
      const pwt = pw + pt
      if (mwt > slots || pwt > 1) continue
      for (const [ms, ps, ts] of sEntries) {
        const melds = mwt + ms
        const pair = pwt + ps
        if (melds > slots || pair > 1) continue
        const distance = 8 - 2 * (meldCount + melds) - pair - Math.min(tw + tt + ts, slots - melds)
        if (distance < best) best = distance
      }
    }
  }
  if (meldCount === 0 && hand.length >= 13) {
    let pairs = 0
    for (const row of rows) for (let i = 0; i < 9; i++) pairs += Math.floor(row[i] / 2)
    best = Math.min(best, 6 - pairs)
  }
  return best
}

function chooseBotDiscard(state, player, options) {
  const candidates = options.map(option => option.tile)
  const visible = new Map(TILES.map(tile => [tile, player.hand.filter(value => value === tile).length]))
  for (const other of state.players) {
    for (const tile of other.discards) visible.set(tile, (visible.get(tile) || 0) + 1)
    for (const meld of other.melds) {
      // Never peek at opponents' concealed kong tiles; only own concealed kongs and public melds are visible.
      if (other.uid !== player.uid && meld.type === 'concealed_kong') continue
      for (const tile of meld.tiles) {
        visible.set(tile, (visible.get(tile) || 0) + 1)
      }
    }
  }
  const distanceCache = new Map()
  const distance = hand => {
    const key = [...hand].sort().join(',')
    if (!distanceCache.has(key)) distanceCache.set(key, handDistance(hand, player.melds.length))
    return distanceCache.get(key)
  }
  const missing = candidates.some(tile => tile[1] === player.missingSuit)
  let best = null
  for (const tile of candidates) {
    const hand = [...player.hand]
    hand.splice(hand.indexOf(tile), 1)
    const playable = hand.filter(value => value[1] !== player.missingSuit)
    const current = distance(playable)
    let effective = 0
    if (!missing) for (const draw of TILES) {
      if (draw[1] === player.missingSuit) continue
      const remaining = Math.max(0, 4 - (visible.get(draw) || 0))
      if (remaining && distance([...playable, draw]) < current) effective += remaining
    }
    // In the late game, avoid suits that several active opponents can still win on.
    const danger = state.discardCount > 24 ? state.players.filter(other =>
      other.uid !== player.uid && !other.won && other.missingSuit !== tile[1]).length : 0
    const score = -current * 1000 + effective * 10 - danger * 3
    if (!best || score > best.score || score === best.score && tile < best.tile) best = { tile, score }
  }
  return best.tile
}

module.exports = { chooseBotDiscard, handDistance }
