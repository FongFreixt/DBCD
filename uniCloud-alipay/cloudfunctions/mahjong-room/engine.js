const SUITS = ['w', 't', 's']
const { classifyWinningHand } = require('./hand-scoring')
const { calculateSettlement } = require('./scoring')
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

function createRound({ seatUids, baseScore = 6, random = Math.random } = {}) {
  if (!Array.isArray(seatUids) || seatUids.length !== 4 || new Set(seatUids).size !== 4 ||
    seatUids.some(uid => typeof uid !== 'string' || !uid.trim())) fail('INVALID_PLAYERS')
  if (!Number.isSafeInteger(Number(baseScore)) || Number(baseScore) <= 0) fail('INVALID_SCORING_RULES')
  const wall = TILE_IDS.flatMap(tile => [tile, tile, tile, tile])
  for (let index = wall.length - 1; index > 0; index--) {
    const other = Math.min(index, Math.max(0, Math.floor(random() * (index + 1))))
    ;[wall[index], wall[other]] = [wall[other], wall[index]]
  }
  const players = seatUids.map(uid => ({ uid, hand: [], melds: [], discards: [],
    missingSuit: null, won: false, winOrder: 0, lastKongId: null }))
  for (let deal = 0; deal < 13; deal++) for (const player of players) player.hand.push(wall.pop())
  players[0].hand.push(wall.pop())
  return { version: 0, baseScore: Number(baseScore), players, wall, current: 0, dealer: 0,
    phase: 'select_suit', deadlineAt: null, lastEventSequence: 0,
    pending: null, lastDiscard: null, kongSerial: 0, discardCount: 0,
    events: [], scores: ['0', '0', '0', '0'], finishedAt: null }
}

function legalActions(state, uid) {
  const player = seatFor(state, uid)
  if (player.won || state.phase === 'finished') return []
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
  if (player.hand.some(t => t.endsWith(player.missingSuit))) return []
  return [...new Set(player.hand)].filter(tile => count(player.hand, tile) === 4 ||
    player.melds.some(m => m.type === 'pung' && m.tiles[0] === tile)).map(tile => ({ type: 'kong', tile }))
}
function emit(state, type, actorUid, now, tile, scoreEvent) {
  state.events.push({ sequence: ++state.lastEventSequence, type, actorUid, at: now,
    ...(tile ? { tile } : {}), ...(scoreEvent ? { scoreEvent } : {}) })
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
  state.deadlineAt = now + 10000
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
function kong(state, index, tile, kind, from, now) {
  const player = state.players[index]
  if (kind === 'added') {
    remove(player.hand, tile, 1)
    const meld = player.melds.find(m => m.type === 'pung' && m.tiles[0] === tile)
    meld.type = 'added_kong'; meld.tiles.push(tile)
  } else {
    remove(player.hand, tile, kind === 'point' ? 3 : 4)
    player.melds.push({ type: `${kind}_kong`, tiles: Array(4).fill(tile) })
  }
  player.lastKongId = `kong-${++state.kongSerial}`
  emit(state, 'kong', player.uid, now, kind === 'concealed' ? null : tile, { type: 'kong', kind, kongId: player.lastKongId,
    actorId: player.uid, activePlayerIds: active(state), ...(kind === 'point' ? { fromPlayerId: state.players[from].uid } : {}) })
  state.current = index; state.pending = null; score(state); draw(state, now)
}
function openClaims(state, from, tile, source, now) {
  const context = source === 'added_kong' ? 'rob_kong' : state.players[from].lastKongId ? 'kong_discard' :
    state.discardCount === 1 && from === state.dealer ? 'earthly' : ''
  const choices = {}
  for (let offset = 1; offset <= 3; offset++) {
    const p = state.players[(from + offset) % 4]
    if (p.won) continue
    const options = pattern(p, tile, context) ? [{ type: 'win' }] : []
    const clear = ![...p.hand, tile].some(t => t.endsWith(p.missingSuit))
    if (source !== 'added_kong' && clear) {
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
    advance(state, from, now); return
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
  select_suit: ['select_suit'], discard: ['discard'], self_action: ['win','kong','pass'],
  claim: ['win','kong','pung','pass'], finished: [],
}
function applyAction(source, uid, action, now) {
  if (Number.isFinite(source.deadlineAt) && now >= source.deadlineAt) fail('DECISION_EXPIRED')
  return transitionAction(source, uid, action, now)
}
function transitionAction(source, uid, action, now) {
  const player = seatFor(source, uid)
  if (!action || typeof action !== 'object' || !Number.isFinite(now) ||
    Object.keys(action).some(key => !['type','tile','suit'].includes(key))) fail('INVALID_ACTION')
  if (['discard','self_action'].includes(source.phase) && source.players[source.current].uid !== uid) fail('NOT_YOUR_TURN')
  if (source.phase === 'discard' && action.type === 'discard') {
    if (!player.hand.includes(action.tile)) fail('TILE_NOT_IN_HAND')
    if (player.hand.some(t => t.endsWith(player.missingSuit)) && !action.tile.endsWith(player.missingSuit)) fail('MISSING_SUIT_FIRST')
  }
  if (!PHASE_ACTIONS[source.phase]?.includes(action.type) || !legalActions(source, uid).some(a =>
    Object.keys(a).length === Object.keys(action).length && Object.keys(a).every(key => a[key] === action[key]))) fail('INVALID_ACTION')
  const state = clone(source), index = state.players.findIndex(p => p.uid === uid), p = state.players[index]
  const before = state.events.length
  if (state.phase === 'select_suit') {
    p.missingSuit = action.suit; emit(state, 'select_suit', uid, now)
    if (state.players.every(p => p.missingSuit !== null)) setTurnPhase(state, now)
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

function advanceTimeouts(source, now) {
  if (!Number.isFinite(now)) fail('INVALID_ACTION')
  let state = clone(source)
  const before = state.events.length
  // A legal 108-tile round needs fewer than 324 expired phases (self/ discard/ claim).
  // Bound malformed-state processing without silently returning an expired decision.
  for (let steps = 0; Number.isFinite(state.deadlineAt) && state.deadlineAt <= now; steps++) {
    if (steps >= 512) fail('TIMEOUT_LIMIT_EXCEEDED')
    const at = state.deadlineAt
    if (state.phase === 'claim') {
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

// Explicit allowlist for snapshot/event transports. Draws never expose tile identities.
function publicEvents(events) {
  return events.map(({ sequence, type, actorUid, at, tile, scoreEvent }) => ({ sequence, type, actorUid, at,
    ...(tile && type !== 'draw' && !(type === 'kong' && scoreEvent?.kind === 'concealed') ? { tile } : {}) }))
}

function viewFor(state, uid) {
  seatFor(state, uid)
  return {
    version: state.version, phase: state.phase, deadlineAt: state.deadlineAt,
    baseScore: state.baseScore, current: state.current, dealer: state.dealer,
    wallCount: state.wall.length, lastEventSequence: state.lastEventSequence,
    lastDiscard: clone(state.lastDiscard), scores: [...state.scores], finishedAt: state.finishedAt,
    players: state.players.map(player => ({
      uid: player.uid, handCount: player.hand.length, melds: player.melds.map(meld => ({ ...clone(meld),
        tiles: player.uid !== uid && meld.type === 'concealed_kong' ? meld.tiles.map(() => null) : [...meld.tiles],
      })),
      discards: [...player.discards], missingSuit: player.missingSuit,
      won: player.won, winOrder: player.winOrder,
      ...(player.uid === uid ? { hand: [...player.hand] } : {}),
    })),
    legalActions: legalActions(state, uid),
  }
}

module.exports = { createRound, viewFor, legalActions, applyAction, publicEvents, advanceTimeouts, chooseTimeoutDiscard }
