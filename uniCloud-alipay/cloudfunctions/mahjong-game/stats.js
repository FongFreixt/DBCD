function nextStats(previous, line, maxScore, now, ownerId) {
  const base = previous ?? {
    owner_id: ownerId, player_id: line.playerId,
    total_rounds: 0, wins: 0, first_places: 0,
    self_draws: 0, discards: 0, total_score: '0',
    current_streak: 0, best_streak: 0, created_at: now
  }
  const won = line.wins > 0
  const currentStreak = won ? base.current_streak + 1 : 0
  return {
    ...base,
    total_rounds: base.total_rounds + 1,
    wins: base.wins + line.wins,
    first_places: base.first_places + Number(BigInt(maxScore) > 0n && BigInt(line.finalScore) === BigInt(maxScore)),
    self_draws: base.self_draws + line.selfDraws,
    discards: base.discards + line.discards,
    total_score: (BigInt(base.total_score ?? '0') + BigInt(line.finalScore)).toString(),
    current_streak: currentStreak,
    best_streak: Math.max(base.best_streak, currentStreak),
    updated_at: now
  }
}

module.exports = { nextStats }
