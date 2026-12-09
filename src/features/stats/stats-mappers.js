const number = value => Number(value || 0)
const rate = (part, whole) => whole ? Number((part / whole * 100).toFixed(1)) : 0

function average(total, rounds) {
  if (!rounds) return 0
  const negative = total.startsWith('-')
  const magnitude = BigInt(total.replace(/^[+-]/, ''))
  const divisor = BigInt(rounds)
  const cents = (magnitude * 100n + divisor / 2n) / divisor
  return `${negative && cents !== 0n ? '-' : ''}${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`
}

export function mapStats(doc = {}) {
  const rounds = number(doc.total_rounds ?? doc.rounds)
  const wins = number(doc.wins)
  const scoreTotal = String(doc.total_score ?? doc.score_total ?? '0')
  return {
    playerId: doc.player_id,
    rounds, wins, firstPlaces: number(doc.first_places), selfDraws: number(doc.self_draws),
    discards: number(doc.discards), scoreTotal,
    winRate: rate(wins, rounds), firstPlaceRate: rate(number(doc.first_places), rounds),
    selfDrawRate: rate(number(doc.self_draws), wins), discardRate: rate(number(doc.discards), rounds),
    averageScore: average(scoreTotal, rounds),
    bestStreak: number(doc.best_streak),
  }
}

export function mapTrend(settlements = []) {
  return [...settlements].sort((a, b) =>
    number(a.created_at) - number(b.created_at) || number(a.sequence) - number(b.sequence))
    .map(item => ({ ...item, roundId: item.round_id, score: String(item.final_score ?? item.score ?? '0') }))
}
