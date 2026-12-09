import { TILE_IDS } from './tiles.js'
import { classifyWinningHand } from './hand-scoring.js'
import { calculateSettlement } from './scoring.js'

const SUITS = ['w', 't', 's']
const BOT_NAMES = ['竹豆', '火锅', '山城']
const clone = value => JSON.parse(JSON.stringify(value))
const count = (tiles, tile) => tiles.filter(value => value === tile).length
const remove = (tiles, tile, amount) => {
  for (let index = 0; index < amount; index++) {
    const at = tiles.indexOf(tile)
    if (at < 0) throw new Error('手中没有这张牌')
    tiles.splice(at, 1)
  }
}
const activeIds = game => game.players.filter(player => !player.won).map(player => player.id)
const log = (game, message) => { game.log.unshift(message); game.log = game.log.slice(0, 30) }
const publish = (game, type, actorSeat, tile, details = {}) => {
  game.publicSequence = (game.publicSequence || 0) + 1
  game.publicEvents ||= []
  game.publicEvents.push({ sequence: game.publicSequence, type, actorSeat, ...(tile ? { tile } : {}), ...details })
  game.publicEvents = game.publicEvents.slice(-100)
}
// Sanitize saved histories from versions that exposed concealed kong tiles.
export function publicBotEvents(game) {
  return (game.publicEvents || []).map(({ sequence, type, actorSeat, tile, kind, scoreDelta }) => ({
    sequence, type, actorSeat,
    ...(tile && !(type === 'kong' && game.players[actorSeat]?.melds.some(meld =>
      meld.type === 'concealed_kong' && meld.tiles.includes(tile))) ? { tile } : {}),
    ...(type === 'kong' && ['point', 'concealed', 'added'].includes(kind) ? { kind } : {}),
    ...(type === 'kong' && /^(0|[1-9]\d*)$/.test(String(scoreDelta)) ? { scoreDelta } : {}),
  }))
}
const nextSeat = (game, from) => {
  for (let offset = 1; offset <= 4; offset++) {
    const index = (from + offset) % 4
    if (!game.players[index].won) return index
  }
  return -1
}

export function chooseMissingSuit(hand) {
  return SUITS.map(suit => ({ suit, count: hand.filter(tile => tile.endsWith(suit)).length }))
    .sort((a, b) => a.count - b.count || SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit))[0].suit
}

function winningPattern(player, tile = null, winEvent = '') {
  const hand = tile ? [...player.hand, tile] : player.hand
  if (hand.some(value => value.endsWith(player.missingSuit)) ||
    player.melds.some(meld => meld.tiles.some(value => value.endsWith(player.missingSuit)))) return null
  try { return classifyWinningHand({ hand, melds: player.melds, winContext: { winEvent } }) }
  catch (error) {
    if (error.code === 'HAND_NOT_WINNING' || error.code === 'INVALID_HAND') return null
    throw error
  }
}

function score(game) {
  const result = calculateSettlement({ players: game.players.map(player => player.id), events: game.events, baseScore: game.baseScore })
  game.settlement = result
  game.scores = result.lines.map(line => Number(line.finalScore))
}

function finish(game, wallDraw = false) {
  if (wallDraw && activeIds(game).length > 1) {
    game.events.push({ type: 'wall_draw', players: game.players.map(player => ({
      playerId: player.id, hand: [...player.hand], melds: clone(player.melds), missingSuit: player.missingSuit,
    })) })
  }
  game.phase = 'finished'
  game.pending = null
  game.finishedAt = Date.now()
  score(game)
  log(game, wallDraw ? '牌墙摸尽，流局结算' : '三家已胡，本局结束')
}

function afterTurn(game, from) {
  game.players[from].lastKongId = null
  if (activeIds(game).length <= 1) { finish(game); return }
  game.current = nextSeat(game, from)
  game.phase = 'draw'
  game.pending = null
}

function recordWin(game, index, from, tile, selfDraw, winEvent = '') {
  const player = game.players[index]
  const pattern = winningPattern(player, selfDraw ? null : tile, winEvent)
  if (!pattern) throw new Error('当前牌型不能胡牌')
  const event = selfDraw
    ? { type: 'self_draw', winnerId: player.id, activePlayerIds: activeIds(game), totalFan: pattern.totalFan }
    : winEvent === 'kong_discard'
      ? { type: 'kong_discard', winnerId: player.id, kongId: game.players[from].lastKongId, totalFan: pattern.totalFan }
      : winEvent === 'rob_kong'
        ? { type: 'rob_kong', winnerId: player.id, kongActorId: game.players[from].id, totalFan: pattern.totalFan }
      : { type: 'discard_win', winnerId: player.id, loserId: game.players[from].id, totalFan: pattern.totalFan }
  game.events.push(event)
  publish(game, 'win', index, tile)
  player.won = true
  player.winOrder = game.players.filter(item => item.won).length
  log(game, `${player.name}${selfDraw ? '自摸' : '胡了' + game.players[from].name + '的' + tile} · ${pattern.totalFan} 番`)
  score(game)
}

function draw(game) {
  if (!game.wall.length) { finish(game, true); return }
  const player = game.players[game.current]
  player.hand.push(game.wall.pop())
  const win = winningPattern(player, null, player.lastKongId ? 'kong_flower' : '')
  const kongs = game.wall.length ? selfKongs(player) : []
  game.phase = player.isBot ? 'discard' : win || kongs.length ? 'self_action' : 'discard'
  if (player.isBot && win) {
    const from = game.current
    recordWin(game, from, from, null, true, player.lastKongId ? 'kong_flower' : '')
    afterTurn(game, from)
  } else if (player.isBot && kongs.length && game.wall.length) {
    performSelfKong(game, kongs[0])
  }
}

function selfKongs(player) {
  const concealed = [...new Set(player.hand)]
    .filter(tile => !tile.endsWith(player.missingSuit) && count(player.hand, tile) === 4)
    .map(tile => ({ type: 'kong', kind: 'concealed', tile }))
  const added = player.melds
    .filter(meld => meld.type === 'pung' && !meld.tiles[0].endsWith(player.missingSuit) && player.hand.includes(meld.tiles[0]))
    .map(meld => ({ type: 'kong', kind: 'added', tile: meld.tiles[0] }))
  return [...concealed, ...added]
}

function upgradePungToKong(player, tile) {
  const meld = player.melds.find(item => item.type === 'pung' && item.tiles[0] === tile)
  if (!meld) throw new Error('没有可续的碰牌')
  remove(player.hand, tile, 1)
  meld.type = 'added_kong'
  meld.tiles.push(tile)
}
function performKong(game, index, tile, kind, from = null) {
  const player = game.players[index]
  const kongId = `kong-${++game.kongSerial}`
  const payment = (BigInt(game.baseScore) * BigInt(kind === 'point' ? 1 : activeIds(game).length - 1)).toString()
  if (kind === 'point') {
    remove(player.hand, tile, 3)
    player.melds.push({ type: 'point_kong', tiles: [tile, tile, tile, tile] })
  } else if (kind === 'concealed') {
    remove(player.hand, tile, 4)
    player.melds.push({ type: 'concealed_kong', tiles: [tile, tile, tile, tile] })
  } else {
    upgradePungToKong(player, tile)
  }
  game.events.push({ type: 'kong', kongId, kind, actorId: player.id,
    ...(from === null ? {} : { fromPlayerId: game.players[from].id }), activePlayerIds: activeIds(game) })
  player.lastKongId = kongId
  game.current = index
  game.phase = 'draw'
  game.pending = null
  game.lastDiscard = null
  log(game, `${player.name}${{ point: '点杠', concealed: '暗杠', added: '续杠' }[kind]}${tile}，杠分 +${payment}`)
  publish(game, 'kong', index, kind === 'concealed' ? null : tile, { kind, scoreDelta: payment })
  score(game)
}

function performSelfKong(game, action) {
  const actor = game.current
  if (action.kind !== 'added') { performKong(game, actor, action.tile, action.kind); return }
  let hadWin = false
  let lastWinner = actor
  for (let offset = 1; offset <= 3; offset++) {
    const index = (actor + offset) % 4
    const player = game.players[index]
    if (player.isBot && !player.won && winningPattern(player, action.tile, 'rob_kong')) {
      recordWin(game, index, actor, action.tile, false, 'rob_kong')
      hadWin = true
      lastWinner = index
    }
  }
  const human = game.players[0]
  if (actor !== 0 && !human.won && winningPattern(human, action.tile, 'rob_kong')) {
    game.phase = 'claim'
    game.pending = { source: 'added_kong', from: actor, tile: action.tile, canWin: true,
      canKong: false, canPung: false, hadWin, winEvent: 'rob_kong', lastWinner }
  } else if (hadWin) finishRobbedKong(game, actor, action.tile, lastWinner)
  else performKong(game, actor, action.tile, 'added')
}

function finishRobbedKong(game, actor, tile, nextAnchor = actor) {
  remove(game.players[actor].hand, tile, 1)
  game.players[actor].lastKongId = null
  afterTurn(game, nextAnchor)
}

function performPung(game, index, tile) {
  const player = game.players[index]
  remove(player.hand, tile, 2)
  player.melds.push({ type: 'pung', tiles: [tile, tile, tile] })
  game.current = index
  game.phase = 'discard'
  game.pending = null
  game.lastDiscard = null
  log(game, `${player.name}碰了${tile}`)
  publish(game, 'pung', index, tile)
}

function botClaim(game, from, tile) {
  for (let offset = 1; offset <= 3; offset++) {
    const index = (from + offset) % 4
    const player = game.players[index]
    if (!player.isBot || player.won || tile.endsWith(player.missingSuit)) continue
    if (count(player.hand, tile) === 3 && game.wall.length) {
      performKong(game, index, tile, 'point', from)
      return true
    }
    if (count(player.hand, tile) >= 2 && (tile[0] === '1' || tile[0] === '9')) {
      performPung(game, index, tile)
      return true
    }
  }
  return false
}

function endDiscard(game, from, tile, hadWin, nextAnchor = from) {
  game.players[from].lastKongId = null
  if (activeIds(game).length <= 1) { finish(game); return }
  if (!hadWin && botClaim(game, from, tile)) return
  afterTurn(game, nextAnchor)
}

function resolveDiscard(game, from, tile) {
  const winEvent = game.players[from].lastKongId ? 'kong_discard' : game.discardCount === 1 && from === 0 ? 'earthly' : ''
  let hadWin = false
  let lastWinner = from
  for (let offset = 1; offset <= 3; offset++) {
    const index = (from + offset) % 4
    const player = game.players[index]
    if (player.isBot && !player.won && winningPattern(player, tile, winEvent)) {
      recordWin(game, index, from, tile, false, winEvent)
      hadWin = true
      lastWinner = index
    }
  }
  const human = game.players[0]
  if (from !== 0 && !human.won) {
    const canWin = Boolean(winningPattern(human, tile, winEvent))
    const canMeldSuit = !tile.endsWith(human.missingSuit)
    const canKong = !hadWin && canMeldSuit && count(human.hand, tile) === 3 && game.wall.length > 0
    const canPung = !hadWin && canMeldSuit && count(human.hand, tile) >= 2
    if (canWin || canKong || canPung) {
      game.phase = 'claim'
      game.pending = { from, tile, canWin, canKong, canPung, hadWin, winEvent, lastWinner }
      return
    }
  }
  endDiscard(game, from, tile, hadWin, hadWin ? lastWinner : from)
}

function discard(game, index, tile) {
  const player = game.players[index]
  if (!player.hand.includes(tile)) throw new Error('手中没有这张牌')
  const missing = player.hand.filter(value => value.endsWith(player.missingSuit))
  if (missing.length && !tile.endsWith(player.missingSuit)) throw new Error('请先打出定缺花色')
  remove(player.hand, tile, 1)
  player.discards.push(tile)
  game.discardCount++
  game.lastDiscard = { from: index, tile }
  log(game, `${player.name}打出${tile}`)
  publish(game, 'discard', index, tile)
  resolveDiscard(game, index, tile)
  if (game.phase !== 'claim') player.lastKongId = null
}

function botDiscard(player) {
  const missing = player.hand.filter(tile => tile.endsWith(player.missingSuit))
  const choices = missing.length ? missing : player.hand
  const value = tile => {
    const rank = Number(tile[0])
    const neighbors = player.hand.filter(other => other.endsWith(tile[1]) && Math.abs(Number(other[0]) - rank) <= 2).length - 1
    return count(player.hand, tile) * 3 + neighbors - (rank === 1 || rank === 9 ? 1 : 0)
  }
  return [...choices].sort((a, b) => value(a) - value(b) || TILE_IDS.indexOf(a) - TILE_IDS.indexOf(b))[0]
}

export function createBotGame({ humanName, baseScore = 6, random = Math.random } = {}) {
  if (typeof humanName !== 'string' || !humanName.trim()) throw new Error('请先设置名称')
  if (!Number.isSafeInteger(Number(baseScore)) || Number(baseScore) <= 0) throw new Error('底分必须大于零')
  const wall = TILE_IDS.flatMap(tile => [tile, tile, tile, tile])
  for (let index = wall.length - 1; index > 0; index--) {
    const other = Math.min(index, Math.max(0, Math.floor(random() * (index + 1))))
    ;[wall[index], wall[other]] = [wall[other], wall[index]]
  }
  const players = [humanName.trim(), ...BOT_NAMES].map((name, index) => ({
    id: `seat-${index}`, name, isBot: index !== 0, hand: [], melds: [], discards: [],
    missingSuit: null, won: false, winOrder: 0, lastKongId: null,
  }))
  for (let round = 0; round < 13; round++) for (const player of players) player.hand.push(wall.pop())
  players[0].hand.push(wall.pop())
  for (const player of players.slice(1)) player.missingSuit = chooseMissingSuit(player.hand)
  return { id: `bot-${Date.now()}-${Math.floor(random() * 1000000)}`, baseScore: Number(baseScore),
    players, wall, current: 0, phase: 'select_suit', pending: null, lastDiscard: null,
    kongSerial: 0, discardCount: 0, events: [], publicSequence: 0, publicEvents: [], scores: [0, 0, 0, 0], log: ['人机席位已自动补齐，请先定缺'], finishedAt: null }
}

export function getLegalActions(game) {
  if (game.phase === 'select_suit') return SUITS.map(suit => ({ type: 'select_suit', suit }))
  if (game.phase === 'claim' && game.pending) return [
    ...(game.pending.canWin ? [{ type: 'win' }] : []),
    ...(game.pending.canKong ? [{ type: 'kong', kind: 'point', tile: game.pending.tile }] : []),
    ...(game.pending.canPung ? [{ type: 'pung' }] : []),
    { type: 'pass' },
  ]
  if (game.current !== 0) return []
  if (game.phase === 'self_action') return [
    ...(winningPattern(game.players[0], null, game.players[0].lastKongId ? 'kong_flower' : game.discardCount === 0 ? 'heavenly' : '') ? [{ type: 'win' }] : []),
    ...(game.wall.length ? selfKongs(game.players[0]) : []), { type: 'pass' },
  ]
  if (game.phase !== 'discard') return []
  const hand = game.players[0].hand
  const missing = hand.filter(tile => tile.endsWith(game.players[0].missingSuit))
  return [...new Set(missing.length ? missing : hand)].map(tile => ({ type: 'discard', tile }))
}

export function playHumanAction(source, action) {
  const game = clone(source)
  const legal = getLegalActions(game)
  if (!legal.some(item => Object.keys(item).every(key => item[key] === action?.[key]) &&
    Object.keys(action || {}).every(key => action[key] === item[key]))) throw new Error('当前不能执行此操作')
  if (action.type === 'select_suit') {
    game.players[0].missingSuit = action.suit
    game.phase = winningPattern(game.players[0], null, 'heavenly') ||
      (game.wall.length && selfKongs(game.players[0]).length) ? 'self_action' : 'discard'
    log(game, `你选择定缺${{ w: '万', t: '筒', s: '条' }[action.suit]}`)
  } else if (action.type === 'discard') discard(game, 0, action.tile)
  else if (game.phase === 'claim') {
    const { from, tile, hadWin, winEvent, source: claimSource, lastWinner } = game.pending
    if (action.type === 'win') {
      recordWin(game, 0, from, tile, false, winEvent)
      if (claimSource === 'added_kong') finishRobbedKong(game, from, tile, 0)
      else {
        game.players[from].lastKongId = null
        afterTurn(game, 0)
      }
    } else if (claimSource === 'added_kong') {
      if (hadWin) finishRobbedKong(game, from, tile, lastWinner ?? from)
      else performKong(game, from, tile, 'added')
    } else if (action.type === 'kong') performKong(game, 0, tile, 'point', from)
    else if (action.type === 'pung') performPung(game, 0, tile)
    else endDiscard(game, from, tile, hadWin, hadWin ? (lastWinner ?? from) : from)
  } else if (game.phase === 'self_action') {
    if (action.type === 'win') { recordWin(game, 0, 0, null, true, game.players[0].lastKongId ? 'kong_flower' : game.discardCount === 0 ? 'heavenly' : ''); afterTurn(game, 0) }
    else if (action.type === 'kong') performSelfKong(game, action)
    else game.phase = 'discard'
  }
  return game
}

export function stepBotTurn(source) {
  const game = clone(source)
  if (game.phase === 'draw') draw(game)
  else if (game.phase === 'discard' && game.players[game.current].isBot) {
    discard(game, game.current, botDiscard(game.players[game.current]))
  }
  return game
}

export function playBotTurns(source) {
  let game = clone(source)
  let steps = 0
  while (steps++ < 500 && game.phase !== 'finished') {
    if (game.phase !== 'draw' && !(game.phase === 'discard' && game.players[game.current].isBot)) break
    game = stepBotTurn(game)
  }
  if (steps >= 500) throw new Error('人机回合异常终止')
  return game
}
