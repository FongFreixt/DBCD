const SUITS = ['w', 't', 's']
const SELECT_SUIT_TIMEOUT_MS = 20000
const DECISION_TIMEOUT_MS = 15000
const { classifyWinningHand } = require('./hand-scoring')
const { calculateSettlement } = require('./scoring')
const { chooseBotDiscard } = require('./bot-evaluator')
const TILE_IDS = SUITS.flatMap(suit => Array.from({ length: 9 }, (_, index) => `${index + 1}${suit}`))
const clone = value => JSON.parse(JSON.stringify(value))

function fail(code) {
  const error = new Error(code)
  error.code = code
  throw error
}

function seatFor(state, uid) {
  const player = state.players.find(player => player.uid === uid)
  if (!player) fail('UNKNOWN_PLAYER')
  return player
}

function createRound({ seatUids, baseScore = 6, random = Math.random, dice = null, exchangeThree = false, now = 0 } = {}) {
  if (!Array.isArray(seatUids) || seatUids.length !== 4 || new Set(seatUids).size !== 4 ||
    seatUids.some(uid => typeof uid !== 'string' || !uid.trim())) fail('INVALID_PLAYERS')
  if (!Number.isSafeInteger(Number(baseScore)) || Number(baseScore) <= 0) fail('INVALID_SCORING_RULES')
  if (dice !== null && (!Array.isArray(dice) || dice.length !== 2 || dice.some(value => !Number.isInteger(value) || value < 1 || value > 6))) fail('INVALID_DICE')
  const total = dice ? dice[0] + dice[1] : 1
  const dealer = dice ? (total - 1) % 4 : 0
  const exchangeDirection = dice ? ['clockwise', 'across', 'counterclockwise'][total % 3] : 'clockwise'
  const wall = TILE_IDS.flatMap(tile => [tile, tile, tile, tile])
  for (let index = wall.length - 1; index > 0; index--) {
    const other = Math.min(index, Math.max(0, Math.floor(random() * (index + 1))))
    ;[wall[index], wall[other]] = [wall[other], wall[index]]
  }
  const players = seatUids.map(uid => ({ uid, hand: [], melds: [], discards: [],
    missingSuit: null, won: false, winOrder: 0, lastKongId: null }))
  for (let deal = 0; deal < 13; deal++) for (let offset = 0; offset < 4; offset++) players[(dealer + offset) % 4].hand.push(wall.pop())
  players[dealer].hand.push(wall.pop())
  return { version: 0, baseScore: Number(baseScore), players, wall, current: dealer, dealer,
    dice, exchangeDirection, exchangeSelections: {}, exchangeReceived: {},
    phase: exchangeThree ? 'exchange3' : 'select_suit', deadlineAt: exchangeThree ? now + 30000 : null, lastEventSequence: 0,
    paused: false, pausedAt: null, pausedBy: null, pausedRemainingMs: null,
    endedReason: null, endedBy: null,
    pending: null, lastDiscard: null, kongSerial: 0, discardCount: 0,
    events: [], scores: ['0', '0', '0', '0'], finishedAt: null }
}

function legalActions(state, uid) {
  const player = seatFor(state, uid)
  if (player.won || state.phase === 'finished' || state.paused) return []
  if (state.phase === 'exchange3') return state.exchangeSelections?.[uid] ? [] : [{ type: 'exchange3' }]
  if (state.phase === 'select_suit') return player.missingSuit === null ? SUITS.map(suit => ({ type: 'select_suit', suit })) : []
  if (state.phase === 'claim') return state.pending.responses[uid] ? [] : clone(state.pending.choices[uid] || [])
  if (state.players[state.current].uid !== uid) return []
  if (state.phase === 'self_action') return [
    ...(pattern(player, null, selfContext(state)) ? [{ type: 'win' }] : []),
    ...(state.wall.length ? selfKongs(player) : []), { type: 'pass' },
  ]
  if (state.phase !== 'discard') return []
  const missing = player.hand.filter(tile => tile.endsWith(player.missingSuit))
  return [...new Set(missing.length ? missing : player.hand)].map(tile => ({ type: 'discard', tile }))
}

const count = (hand, tile) => hand.filter(value => value === tile).length
const active = state => state.players.filter(p => !p.won).map(p => p.uid)
const remove = (hand, tile, amount) => { for (let i = 0; i < amount; i++) hand.splice(hand.indexOf(tile), 1) }
function pattern(player, tile, winEvent) {
  const hand = tile ? [...player.hand, tile] : player.hand
  if ([...hand, ...player.melds.flatMap(m => m.tiles)].some(t => t.endsWith(player.missingSuit))) return null
  try { return classifyWinningHand({ hand, melds: player.melds, winContext: { winEvent } }) }
  catch (error) { if (['HAND_NOT_WINNING','INVALID_HAND'].includes(error.code)) return null; throw error }
}
const selfContext = state => state.players[state.current].lastKongId ? 'kong_flower' :
  state.current === state.dealer && state.discardCount === 0 ? 'heavenly' : ''
function selfKongs(player) {
  return [...new Set(player.hand)].filter(tile => !tile.endsWith(player.missingSuit) &&
    (count(player.hand, tile) === 4 ||
      player.melds.some(m => m.type === 'pung' && m.tiles[0] === tile))).map(tile => ({ type: 'kong', tile }))
}
function emit(state, type, actorUid, now, tile, scoreEvent) {
  const event = { sequence: ++state.lastEventSequence, type, actorUid, at: now,
    ...(tile ? { tile } : {}), ...(scoreEvent ? { scoreEvent } : {}) }
  state.events.push(event)
  return event
}
function score(state) {
  state.settlement = calculateSettlement({ players: state.players.map(p => p.uid),
    events: state.events.filter(e => e.scoreEvent).map(e => e.scoreEvent), baseScore: state.baseScore })
  state.scores = state.settlement.lines.map(l => l.finalScore)
}
function finish(state, now, wallDraw = false) {
  if (wallDraw) emit(state, 'wall_draw', null, now, null, { type: 'wall_draw', players: state.players.map(p => ({
    playerId: p.uid, hand: [...p.hand], melds: clone(p.melds), missingSuit: p.missingSuit,
  })) })
  state.phase = 'finished'; state.pending = null; state.deadlineAt = null; state.finishedAt = now
  score(state)
}
function setDecisionPhase(state, phase, now) {
  state.phase = phase
  state.deadlineAt = now + DECISION_TIMEOUT_MS
}
function setTurnPhase(state, now) {
  const player = state.players[state.current]
  setDecisionPhase(state, pattern(player, null, selfContext(state)) || (state.wall.length && selfKongs(player).length) ? 'self_action' : 'discard', now)
}
function draw(state, now) {
  if (!state.wall.length) { finish(state, now, true); return }
  state.players[state.current].hand.push(state.wall.pop())
  // Never put a drawn tile in a public event.
  emit(state, 'draw', state.players[state.current].uid, now)
  state.lastDiscard = null
  setTurnPhase(state, now)
}
function advance(state, from, now) {
  state.pending = null; state.players[from].lastKongId = null
  if (active(state).length <= 1) { finish(state, now); return }
  for (let offset = 1; offset <= 4; offset++) {
    const index = (from + offset) % 4
    if (!state.players[index].won) { state.current = index; break }
  }
  draw(state, now)
}
function win(state, index, from, tile, now, context, self = false) {
  const player = state.players[index]
  const result = pattern(player, self ? null : tile, context)
  if (!result) fail('INVALID_WIN')
  const fact = { winnerId: player.uid, totalFan: result.totalFan }
  if (self) Object.assign(fact, { type: 'self_draw', activePlayerIds: active(state) })
  else if (context === 'rob_kong') Object.assign(fact, { type: 'rob_kong', kongActorId: state.players[from].uid })
  else if (context === 'kong_discard') Object.assign(fact, { type: 'kong_discard', kongId: state.players[from].lastKongId })
  else Object.assign(fact, { type: 'discard_win', loserId: state.players[from].uid })
  emit(state, fact.type, player.uid, now, tile, fact)
  player.won = true; player.winOrder = state.players.filter(p => p.won).length
  score(state)
}
function upgradePungToKong(player, tile) {
  const meld = player.melds.find(m => m.type === 'pung' && m.tiles[0] === tile)
  if (!meld || count(player.hand, tile) < 1) fail('INVALID_KONG')
  remove(player.hand, tile, 1)
  meld.type = 'added_kong'; meld.tiles.push(tile)
}
function kong(state, index, tile, kind, from, now) {
  const player = state.players[index]
  if (kind === 'added') upgradePungToKong(player, tile)
  else {
    remove(player.hand, tile, kind === 'point' ? 3 : 4)
    player.melds.push({ type: `${kind}_kong`, tiles: Array(4).fill(tile) })
  }
  player.lastKongId = `kong-${++state.kongSerial}`
  const previousScore = BigInt(state.scores[index])
  const event = emit(state, 'kong', player.uid, now, kind === 'concealed' ? null : tile, { type: 'kong', kind, kongId: player.lastKongId,
    actorId: player.uid, activePlayerIds: active(state), ...(kind === 'point' ? { fromPlayerId: state.players[from].uid } : {}) })
  state.current = index; state.pending = null; score(state)
  event.scoreDelta = (BigInt(state.scores[index]) - previousScore).toString()
  draw(state, now)
}
function openClaims(state, from, tile, source, now) {
  const context = source === 'added_kong' ? 'rob_kong' : state.players[from].lastKongId ? 'kong_discard' :
    state.discardCount === 1 && from === state.dealer ? 'earthly' : ''
  const choices = {}
  for (let offset = 1; offset <= 3; offset++) {
    const p = state.players[(from + offset) % 4]
    if (p.won) continue
    const options = pattern(p, tile, context) ? [{ type: 'win' }] : []
    const canMeldSuit = !tile.endsWith(p.missingSuit)
    if (source !== 'added_kong' && canMeldSuit) {
      if (count(p.hand, tile) === 3 && state.wall.length) options.push({ type: 'kong', tile })
      if (count(p.hand, tile) >= 2) options.push({ type: 'pung' })
    }
    if (options.length) choices[p.uid] = [...options, { type: 'pass' }]
  }
  setDecisionPhase(state, 'claim', now)
  state.pending = { from, tile, source, context, choices, responses: {} }
  if (!Object.keys(choices).length) resolveClaims(state, now)
}
function resolveClaims(state, now) {
  const { from, tile, source, context, choices, responses } = state.pending
  if (Object.keys(choices).some(uid => !responses[uid])) return
  const seats = [1,2,3].map(offset => (from + offset) % 4)
  const winners = seats.filter(i => responses[state.players[i].uid]?.type === 'win')
  if (winners.length) {
    for (const i of winners) win(state, i, from, tile, now, context)
    if (source === 'added_kong') remove(state.players[from].hand, tile, 1)
    state.players[from].lastKongId = null
    advance(state, winners[winners.length - 1], now); return
  }
  if (source === 'added_kong') { kong(state, from, tile, 'added', null, now); return }
  state.players[from].lastKongId = null
  for (const i of seats) {
    const type = responses[state.players[i].uid]?.type
    if (type === 'kong') { kong(state, i, tile, 'point', from, now); return }
    if (type === 'pung') {
      const p = state.players[i]; remove(p.hand, tile, 2)
      p.melds.push({ type: 'pung', tiles: Array(3).fill(tile) })
      emit(state, 'pung', p.uid, now, tile)
      state.current = i; setDecisionPhase(state, 'discard', now); state.pending = null; state.lastDiscard = null
      return
    }
  }
  advance(state, from, now)
}
const PHASE_ACTIONS = {
  exchange3: ['exchange3'], select_suit: ['select_suit'], discard: ['discard'], self_action: ['win','kong','pass'],
  claim: ['win','kong','pung','pass'], finished: [],
}
function applyAction(source, uid, action, now) {
  if (source.paused) fail('ROOM_PAUSED')
  if (Number.isFinite(source.deadlineAt) && now >= source.deadlineAt) fail('DECISION_EXPIRED')
  return transitionAction(source, uid, action, now)
}

function pauseRound(source, actorUid, now) {
  seatFor(source, actorUid)
  if (!Number.isFinite(now)) fail('INVALID_ACTION')
  if (source.phase === 'finished') fail('ROOM_ALREADY_FINISHED')
  if (source.paused) fail('ROOM_ALREADY_PAUSED')
  const state = clone(source)
  const before = state.events.length
  state.pausedRemainingMs = Number.isFinite(state.deadlineAt) ? Math.max(0, state.deadlineAt - now) : null
  state.deadlineAt = null
  state.paused = true
  state.pausedAt = now
  state.pausedBy = actorUid
  emit(state, 'match_paused', actorUid, now)
  state.version++
  return { state, events: clone(state.events.slice(before)) }
}

function resumeRound(source, actorUid, now) {
  seatFor(source, actorUid)
  if (!Number.isFinite(now)) fail('INVALID_ACTION')
  if (source.phase === 'finished') fail('ROOM_ALREADY_FINISHED')
  if (!source.paused) fail('ROOM_NOT_PAUSED')
  const state = clone(source)
  const before = state.events.length
  state.deadlineAt = Number.isFinite(state.pausedRemainingMs) ? now + Math.max(1000, state.pausedRemainingMs) : null
  state.paused = false
  state.pausedAt = null
  state.pausedBy = null
  state.pausedRemainingMs = null
  emit(state, 'match_resumed', actorUid, now)
  state.version++
  return { state, events: clone(state.events.slice(before)) }
}

function endRound(source, actorUid, now) {
  seatFor(source, actorUid)
  if (!Number.isFinite(now)) fail('INVALID_ACTION')
  if (source.phase === 'finished') fail('ROOM_ALREADY_FINISHED')
  const state = clone(source)
  const before = state.events.length
  state.paused = false
  state.pausedAt = null
  state.pausedBy = null
  state.pausedRemainingMs = null
  state.pending = null
  state.deadlineAt = null
  state.phase = 'finished'
  state.finishedAt = now
  state.endedReason = 'host_ended'
  state.endedBy = actorUid
  emit(state, 'match_ended', actorUid, now)
  score(state)
  state.version++
  return { state, events: clone(state.events.slice(before)) }
}
function transitionAction(source, uid, action, now) {
  const player = seatFor(source, uid)
  if (!action || typeof action !== 'object' || !Number.isFinite(now) ||
    Object.keys(action).some(key => !['type','tile','suit','tiles'].includes(key))) fail('INVALID_ACTION')
  if (['discard','self_action'].includes(source.phase) && source.players[source.current].uid !== uid) fail('NOT_YOUR_TURN')
  if (source.phase === 'discard' && action.type === 'discard') {
    if (!player.hand.includes(action.tile)) fail('TILE_NOT_IN_HAND')
    if (player.hand.some(t => t.endsWith(player.missingSuit)) && !action.tile.endsWith(player.missingSuit)) fail('MISSING_SUIT_FIRST')
  }
  if (source.phase === 'exchange3' && action.type === 'exchange3') {
    if (Object.keys(action).length !== 2 || !Array.isArray(action.tiles) || action.tiles.length !== 3 ||
      action.tiles.some(tile => typeof tile !== 'string' || !TILE_IDS.includes(tile)) ||
      new Set(action.tiles.map(tile => tile[1])).size !== 1) fail('INVALID_EXCHANGE')
    const available = [...player.hand]
    for (const tile of action.tiles) {
      const index = available.indexOf(tile)
      if (index < 0) fail('TILE_NOT_IN_HAND')
      available.splice(index, 1)
    }
  }
  if (!PHASE_ACTIONS[source.phase]?.includes(action.type) || !legalActions(source, uid).some(a =>
    source.phase === 'exchange3' && action.type === 'exchange3' ||
    Object.keys(a).length === Object.keys(action).length && Object.keys(a).every(key => a[key] === action[key]))) fail('INVALID_ACTION')
  const state = clone(source), index = state.players.findIndex(p => p.uid === uid), p = state.players[index]
  const before = state.events.length
  if (state.phase === 'exchange3') {
    state.exchangeSelections[uid] = [...action.tiles]
    emit(state, 'exchange_selected', null, now)
    if (state.players.every(item => state.exchangeSelections[item.uid])) {
      // Seat indices advance from bottom to right in the table UI, which is
      // counterclockwise around the physical table.
      const offset = { clockwise: 3, across: 2, counterclockwise: 1 }[state.exchangeDirection]
      const incoming = state.players.map((_, index) => state.exchangeSelections[state.players[(index - offset + 4) % 4].uid])
      for (const item of state.players) for (const tile of state.exchangeSelections[item.uid]) remove(item.hand, tile, 1)
      state.exchangeReceived = {}
      state.players.forEach((item, index) => {
        item.hand.push(...incoming[index])
        state.exchangeReceived[item.uid] = [...incoming[index]]
      })
      state.exchangeSelections = {}
      state.phase = 'select_suit'; state.deadlineAt = now + SELECT_SUIT_TIMEOUT_MS
      emit(state, 'exchange_complete', null, now)
    }
  } else if (state.phase === 'select_suit') {
    p.missingSuit = action.suit; emit(state, 'select_suit', uid, now)
    if (state.players.every(p => p.missingSuit !== null)) {
      state.exchangeReceived = {}
      setTurnPhase(state, now)
    }
  } else if (state.phase === 'claim') {
    state.pending.responses[uid] = clone(action)
    emit(state, 'claim_response', uid, now)
    resolveClaims(state, now)
  } else if (action.type === 'discard') {
    remove(p.hand, action.tile, 1); p.discards.push(action.tile); state.discardCount++
    state.lastDiscard = { from: index, tile: action.tile }
    emit(state, 'discard', uid, now, action.tile)
    openClaims(state, index, action.tile, 'discard', now)
  } else if (action.type === 'win') {
    win(state, index, index, null, now, selfContext(state), true); advance(state, index, now)
  } else if (action.type === 'kong') {
    if (count(p.hand, action.tile) === 4) kong(state, index, action.tile, 'concealed', null, now)
    else openClaims(state, index, action.tile, 'added_kong', now)
  } else { emit(state, 'pass', uid, now); setDecisionPhase(state, 'discard', now) }
  state.version++
  return { state, events: clone(state.events.slice(before)) }
}

function chooseTimeoutDiscard(player) {
  const missing = player.hand.filter(tile => tile.endsWith(player.missingSuit))
  // Stable policy: missing suit first; otherwise w, t, s, then ascending rank.
  return [...(missing.length ? missing : player.hand)].sort((a, b) =>
    SUITS.indexOf(a[1]) - SUITS.indexOf(b[1]) || Number(a[0]) - Number(b[0]))[0]
}

function chooseExchangeTiles(hand) {
  // Prefer shedding 3 tiles from the shortest eligible suit (>= 3 tiles) so the player
  // keeps their strongest suit intact and can declare the shed suit as missingSuit.
  const suit = SUITS.map(value => ({ value, tiles: hand.filter(tile => tile.endsWith(value)).sort() }))
    .filter(item => item.tiles.length >= 3).sort((a, b) => a.tiles.length - b.tiles.length || SUITS.indexOf(a.value) - SUITS.indexOf(b.value))[0]
  if (!suit) fail('INVALID_EXCHANGE_STATE')
  return suit.tiles.slice(0, 3)
}

function chooseLeastSuit(hand) {
  return SUITS.map(value => ({ value, count: hand.filter(tile => tile.endsWith(value)).length }))
    .sort((a, b) => a.count - b.count || SUITS.indexOf(a.value) - SUITS.indexOf(b.value))[0].value
}

function chooseBotAction(state, uid) {
  const options = legalActions(state, uid)
  if (!options.length) return null
  const player = seatFor(state, uid)
  if (state.phase === 'exchange3') return { type: 'exchange3', tiles: chooseExchangeTiles(player.hand) }
  if (state.phase === 'select_suit') return { type: 'select_suit', suit: chooseLeastSuit(player.hand) }
  if (state.phase === 'discard') return { type: 'discard', tile: chooseBotDiscard(state, player, options) }
  return ['win', 'kong', 'pung', 'pass'].map(type => options.find(action => action.type === type)).find(Boolean) || null
}

function advanceTimeouts(source, now) {
  if (!Number.isFinite(now)) fail('INVALID_ACTION')
  let state = clone(source)
  if (state.paused) return { state, events: [] }
  const before = state.events.length
  // A legal 108-tile round needs fewer than 324 expired phases (self/ discard/ claim).
  // Bound malformed-state processing without silently returning an expired decision.
  for (let steps = 0; Number.isFinite(state.deadlineAt) && state.deadlineAt <= now; steps++) {
    if (steps >= 512) fail('TIMEOUT_LIMIT_EXCEEDED')
    const at = state.deadlineAt
    if (state.phase === 'exchange3') {
      for (const player of state.players) if (!state.exchangeSelections[player.uid]) {
        state = transitionAction(state, player.uid, { type: 'exchange3', tiles: chooseExchangeTiles(player.hand) }, at).state
      }
    } else if (state.phase === 'select_suit') {
      for (const player of state.players) if (player.missingSuit === null) {
        state = transitionAction(state, player.uid, { type: 'select_suit', suit: chooseLeastSuit(player.hand) }, at).state
      }
    } else if (state.phase === 'claim') {
      const unanswered = Object.keys(state.pending.choices).filter(uid => !state.pending.responses[uid])
      for (const uid of unanswered) state = transitionAction(state, uid, { type: 'pass' }, at).state
      if (!unanswered.length) fail('INVALID_TIMEOUT_STATE')
    } else if (state.phase === 'self_action' || state.phase === 'discard') {
      const player = state.players[state.current]
      const action = state.phase === 'self_action' ? { type: 'pass' } :
        { type: 'discard', tile: chooseTimeoutDiscard(player) }
      state = transitionAction(state, player.uid, action, at).state
    } else fail('INVALID_TIMEOUT_STATE')
  }
  return { state, events: clone(state.events.slice(before)) }
}

function replaceUidInScoreEvent(scoreEvent, fromUid, toUid) {
  if (!scoreEvent || typeof scoreEvent !== 'object') return scoreEvent
  const next = { ...scoreEvent }
  for (const key of ['winnerId', 'loserId', 'actorId', 'fromPlayerId', 'kongActorId']) {
    if (next[key] === fromUid) next[key] = toUid
  }
  if (Array.isArray(next.activePlayerIds)) {
    next.activePlayerIds = next.activePlayerIds.map(id => (id === fromUid ? toUid : id))
  }
  if (Array.isArray(next.players)) {
    next.players = next.players.map(item => (item?.playerId === fromUid ? { ...item, playerId: toUid } : item))
  }
  return next
}

function takeoverBotSeat(source, botUid, newUid, { nickname = '', at = Date.now() } = {}) {
  if (!source || source.phase === 'finished') fail('ROOM_ALREADY_STARTED')
  if (typeof newUid !== 'string' || !newUid.trim()) fail('UNAUTHORIZED')
  const state = clone(source)
  const index = state.players.findIndex(player => player.uid === botUid)
  if (index < 0) fail('BOT_NOT_FOUND')
  if (state.players.some(player => player.uid === newUid)) fail('ALREADY_IN_ROOM')
  state.players[index].uid = newUid
  if (state.exchangeSelections && Object.prototype.hasOwnProperty.call(state.exchangeSelections, botUid)) {
    state.exchangeSelections[newUid] = state.exchangeSelections[botUid]
    delete state.exchangeSelections[botUid]
  }
  if (state.exchangeReceived && Object.prototype.hasOwnProperty.call(state.exchangeReceived, botUid)) {
    state.exchangeReceived[newUid] = state.exchangeReceived[botUid]
    delete state.exchangeReceived[botUid]
  }
  if (state.pending) {
    if (state.pending.choices && Object.prototype.hasOwnProperty.call(state.pending.choices, botUid)) {
      state.pending.choices[newUid] = state.pending.choices[botUid]
      delete state.pending.choices[botUid]
    }
    if (state.pending.responses && Object.prototype.hasOwnProperty.call(state.pending.responses, botUid)) {
      state.pending.responses[newUid] = state.pending.responses[botUid]
      delete state.pending.responses[botUid]
    }
  }
  for (const event of state.events) {
    if (event.actorUid === botUid) event.actorUid = newUid
    if (event.scoreEvent) event.scoreEvent = replaceUidInScoreEvent(event.scoreEvent, botUid, newUid)
  }
  if (state.settlement) score(state)
  state.events.push({
    sequence: ++state.lastEventSequence,
    type: 'room_chat',
    actorUid: newUid,
    actorSeat: index,
    nickname: nickname || `牌友${index + 1}`,
    text: '接受邀请入桌，已接管人机座位',
    at: Number.isFinite(at) ? at : Date.now(),
  })
  state.version++
  return { state, seat: index }
}

// Explicit allowlist for snapshot/event transports. Draws never expose tile identities.
function publicEvents(events) {
  return events.map(({ sequence, type, actorUid, at, tile, scoreEvent, scoreDelta, actorSeat, nickname, text }) => ({ sequence, type, actorUid, at,
    ...(tile && type !== 'draw' && !(type === 'kong' && scoreEvent?.kind === 'concealed') ? { tile } : {}),
    ...(type === 'kong' && ['point', 'concealed', 'added'].includes(scoreEvent?.kind) ? { kind: scoreEvent.kind } : {}),
    ...(type === 'kong' && /^(0|[1-9]\d*)$/.test(String(scoreDelta)) ? { scoreDelta } : {}),
    ...(type === 'room_chat' && typeof text === 'string' && text ? {
      ...(Number.isInteger(actorSeat) ? { actorSeat } : {}),
      ...(typeof nickname === 'string' && nickname ? { nickname } : {}),
      text,
    } : {}) }))
}

function viewFor(state, uid) {
  seatFor(state, uid)
  return {
    version: state.version, phase: state.phase, deadlineAt: state.deadlineAt,
    paused: Boolean(state.paused), pausedAt: state.pausedAt || null,
    pausedRemainingMs: state.paused ? (state.pausedRemainingMs ?? null) : null,
    endedReason: state.endedReason || null,
    dice: state.dice, exchangeDirection: state.exchangeDirection,
    exchangeProgress: Object.keys(state.exchangeSelections || {}).length,
    exchangeSelected: Boolean(state.exchangeSelections?.[uid]),
    exchangeReceivedTiles: state.phase === 'select_suit' && state.exchangeReceived?.[uid] ? [...state.exchangeReceived[uid]] : [],
    baseScore: state.baseScore, current: state.current, dealer: state.dealer,
    wallCount: state.wall.length, lastEventSequence: state.lastEventSequence,
    lastDiscard: clone(state.lastDiscard), scores: [...state.scores], finishedAt: state.finishedAt,
    ...(state.phase === 'finished' && state.settlement ? { settlement: clone(state.settlement) } : {}),
    players: state.players.map(player => ({
      uid: player.uid, handCount: player.hand.length, melds: player.melds.map(meld => ({ ...clone(meld),
        tiles: player.uid !== uid && meld.type === 'concealed_kong' ? meld.tiles.map(() => null) : [...meld.tiles],
      })),
      discards: [...player.discards],
      // Hide opponents' chosen missing suit until everyone finishes select_suit.
      missingSuit: state.phase === 'select_suit' && player.uid !== uid ? null : player.missingSuit,
      missingSuitSelected: player.missingSuit !== null,
      won: player.won, winOrder: player.winOrder,
      ...(player.uid === uid ? { hand: [...player.hand] } : {}),
    })),
    legalActions: legalActions(state, uid),
  }
}

module.exports = { createRound, viewFor, legalActions, applyAction, pauseRound, resumeRound, endRound, takeoverBotSeat, publicEvents, advanceTimeouts, chooseTimeoutDiscard, chooseBotAction }
