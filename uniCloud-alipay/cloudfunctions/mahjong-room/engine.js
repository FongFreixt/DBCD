const SUITS = ['w', 't', 's']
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
  if (state.phase !== 'select_suit' || player.missingSuit !== null || player.won) return []
  return SUITS.map(suit => ({ type: 'select_suit', suit }))
}

function viewFor(state, uid) {
  seatFor(state, uid)
  return {
    version: state.version, phase: state.phase, deadlineAt: state.deadlineAt,
    baseScore: state.baseScore, current: state.current, dealer: state.dealer,
    wallCount: state.wall.length, lastEventSequence: state.lastEventSequence,
    lastDiscard: clone(state.lastDiscard), scores: [...state.scores], finishedAt: state.finishedAt,
    players: state.players.map(player => ({
      uid: player.uid, handCount: player.hand.length, melds: clone(player.melds),
      discards: [...player.discards], missingSuit: player.missingSuit,
      won: player.won, winOrder: player.winOrder,
      ...(player.uid === uid ? { hand: [...player.hand] } : {}),
    })),
    legalActions: legalActions(state, uid),
  }
}

module.exports = { createRound, viewFor, legalActions }
