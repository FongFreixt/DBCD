const { calculateMaxReadyFan } = require('./hand-scoring')
const { classifyWinningHand } = require('./hand-scoring')

function scoreError(code, detail) {
  const error = new Error(detail ? `${code}: ${detail}` : code)
  error.code = code
  return error
}

function asBigInt(value, code = 'INVALID_AMOUNT') {
  if (typeof value === 'bigint') return value
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value)
  if (typeof value === 'string' && /^-?\d+$/.test(value)) return BigInt(value)
  throw scoreError(code)
}

function fanMultiplier(totalFan) {
  if (!Number.isSafeInteger(totalFan) || totalFan < 1) throw scoreError('INVALID_FAN')
  return 2n ** BigInt(totalFan - 1)
}

function assertBalanced(lines) {
  if (!Array.isArray(lines) || lines.reduce((sum, line) => sum + asBigInt(line.finalScore), 0n) !== 0n) {
    throw scoreError('SCORE_NOT_BALANCED')
  }
  return true
}

function calculateSettlement({ players, events, baseScore }) {
  if (!Array.isArray(players) || players.length !== 4 || new Set(players).size !== 4 ||
      players.some(id => typeof id !== 'string' || !id)) throw scoreError('INVALID_PLAYERS')
  if (!Array.isArray(events)) throw scoreError('INVALID_EVENTS')
  const base = asBigInt(baseScore, 'INVALID_SCORING_RULES')
  if (base <= 0n) throw scoreError('INVALID_SCORING_RULES')

  const lines = players.map(playerId => ({ playerId, autoScore: 0n, finalScore: 0n, wins: 0, selfDraws: 0, discards: 0,
    kongScore: 0n, drawScore: 0n, winDetails: [], scoreRecords: [] }))
  const byId = new Map(lines.map(line => [line.playerId, line]))
  const winners = new Set()
  const kongs = new Map()
  const player = id => {
    const line = byId.get(id)
    if (!line) throw scoreError('UNKNOWN_PLAYER', String(id))
    return line
  }
  const transfer = (fromId, toId, amount, category = 'win') => {
    const from = player(fromId)
    const to = player(toId)
    const value = asBigInt(amount)
    if (value < 0n) throw scoreError('INVALID_AMOUNT')
    if (fromId === toId) throw scoreError('INVALID_TRANSFER')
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
  const points = totalFan => base * fanMultiplier(totalFan)
  const validateActive = activeIds => {
    if (!Array.isArray(activeIds) || new Set(activeIds).size !== activeIds.length || activeIds.length < 2) throw scoreError('INVALID_ACTIVE_PLAYERS')
    for (const id of activeIds) {
      player(id)
      if (winners.has(id)) throw scoreError('PLAYER_ALREADY_OUT')
    }
  }
  const recordWin = winnerId => {
    const winner = player(winnerId)
    if (winners.has(winnerId)) throw scoreError('DUPLICATE_WINNER')
    winner.wins++
    winners.add(winnerId)
    return winner
  }
  const addWinDetail = (winner, event) => {
    winner.winDetails.push(event.pattern ? {
      basePattern: event.pattern.basePattern, rootCount: event.pattern.rootCount,
      addOnFan: event.pattern.addOnFan, totalFan: String(event.pattern.totalFan),
      multiplier: event.pattern.multiplier.toString(),
    } : { basePattern: '', rootCount: 0, addOnFan: 0, totalFan: String(event.totalFan),
      multiplier: fanMultiplier(event.totalFan).toString() })
  }

  for (const event of events) {
    if (!event || typeof event !== 'object') throw scoreError('INVALID_EVENT')
    if (event.type === 'self_draw') {
      validateActive(event.activePlayerIds)
      if (!event.activePlayerIds.includes(event.winnerId)) throw scoreError('INVALID_ACTIVE_PLAYERS')
      const winner = recordWin(event.winnerId)
      addWinDetail(winner, event)
      for (const id of event.activePlayerIds) if (id !== event.winnerId) transfer(id, event.winnerId, points(event.totalFan))
      winner.selfDraws++
    } else if (event.type === 'discard_win') {
      const loser = player(event.loserId)
      if (winners.has(loser.playerId)) throw scoreError('PLAYER_ALREADY_OUT')
      const winner = recordWin(event.winnerId)
      addWinDetail(winner, event)
      transfer(loser.playerId, winner.playerId, points(event.totalFan))
      loser.discards++
    } else if (event.type === 'rob_kong') {
      const actor = player(event.kongActorId)
      if (winners.has(actor.playerId)) throw scoreError('PLAYER_ALREADY_OUT')
      const winner = recordWin(event.winnerId)
      addWinDetail(winner, event)
      transfer(actor.playerId, winner.playerId, points(event.totalFan))
      actor.discards++
    } else if (event.type === 'kong') {
      if (Object.hasOwn(event, 'transfers') || Object.hasOwn(event, 'amount') || Object.hasOwn(event, 'points')) throw scoreError('INVALID_KONG_EVENT')
      if (typeof event.kongId !== 'string' || !event.kongId || kongs.has(event.kongId)) throw scoreError('INVALID_KONG_EVENT')
      validateActive(event.activePlayerIds)
      const actor = player(event.actorId)
      if (!event.activePlayerIds.includes(actor.playerId)) throw scoreError('INVALID_KONG_EVENT')
      const payments = []
      if (event.kind === 'point') {
        if (!event.activePlayerIds.includes(event.fromPlayerId) || event.fromPlayerId === actor.playerId) throw scoreError('INVALID_KONG_EVENT')
        payments.push({ fromId: event.fromPlayerId, toId: actor.playerId, amount: base })
      } else if (event.kind === 'concealed' || event.kind === 'added') {
        for (const id of event.activePlayerIds) if (id !== actor.playerId) payments.push({ fromId: id, toId: actor.playerId, amount: base })
      } else throw scoreError('INVALID_KONG_EVENT')
      let totalAmount = 0n
      for (const payment of payments) {
        transfer(payment.fromId, payment.toId, payment.amount, 'kong')
        totalAmount += payment.amount
      }
      kongs.set(event.kongId, { actorId: actor.playerId, payments, totalAmount, redirected: false, winners: new Set() })
    } else if (event.type === 'kong_discard') {
      const kong = kongs.get(event.kongId)
      if (!kong || kong.winners.has(event.winnerId) || winners.has(kong.actorId)) throw scoreError('INVALID_KONG_EVENT')
      const winner = recordWin(event.winnerId)
      addWinDetail(winner, event)
      const actor = player(kong.actorId)
      // Transfer full kong proceeds directly from the kong actor to each winner
      // so multi-wins stay symmetric, order-independent, and never double-charge bystanders.
      transfer(kong.actorId, winner.playerId, kong.totalAmount, 'kong')
      transfer(actor.playerId, winner.playerId, points(event.totalFan))
      actor.discards++
      kong.redirected = true
      kong.winners.add(winner.playerId)
    } else if (event.type === 'wall_draw') {
      if (!Array.isArray(event.players) || event.players.length !== 4 || new Set(event.players.map(item => item?.playerId)).size !== 4) throw scoreError('INVALID_WALL_DRAW')
      const ready = new Map()
      const flowerPigs = new Set()
      for (const state of event.players) {
        player(state.playerId)
        if (winners.has(state.playerId)) continue
        if (!Array.isArray(state.hand) || !Array.isArray(state.melds) || !['w', 't', 's'].includes(state.missingSuit)) throw scoreError('INVALID_WALL_DRAW')
        const suits = new Set(state.hand.map(tile => tile?.[1]))
        for (const meld of state.melds) for (const tile of meld.tiles ?? []) suits.add(tile?.[1])
        if ((suits.has('w') && suits.has('t') && suits.has('s')) || suits.has(state.missingSuit)) flowerPigs.add(state.playerId)
        const best = calculateMaxReadyFan({ hand: state.hand, melds: state.melds, missingSuit: state.missingSuit,
          options: { heavenlyExcludesAddOns: event.heavenlyExcludesAddOns } })
        if (best) ready.set(state.playerId, best.totalFan)
      }
      for (const [readyId, totalFan] of ready) {
        const amount = points(totalFan)
        for (const state of event.players) {
          const payerId = state.playerId
          if (payerId === readyId || winners.has(payerId)) continue
          if (flowerPigs.has(payerId)) transfer(payerId, readyId, amount, 'draw')
          if (!ready.has(payerId)) transfer(payerId, readyId, amount, 'draw')
        }
      }
    } else throw scoreError('UNKNOWN_EVENT', String(event.type))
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

function buildScoringEvents(actions, playerIds, game, round) {
  const events = []
  const active = new Set(playerIds)
  let lastDiscard = null
  let lastKongId = null
  let pendingKongActor = null
  let pendingKongKind = null
  let kongDiscardCandidate = null
  let kongReplacementDraw = false

  for (const action of actions) {
    if (action.action_type === 'discard') {
      lastDiscard = action
      kongReplacementDraw = false
      kongDiscardCandidate = pendingKongActor === action.player_id ? lastKongId : null
      if (pendingKongActor !== action.player_id) { pendingKongActor = null; pendingKongKind = null }
      continue
    }
    if (action.action_type === 'pung') {
      lastDiscard = null
      kongDiscardCandidate = null
      kongReplacementDraw = false
      pendingKongActor = null
      pendingKongKind = null
      continue
    }
    if (action.action_type === 'draw') {
      kongReplacementDraw = pendingKongActor === action.player_id
      lastDiscard = null
      kongDiscardCandidate = null
      if (!kongReplacementDraw) { pendingKongActor = null; pendingKongKind = null }
      continue
    }
    const fact = action.score_event
    if (!fact) continue

    if (action.action_type === 'kong') {
      const kongId = action._id
      const event = { type: 'kong', kongId, kind: fact.kind, actorId: action.player_id,
        activePlayerIds: [...active] }
      if (fact.kind === 'point') {
        if (!lastDiscard || lastDiscard.player_id === action.player_id) throw scoreError('INVALID_KONG_SEQUENCE')
        event.fromPlayerId = lastDiscard.player_id
      }
      events.push(event)
      lastKongId = kongId
      pendingKongActor = action.player_id
      pendingKongKind = fact.kind
      kongDiscardCandidate = null
      lastDiscard = null
      kongReplacementDraw = false
      continue
    }

    if (action.action_type === 'wall_draw') {
      events.push({ type: 'wall_draw', players: fact.players,
        heavenlyExcludesAddOns: game.heavenly_excludes_add_ons === true })
      continue
    }

    if (action.action_type !== 'win') continue
    const winnerId = action.player_id
    const missingSuit = round.missing_suits[winnerId]
    const hand = action.tiles ?? []
    const melds = fact.melds ?? action.melds ?? []
    if (hand.some(tile => tile[1] === missingSuit) || melds.some(meld => meld.tiles.some(tile => tile[1] === missingSuit))) {
      throw scoreError('WIN_WITH_MISSING_SUIT')
    }

    let winEvent = fact.type
    if (winEvent === 'self_draw') {
      if (kongReplacementDraw) winEvent = 'kong_flower'
      else if (action.sequence === 1 && winnerId === round.dealer_player_id) winEvent = 'heavenly'
    } else if (winEvent === 'discard_win' && lastDiscard?.sequence === 1 &&
        lastDiscard.player_id === round.dealer_player_id && winnerId !== round.dealer_player_id) {
      winEvent = 'earthly'
    }
    const pattern = classifyWinningHand({ hand, melds,
      winContext: { winEvent, heavenlyExcludesAddOns: game.heavenly_excludes_add_ons === true } })

    if (fact.type === 'self_draw') {
      events.push({ type: 'self_draw', winnerId, totalFan: pattern.totalFan, pattern, activePlayerIds: [...active] })
    } else if (fact.type === 'discard_win') {
      if (!lastDiscard || lastDiscard.player_id === winnerId) throw scoreError('INVALID_WIN_SEQUENCE')
      events.push({ type: 'discard_win', winnerId, loserId: lastDiscard.player_id, totalFan: pattern.totalFan, pattern })
    } else if (fact.type === 'kong_discard') {
      if (!lastDiscard || lastDiscard.player_id === winnerId || !kongDiscardCandidate || !pendingKongActor || lastDiscard.player_id !== pendingKongActor) {
        throw scoreError('INVALID_WIN_SEQUENCE')
      }
      events.push({ type: 'kong_discard', kongId: kongDiscardCandidate, winnerId, totalFan: pattern.totalFan, pattern })
    } else if (fact.type === 'rob_kong') {
      if (!lastKongId || !pendingKongActor || pendingKongActor === winnerId || pendingKongKind !== 'added') {
        throw scoreError('INVALID_WIN_SEQUENCE')
      }
      // Cancel the robbed added-kong payment so the robbed player does not collect kong income.
      const robbedKongIndex = events.findIndex(item => item.type === 'kong' && item.kongId === lastKongId)
      if (robbedKongIndex >= 0) events.splice(robbedKongIndex, 1)
      events.push({ type: 'rob_kong', winnerId, kongActorId: pendingKongActor, totalFan: pattern.totalFan, pattern })
    } else throw scoreError('INVALID_WIN_TYPE')

    active.delete(winnerId)
    if (active.size <= 1) break
  }
  return events
}

module.exports = { calculateSettlement, assertBalanced, buildScoringEvents }
