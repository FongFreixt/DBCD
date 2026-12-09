import { analyzeHand, effectiveDraws } from './hand-analysis.js'
import { countTiles } from './tiles.js'

function completesMeld(tile, counts) {
  const rank = Number(tile[0])
  const suit = tile[1]
  if ((counts.get(tile) ?? 0) >= 3) return true

  for (let start = Math.max(1, rank - 2); start <= Math.min(rank, 7); start++) {
    if ([start, start + 1, start + 2].every((value) => (counts.get(`${value}${suit}`) ?? 0) > 0)) {
      return true
    }
  }
  return false
}

function isIsolatedTerminal(tile, counts) {
  const rank = Number(tile[0])
  if (rank !== 1 && rank !== 9) return false
  if ((counts.get(tile) ?? 0) !== 1) return false

  const suit = tile[1]
  const neighbors = rank === 1 ? [2, 3] : [7, 8]
  return neighbors.every((value) => !counts.get(`${value}${suit}`))
}

export function recommendDiscards({ hand, missingSuit, visibleTiles, opponentMissingSuits, turn, meldCount = 0 }) {
  const handCounts = countTiles(hand)
  const visibleCounts = countTiles([...hand, ...visibleTiles])
  const currentDistance = analyzeHand(hand, meldCount).distance

  const candidates = [...handCounts.keys()].map((tile) => {
    const remainingHand = [...hand]
    remainingHand.splice(remainingHand.indexOf(tile), 1)

    const distance = analyzeHand(remainingHand, meldCount).distance
    const excludeMissing = Boolean(missingSuit) && !remainingHand.some(value => value[1] === missingSuit)
    const draws = effectiveDraws(remainingHand, visibleCounts, meldCount, {
      missingSuit: excludeMissing ? missingSuit : null,
      currentDistance: distance,
    })
    const effectiveCount = draws.length
    const remainingCount = draws.reduce((total, draw) => total + draw.remaining, 0)
    const activeOpponents = opponentMissingSuits.filter((suit) => suit !== tile[1]).length
    const risk = Math.min(40, Math.max(0, turn - 1) * activeOpponents * 2)
    const missing = tile[1] === missingSuit
    const protectedMeld = completesMeld(tile, handCounts) &&
      !completesMeld(tile, countTiles(remainingHand))
    const isolatedTerminal = isIsolatedTerminal(tile, handCounts)
    const distanceGain = currentDistance - distance

    const score = (missing ? 1000 : 0) + distanceGain * 120 + effectiveCount * 12 +
      remainingCount * 3 - (protectedMeld ? 25 : 0) + (isolatedTerminal ? 8 : 0) - risk

    const reasons = []
    if (missing) reasons.push('优先打出定缺花色')
    if (distanceGain > 0) reasons.push(`向听数降低${distanceGain}`)
    else if (distanceGain < 0) reasons.push(`向听数增加${-distanceGain}`)
    else reasons.push('向听数不变')
    reasons.push(`有效进张${effectiveCount}种，估计剩余${remainingCount}张`)
    if (protectedMeld) reasons.push('拆出完整顺子或刻子')
    if (isolatedTerminal) reasons.push('孤张幺九牌')
    if (risk > 0) reasons.push(`出牌危险度${risk}`)

    return { tile, score, distance, effectiveCount, remainingCount, risk, reasons }
  })

  return candidates.sort((a, b) => b.score - a.score || a.tile.localeCompare(b.tile)).slice(0, 3)
}
