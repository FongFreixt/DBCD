function scoringError(code, detail) {
  const error = new Error(detail ? `${code}: ${detail}` : code)
  error.name = code
  error.code = code
  return error
}

function safeInteger(value) {
  if (!Number.isSafeInteger(value)) throw scoringError('INVALID_AMOUNT')
  return value
}

function add(left, right) {
  return safeInteger(left + right)
}

export function assertBalanced(lines) {
  let total = 0
  for (const line of lines) total = add(total, safeInteger(line.finalScore))
  if (total !== 0) throw scoringError('SCORE_NOT_BALANCED')
  return true
}

export function applyAdjustments(lines, adjustments = {}) {
  const playerIds = new Set(lines.map((line) => line.playerId))
  for (const [playerId, amount] of Object.entries(adjustments)) {
    if (!playerIds.has(playerId)) throw scoringError('UNKNOWN_PLAYER', playerId)
    safeInteger(amount)
  }

  return lines.map((line) => {
    const adjustment = safeInteger(adjustments[line.playerId] ?? 0)
    return {
      ...line,
      adjustment,
      finalScore: add(safeInteger(line.autoScore), adjustment),
    }
  })
}

export function calculateSettlement({ players, events, baseScore, maxFan }) {
  if (!Array.isArray(players) || new Set(players).size !== players.length ||
      players.some((id) => typeof id !== 'string' || !id)) {
    throw scoringError('INVALID_PLAYERS')
  }
  if (!Array.isArray(events)) throw scoringError('INVALID_EVENTS')
  if (!Number.isSafeInteger(baseScore) || baseScore <= 0 ||
      !Number.isSafeInteger(maxFan) || maxFan < 0) {
    throw scoringError('INVALID_SCORING_RULES')
  }

  const lines = players.map((playerId) => ({
    playerId, autoScore: 0, adjustment: 0, finalScore: 0,
    wins: 0, selfDraws: 0, discards: 0,
  }))
  const byId = new Map(lines.map((line) => [line.playerId, line]))
  const winners = new Set()

  function player(playerId) {
    const line = byId.get(playerId)
    if (!line) throw scoringError('UNKNOWN_PLAYER', String(playerId))
    return line
  }

  function transfer(fromId, toId, amount) {
    const from = player(fromId)
    const to = player(toId)
    safeInteger(amount)
    if (amount < 0) throw scoringError('INVALID_AMOUNT')
    if (fromId === toId) throw scoringError('INVALID_TRANSFER')
    from.autoScore = add(from.autoScore, -amount)
    to.autoScore = add(to.autoScore, amount)
  }

  function points(fan) {
    if (!Number.isSafeInteger(fan) || fan < 0) throw scoringError('INVALID_FAN')
    return safeInteger(baseScore * 2 ** Math.min(fan, maxFan))
  }

  for (const event of events) {
    if (event.type === 'self_draw' || event.type === 'discard_win') {
      const winner = player(event.winnerId)
      if (winners.has(event.winnerId)) throw scoringError('DUPLICATE_WINNER', event.winnerId)
      const amount = points(event.fan)

      if (event.type === 'self_draw') {
        if (!Array.isArray(event.activePlayerIds) ||
            new Set(event.activePlayerIds).size !== event.activePlayerIds.length) {
          throw scoringError('INVALID_ACTIVE_PLAYERS')
        }
        for (const opponentId of event.activePlayerIds) {
          player(opponentId)
          if (opponentId !== event.winnerId) transfer(opponentId, event.winnerId, amount)
        }
        winner.selfDraws++
      } else {
        const loser = player(event.loserId)
        transfer(event.loserId, event.winnerId, amount)
        loser.discards++
      }
      winner.wins++
      winners.add(event.winnerId)
    } else if (event.type === 'kong') {
      if (!Array.isArray(event.transfers)) throw scoringError('INVALID_TRANSFERS')
      for (const item of event.transfers) {
        const line = player(item.playerId)
        line.autoScore = add(line.autoScore, safeInteger(item.amount))
      }
    } else {
      throw scoringError('UNKNOWN_EVENT', String(event.type))
    }
  }

  for (const line of lines) line.finalScore = line.autoScore
  assertBalanced(lines)
  return lines
}
