import { calculateMaxReadyFan } from './hand-scoring.js'

function scoringError(code, detail) {
  const error = new Error(detail ? `${code}: ${detail}` : code)
  error.code = code
  return error
}

function asBigInt(value, code = 'INVALID_AMOUNT') {
  if (typeof value === 'bigint') return value
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value)
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return BigInt(value)
  throw scoringError(code)
}

function fanMultiplier(totalFan) {
  if (!Number.isSafeInteger(totalFan) || totalFan < 1) throw scoringError('INVALID_FAN')
  return 2n ** BigInt(totalFan - 1)
}

function sumScore(lines) {
  return lines.reduce((sum, line) => sum + asBigInt(line.finalScore), 0n)
}

export function assertBalanced(lines) {
  if (!Array.isArray(lines) || sumScore(lines) !== 0n) throw scoringError('SCORE_NOT_BALANCED')
  return true
}

export function calculateSettlement({ players, events, baseScore }) {
  if (!Array.isArray(players) || players.length !== 4 || new Set(players).size !== 4 ||
      players.some(id => typeof id !== 'string' || !id)) throw scoringError('INVALID_PLAYERS')
  if (!Array.isArray(events)) throw scoringError('INVALID_EVENTS')
  const base = asBigInt(baseScore, 'INVALID_SCORING_RULES')
  if (base <= 0n) throw scoringError('INVALID_SCORING_RULES')

  const lines = players.map(playerId => ({
    playerId, autoScore: 0n, finalScore: 0n, wins: 0, selfDraws: 0, discards: 0,
    kongScore: 0n, drawScore: 0n, winDetails: [], scoreRecords: [],
  }))
  const byId = new Map(lines.map(line => [line.playerId, line]))
  const winners = new Set()
  const kongs = new Map()
  const player = id => {
    const line = byId.get(id)
    if (!line) throw scoringError('UNKNOWN_PLAYER', String(id))
    return line
  }
  const transfer = (fromId, toId, amount, category = 'win') => {
    const from = player(fromId)
    const to = player(toId)
    const value = asBigInt(amount)
    if (value < 0n) throw scoringError('INVALID_AMOUNT')
    if (fromId === toId) throw scoringError('INVALID_TRANSFER')
    from.autoScore -= value
    to.autoScore += value
    from.scoreRecords.push({ type: 'debit', category, playerId: toId, amount: value.toString() })
    to.scoreRecords.push({ type: 'credit', category, playerId: fromId, amount: value.toString() })
    if (category === 'kong') {
      from.kongScore -= value
      to.kongScore += value
    } else if (category === 'draw') {
      from.drawScore -= value
      to.drawScore += value
    }
  }
  const winPoints = totalFan => base * fanMultiplier(totalFan)
  const validateActive = activeIds => {
    if (!Array.isArray(activeIds) || new Set(activeIds).size !== activeIds.length || activeIds.length < 2) {
      throw scoringError('INVALID_ACTIVE_PLAYERS')
    }
    for (const id of activeIds) {
      player(id)
      if (winners.has(id)) throw scoringError('PLAYER_ALREADY_OUT')
    }
  }
  const recordWin = winnerId => {
    const winner = player(winnerId)
    if (winners.has(winnerId)) throw scoringError('DUPLICATE_WINNER')
    winner.wins++
    winners.add(winnerId)
    return winner
  }
  const addWinDetail = (winner, event) => {
    winner.winDetails.push(event.pattern ? {
      basePattern: event.pattern.basePattern,
      rootCount: event.pattern.rootCount,
      addOnFan: event.pattern.addOnFan,
      totalFan: String(event.pattern.totalFan),
      multiplier: event.pattern.multiplier.toString(),
    } : { basePattern: '', rootCount: 0, addOnFan: 0, totalFan: String(event.totalFan),
      multiplier: fanMultiplier(event.totalFan).toString() })
  }
  const validateNoClientAmounts = event => {
    if (Object.hasOwn(event, 'transfers') || Object.hasOwn(event, 'amount') || Object.hasOwn(event, 'points')) {
      throw scoringError('INVALID_KONG_EVENT')
    }
  }

  for (const event of events) {
    if (!event || typeof event !== 'object') throw scoringError('INVALID_EVENT')
    if (event.type === 'self_draw') {
      validateActive(event.activePlayerIds)
      if (!event.activePlayerIds.includes(event.winnerId)) throw scoringError('INVALID_ACTIVE_PLAYERS')
      const winner = recordWin(event.winnerId)
      addWinDetail(winner, event)
      const amount = winPoints(event.totalFan)
      for (const id of event.activePlayerIds) if (id !== event.winnerId) transfer(id, event.winnerId, amount)
      winner.selfDraws++
    } else if (event.type === 'discard_win') {
      const loser = player(event.loserId)
      if (winners.has(loser.playerId)) throw scoringError('PLAYER_ALREADY_OUT')
      const winner = recordWin(event.winnerId)
      addWinDetail(winner, event)
      transfer(loser.playerId, winner.playerId, winPoints(event.totalFan))
      loser.discards++
    } else if (event.type === 'rob_kong') {
      const actor = player(event.kongActorId)
      if (winners.has(actor.playerId)) throw scoringError('PLAYER_ALREADY_OUT')
      const winner = recordWin(event.winnerId)
      addWinDetail(winner, event)
      transfer(actor.playerId, winner.playerId, winPoints(event.totalFan))
      actor.discards++
    } else if (event.type === 'kong') {
      validateNoClientAmounts(event)
      if (typeof event.kongId !== 'string' || !event.kongId || kongs.has(event.kongId)) throw scoringError('INVALID_KONG_EVENT')
      validateActive(event.activePlayerIds)
      const actor = player(event.actorId)
      if (!event.activePlayerIds.includes(actor.playerId)) throw scoringError('INVALID_KONG_EVENT')
      const transfers = []
      if (event.kind === 'point') {
        if (!event.activePlayerIds.includes(event.fromPlayerId) || event.fromPlayerId === actor.playerId) throw scoringError('INVALID_KONG_EVENT')
        transfers.push({ fromId: event.fromPlayerId, toId: actor.playerId, amount: base })
      } else if (event.kind === 'concealed' || event.kind === 'added') {
        for (const id of event.activePlayerIds) if (id !== actor.playerId) transfers.push({ fromId: id, toId: actor.playerId, amount: base })
      } else throw scoringError('INVALID_KONG_EVENT')
      let totalAmount = 0n
      for (const item of transfers) {
        transfer(item.fromId, item.toId, item.amount, 'kong')
        totalAmount += item.amount
      }
      kongs.set(event.kongId, { actorId: actor.playerId, transfers, totalAmount, redirected: false, winners: new Set() })
    } else if (event.type === 'kong_discard') {
      const kong = kongs.get(event.kongId)
      if (!kong || kong.winners.has(event.winnerId) || winners.has(kong.actorId)) throw scoringError('INVALID_KONG_EVENT')
      const winner = recordWin(event.winnerId)
      addWinDetail(winner, event)
      const actor = player(kong.actorId)
      const amount = winPoints(event.totalFan)
      // Transfer the full kong proceeds directly from the kong actor to each
      // winner so multi-wins remain symmetric, order-independent, and never
      // double-charge non-winning players or force earlier winners to pay later ones.
      transfer(kong.actorId, winner.playerId, kong.totalAmount, 'kong')
      transfer(actor.playerId, winner.playerId, amount)
      actor.discards++
      kong.redirected = true
      kong.winners.add(winner.playerId)
    } else if (event.type === 'wall_draw') {
      if (!Array.isArray(event.players) || event.players.length !== 4 ||
          new Set(event.players.map(item => item?.playerId)).size !== 4) throw scoringError('INVALID_WALL_DRAW')
      const ready = new Map()
      const flowerPigs = new Set()
      for (const state of event.players) {
        player(state.playerId)
        if (winners.has(state.playerId)) continue
        if (!Array.isArray(state.hand) || !Array.isArray(state.melds) || !['w', 't', 's'].includes(state.missingSuit)) {
          throw scoringError('INVALID_WALL_DRAW')
        }
        const handSuits = new Set(state.hand.map(tile => tile?.[1]))
        for (const meld of state.melds) for (const tile of meld.tiles ?? []) handSuits.add(tile?.[1])
        if ((handSuits.has('w') && handSuits.has('t') && handSuits.has('s')) || handSuits.has(state.missingSuit)) {
          flowerPigs.add(state.playerId)
        }
        const best = calculateMaxReadyFan({
          hand: state.hand, melds: state.melds, missingSuit: state.missingSuit,
          options: { heavenlyExcludesAddOns: event.heavenlyExcludesAddOns },
        })
        if (best) ready.set(state.playerId, best.totalFan)
      }
      for (const [readyId, totalFan] of ready) {
        const amount = winPoints(totalFan)
        for (const state of event.players) {
          const payerId = state.playerId
          if (payerId === readyId || winners.has(payerId)) continue
          if (flowerPigs.has(payerId)) transfer(payerId, readyId, amount, 'draw')
          if (!ready.has(payerId)) transfer(payerId, readyId, amount, 'draw')
        }
      }
    } else {
      throw scoringError('UNKNOWN_EVENT', String(event.type))
    }
  }

  for (const line of lines) {
    line.autoScore = line.autoScore.toString()
    line.finalScore = line.autoScore
    line.kongScore = line.kongScore.toString()
    line.drawScore = line.drawScore.toString()
  }
  assertBalanced(lines)
  return { lines, totalScore: '0' }
}
