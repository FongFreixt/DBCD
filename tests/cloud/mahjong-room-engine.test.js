import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { createBotGame } from '../../src/domain/mahjong/bot-game.js'

const require = createRequire(import.meta.url)
const { createRound, viewFor, legalActions, applyAction, pauseRound, resumeRound, endRound, publicEvents, advanceTimeouts, chooseTimeoutDiscard, chooseBotAction } = require('../../uniCloud-alipay/cloudfunctions/mahjong-room/engine.js')
const seatUids = ['a', 'b', 'c', 'd']
const round = () => createRound({ seatUids, baseScore: 6, random: () => 0.5 })

// Plain hand fixture from hand-scoring.test.js.
const winning = ['1w','2w','3w','4w','5w','6w','7w','8w','9w','1t','2t','3t','5t','5t']
const playing = () => {
  const state = round()
  state.phase = 'discard'
  state.discardCount = 4
  state.players.forEach(p => { p.missingSuit = 's'; p.hand = ['9s'] })
  state.players[0].hand = [...winning]
  return state
}
const act = (state, uid, type, extra = {}) => applyAction(state, uid, { type, ...extra }, 1000).state
const discard = state => act(state, 'a', 'discard', { tile: '5t' })

it('shows score records only after the online round finishes', () => {
  const state = round()
  state.settlement = { lines: [{ playerId: 'a', finalScore: '6', scoreRecords: [
    { type: 'credit', category: 'win', playerId: 'b', amount: '6' },
  ] }] }
  expect(viewFor(state, 'a').settlement).toBeUndefined()
  state.phase = 'finished'
  expect(viewFor(state, 'a').settlement.lines[0].scoreRecords[0]).toEqual(
    { type: 'credit', category: 'win', playerId: 'b', amount: '6' })
})

describe('dice and three-tile exchange', () => {
  const exchangeRound = () => createRound({ seatUids, baseScore: 6, random: () => 0.5,
    dice: [3, 5], exchangeThree: true, now: 1000 })
  const pick = hand => {
    const suit = ['w', 't', 's'].find(value => hand.filter(tile => tile.endsWith(value)).length >= 3)
    return hand.filter(tile => tile.endsWith(suit)).slice(0, 3)
  }
  it('uses the dice total to choose dealer and dealing order', () => {
    const state = exchangeRound()
    expect(state.dice).toEqual([3, 5])
    expect(state.dealer).toBe(3)
    expect(state.current).toBe(3)
    expect(state.players.map(player => player.hand.length)).toEqual([13, 13, 13, 14])
    expect(state.exchangeDirection).toBe('counterclockwise')
    expect(state.phase).toBe('exchange3')
  })
  it.each([
    [[1, 2], 'clockwise'], [[1, 3], 'across'], [[2, 3], 'counterclockwise'],
  ])('maps dice %j to %s exchange direction', (dice, direction) => {
    expect(createRound({ seatUids, dice, exchangeThree: true, random: () => 0.5 }).exchangeDirection).toBe(direction)
  })
  it('exchanges three same-suit tiles simultaneously without exposing selections', () => {
    let state = exchangeRound()
    const selections = state.players.map(player => pick(player.hand))
    const original = state.players.map(player => [...player.hand])
    expect(() => applyAction(state, 'a', { type: 'exchange3', tiles: ['1w', '2t', '3s'] }, 1000)).toThrow('INVALID_EXCHANGE')
    for (let index = 0; index < 4; index++) {
      state = applyAction(state, seatUids[index], { type: 'exchange3', tiles: selections[index] }, 1000).state
      const view = viewFor(state, 'a')
      expect(view).not.toHaveProperty('exchangeSelections')
      expect(JSON.stringify(view)).not.toContain(JSON.stringify(selections[0]))
    }
    expect(state.phase).toBe('select_suit')
    expect(publicEvents(state.events).filter(event => event.type === 'exchange_selected')
      .every(event => event.actorUid === null && !event.tile)).toBe(true)
    expect(state.players.map(player => player.hand.length)).toEqual([13, 13, 13, 14])
    for (let index = 0; index < 4; index++) {
      const incoming = selections[(index + 3) % 4]
      const expected = [...original[index]]
      for (const tile of selections[index]) expected.splice(expected.indexOf(tile), 1)
      expected.push(...incoming)
      expect(state.players[index].hand.slice().sort()).toEqual(expected.sort())
    }
  })
  it('automatically completes missing exchanges at the 30-second deadline and sets select_suit deadline', () => {
    const state = exchangeRound()
    const result = advanceTimeouts(state, 31000)
    expect(result.state.phase).toBe('select_suit')
    expect(result.state.deadlineAt).toBe(51000)
    expect(result.state.events.filter(event => event.type === 'exchange_selected')).toHaveLength(4)
    expect(result.state.events.find(event => event.type === 'exchange_complete')).toBeTruthy()
    const afterSuitTimeout = advanceTimeouts(result.state, 51000)
    expect(['discard', 'self_action']).toContain(afterSuitTimeout.state.phase)
    expect(afterSuitTimeout.state.players.every(player => ['w', 't', 's'].includes(player.missingSuit))).toBe(true)
  })
})

describe('server bot choices', () => {
  it('selects the least-held suit and prefers win over other claim actions', () => {
    const state = round()
    state.players[1].hand = ['1w', '2w', '3t', '4t', '5t']
    expect(chooseBotAction(state, 'b')).toEqual({ type: 'select_suit', suit: 's' })
    state.phase = 'claim'
    state.pending = { choices: { b: [{ type: 'pass' }, { type: 'pung' }, { type: 'win' }] }, responses: {} }
    expect(chooseBotAction(state, 'b')).toEqual({ type: 'win' })
  })
  it('discards an isolated tile while preserving complete melds', () => {
    const state = round()
    state.phase = 'discard'
    state.current = 1
    state.players[1].missingSuit = 's'
    state.players[1].hand = ['1w','2w','3w','4w','5w','6w','7w','8w','9w','2t','3t','4t','5t','9t']
    expect(chooseBotAction(state, 'b')).toEqual({ type: 'discard', tile: '9t' })
  })
  it('uses no hidden opponent hands or opponent concealed kongs when choosing a discard', () => {
    const state = round()
    state.phase = 'discard'
    state.current = 1
    state.players[1].missingSuit = 's'
    state.players[1].hand = ['1w','2w','3w','4w','5w','6w','7w','8w','9w','2t','3t','4t','5t','9t']
    const first = chooseBotAction(state, 'b')
    for (const player of state.players.filter(player => player.uid !== 'b')) {
      player.hand = ['9s']
      player.melds = [{ type: 'concealed_kong', tiles: ['6t', '6t', '6t', '6t'] }]
    }
    expect(chooseBotAction(state, 'b')).toEqual(first)
  })
})

describe('concealed kong transport privacy', () => {
  it('redacts new and legacy concealed kong events and opponent meld faces', () => {
    const state = playing(); state.phase = 'self_action'
    state.players[0].hand = ['5t','5t','5t','5t','2t']
    const next = act(state, 'a', 'kong', { tile: '5t' })
    const event = next.events.find(event => event.type === 'kong')
    expect(event).not.toHaveProperty('tile')
    const legacy = { ...event, tile: '5t' }
    expect(publicEvents([legacy])[0]).not.toHaveProperty('tile')
    expect(viewFor(next, 'b').players[0].melds[0]).toEqual({ type: 'concealed_kong', tiles: [null,null,null,null] })
    expect(viewFor(next, 'a').players[0].melds[0].tiles).toEqual(['5t','5t','5t','5t'])
    expect(next.players[0].melds[0].tiles).toEqual(['5t','5t','5t','5t'])
  })
})

describe('fifteen-second server decisions', () => {
  it('rejects late human actions so timeout wins at the exact deadline', () => {
    const state = playing(); state.deadlineAt = 16000
    expect(() => applyAction(state, 'a', { type:'discard', tile:'5t' }, 16000)).toThrow('DECISION_EXPIRED')
    expect(state.events).toEqual([])
    expect(advanceTimeouts(state, 16000).events[0]).toMatchObject({ type:'discard', tile:'1w' })
  })
  it('starts a deadline after suit selection and exposes it in the view', () => {
    let state = round()
    for (const uid of seatUids) state = act(state, uid, 'select_suit', { suit: 's' })
    expect(state.deadlineAt).toBe(16000)
    expect(viewFor(state, 'a').deadlineAt).toBe(16000)
  })
  it('chooses missing suit first, then w/t/s and ascending rank without changing the hand', () => {
    const player = { hand: ['9s','8t','3w','1w','2s'], missingSuit: 's' }
    expect(chooseTimeoutDiscard(player)).toBe('2s')
    expect(chooseTimeoutDiscard({ ...player, missingSuit: null })).toBe('1w')
    expect(player.hand).toEqual(['9s','8t','3w','1w','2s'])
  })
  it('discards legally exactly at 15000ms and repeated calls are detached no-ops', () => {
    const state = playing(); state.deadlineAt = 16000
    state.players[0].hand.push('9s', '2s')
    expect(advanceTimeouts(state, 15999).events).toEqual([])
    const result = advanceTimeouts(state, 16000)
    expect(result.events[0]).toMatchObject({ type: 'discard', tile: '2s', at: 16000 })
    expect(result.state.deadlineAt).toBe(31000)
    expect(state.players[0].discards).toEqual([])
    const again = advanceTimeouts(result.state, 16000)
    expect(again.events).toEqual([])
    expect(again.state).toEqual(result.state)
    expect(again.state).not.toBe(result.state)
  })
  it('passes self actions without choosing win, then discards at the next deadline', () => {
    const state = playing(); state.phase = 'self_action'; state.deadlineAt = 16000
    expect(advanceTimeouts(state, 15999).events).toEqual([])
    const result = advanceTimeouts(state, 16000)
    expect(result.events.map(e => e.type)).toEqual(['pass'])
    expect(result.state.phase).toBe('discard')
    expect(result.state.deadlineAt).toBe(31000)
    expect(result.state.players[0].won).toBe(false)
    const caughtUp = advanceTimeouts(state, 31000)
    expect(caughtUp.events.slice(0, 2).map(e => [e.type, e.at])).toEqual([['pass',16000],['discard',31000]])
  })
  it('expires only unanswered claims and preserves submitted wins in seat order', () => {
    const state = playing()
    for (const p of state.players.slice(1)) p.hand = winning.slice(0, -1)
    let pending = discard(state)
    pending = act(pending, 'c', 'win')
    pending = act(pending, 'b', 'win')
    expect(pending.deadlineAt).toBe(16000)
    expect(advanceTimeouts(pending, 15999).events).toEqual([])
    const result = advanceTimeouts(pending, 16000)
    expect(result.events.filter(e => e.type === 'claim_response').map(e => e.actorUid)).toEqual(['d'])
    expect(result.events.filter(e => e.type === 'discard_win').map(e => e.actorUid)).toEqual(['b','c'])
    expect(result.state.players.map(p => p.won)).toEqual([false,true,true,false])
    expect(result.state.deadlineAt).toBe(31000)
  })
  it('finishes an entirely unanswered claim window by passing, never winning', () => {
    const state = playing(); state.players[1].hand = winning.slice(0, -1)
    const result = advanceTimeouts(discard(state), 16000)
    expect(result.state.pending).toBeNull()
    expect(result.state.players.every(p => !p.won)).toBe(true)
    expect(result.events[0]).toMatchObject({ type:'claim_response', actorUid:'b', at:16000 })
  })
  it('does not extend claim deadlines for partial responses and rejects late wins', () => {
    const state = playing()
    state.players[1].hand = winning.slice(0, -1)
    state.players[2].hand = winning.slice(0, -1)
    const pending = applyAction(discard(state), 'b', { type:'win' }, 15999).state
    expect(pending.deadlineAt).toBe(16000)
    expect(() => applyAction(pending, 'c', { type:'win' }, 16000)).toThrow('DECISION_EXPIRED')
    const self = playing(); self.phase = 'self_action'; self.deadlineAt = 16000
    expect(() => applyAction(self, 'a', { type:'win' }, 16000)).toThrow('DECISION_EXPIRED')
  })
  it('catches up a complete unattended round in deadline order and remains idempotent', () => {
    let state = round()
    expect(advanceTimeouts(state, 10000000).events).toEqual([])
    for (const uid of seatUids) state = act(state, uid, 'select_suit', { suit:'s' })
    const result = advanceTimeouts(state, 10000000)
    expect(result.state.phase).toBe('finished')
    expect(result.state.deadlineAt).toBeNull()
    expect(result.events.at(-1).type).toBe('wall_draw')
    expect(result.events.map(e => e.at)).toEqual(result.events.map(e => e.at).sort((a,b) => a-b))
    expect(result.events.map(e => e.sequence)).toEqual(result.events.map((_,i) => state.lastEventSequence+i+1))
    expect(result.events.some(e => ['self_draw','discard_win','rob_kong'].includes(e.type))).toBe(false)
    expect(advanceTimeouts(result.state, 10000000)).toEqual({ state:result.state, events:[] })
    expect(() => advanceTimeouts(state, NaN)).toThrow('INVALID_ACTION')
  })
})

describe('authoritative transitions', () => {
  it('awards heavenly only to the opening dealer, not the next self-draw before a discard', () => {
    const state = playing()
    state.phase = 'self_action'; state.discardCount = 0
    state.players[1].hand = winning.slice(0, -1)
    state.wall = ['8s', '5t']
    const dealerWin = act(state, 'a', 'win')
    expect(dealerWin.events.find(e => e.type === 'self_draw').scoreEvent.totalFan).toBe(6)
    expect(dealerWin.discardCount).toBe(0)
    expect(dealerWin.current).toBe(1)
    const nextWin = act(dealerWin, 'b', 'win')
    expect(nextWin.events.filter(e => e.type === 'self_draw').map(e => e.scoreEvent.totalFan)).toEqual([6, 1])
    expect(nextWin.scores).toEqual(['576', '-180', '-198', '-198'])
  })
  it('preserves earthly scoring for a win on the dealer opening discard', () => {
    const state = playing(); state.discardCount = 0
    state.players[1].hand = winning.slice(0, -1)
    const next = act(discard(state), 'b', 'win')
    expect(next.events.find(e => e.type === 'discard_win').scoreEvent.totalFan).toBe(6)
    expect(next.scores).toEqual(['-192', '192', '0', '0'])
  })
  it('projects public event allowlist without scoring, hands, or drawn tiles', () => {
    expect(publicEvents([{ sequence:1, type:'draw', actorUid:'a', at:1000, tile:'5t', scoreEvent:{hand:winning}, private:'secret' }]))
      .toEqual([{sequence:1,type:'draw',actorUid:'a',at:1000}])
  })
  it('waits for all suit selections and never mutates input', () => {
    const initial = round()
    let state = initial
    for (const uid of seatUids) state = act(state, uid, 'select_suit', { suit: 's' })
    expect(initial.players.every(p => p.missingSuit === null)).toBe(true)
    expect(['discard', 'self_action']).toContain(state.phase)
    expect(state.version).toBe(4)
  })
  it('rejects wrong turns, unavailable tiles, mandatory suit violations and injected scoring', () => {
    const state = playing()
    state.players[0].hand.push('9s')
    expect(() => discard(state)).toThrow('MISSING_SUIT_FIRST')
    expect(() => act(state, 'b', 'discard', { tile: '9s' })).toThrow('NOT_YOUR_TURN')
    expect(() => act(state, 'a', 'discard', { tile: '8s' })).toThrow('TILE_NOT_IN_HAND')
    expect(() => act(state, 'a', 'discard', { tile: '9s', totalFan: 999 })).toThrow('INVALID_ACTION')
  })
  it('scores self draw with decimal strings and advances past winner', () => {
    const state = playing(); state.phase = 'self_action'; state.baseScore = Number.MAX_SAFE_INTEGER
    const next = act(state, 'a', 'win')
    expect(next.players[0].won).toBe(true)
    expect(next.current).toBe(1)
    expect(next.scores[0]).toBe(String(BigInt(state.baseScore) * 3n))
    expect(next.settlement.lines.reduce((sum, l) => sum + BigInt(l.finalScore), 0n)).toBe(0n)
    expect(() => JSON.stringify(next)).not.toThrow()
  })
  it('waits for all claims and resolves multiple wins before pung', () => {
    const state = playing()
    state.players[1].hand = winning.slice(0, -1)
    state.players[2].hand = winning.slice(0, -1)
    state.players[3].hand = ['5t','5t','9w']
    let next = discard(state)
    next = act(next, 'd', 'pung')
    next = act(next, 'c', 'win')
    expect(next.players[2].won).toBe(false)
    next = act(next, 'b', 'win')
    expect(next.players.map(p => p.won)).toEqual([false,true,true,false])
    expect(next.players[3].melds).toEqual([])
    expect(next.scores).toEqual(['-12','6','6','0'])
  })
  it('finishes when third player wins', () => {
    const state = playing()
    for (const p of state.players.slice(1)) p.hand = winning.slice(0,-1)
    let next = discard(state)
    for (const uid of ['d','c','b']) next = act(next, uid, 'win')
    expect(next.phase).toBe('finished')
    expect(next.finishedAt).toBe(1000)
    expect(next.players.map(p => p.winOrder)).toEqual([0,1,2,3])
  })
  it('resolves pung in seat priority and prevents double response', () => {
    const state = playing()
    state.players[1].hand = ['5t','5t','8w']; state.players[2].hand = ['5t','5t','9w']
    let next = act(discard(state), 'c', 'pung')
    expect(() => act(next, 'c', 'pass')).toThrow('INVALID_ACTION')
    next = act(next, 'b', 'pung')
    expect(next.current).toBe(1)
    expect(next.phase).toBe('discard')
    expect(next.players[1].melds[0].type).toBe('pung')
  })
  it.each(['point','concealed','added'])('performs %s kong with replacement draw and scoring', kind => {
    const state = playing(); state.wall = ['8w','9w']
    let next
    if (kind === 'point') {
      state.players[1].hand = ['5t','5t','5t','8w']
      next = act(discard(state), 'b', 'kong', { tile: '5t' })
    } else {
      state.phase = 'self_action'
      state.players[0].hand = kind === 'added' ? ['5t','8w'] : ['5t','5t','5t','5t','8w']
      if (kind === 'added') state.players[0].melds = [{ type:'pung', tiles:['5t','5t','5t'] }]
      next = act(state, 'a', 'kong', { tile: '5t' })
    }
    const actor = next.players[kind === 'point' ? 1 : 0]
    expect(actor.melds[0].type).toBe(`${kind}_kong`)
    expect(actor.hand).toContain('9w')
    expect(next.scores[kind === 'point' ? 1 : 0]).toBe(kind === 'point' ? '6' : '18')
  })
  it('publishes an added-kong payment only after a pung is upgraded', () => {
    const state = playing(); state.phase = 'self_action'; state.wall = ['8w', '9w']
    state.players[0].hand = ['5t', '8w']
    state.players[0].melds = [{ type: 'pung', tiles: ['5t', '5t', '5t'] }]
    const next = act(state, 'a', 'kong', { tile: '5t' })
    expect(next.players[0].melds[0]).toEqual({ type: 'added_kong', tiles: ['5t', '5t', '5t', '5t'] })
    expect(next.scores).toEqual(['18', '-6', '-6', '-6'])
    expect(next.settlement.lines.map(line => line.kongScore)).toEqual(['18', '-6', '-6', '-6'])
    expect(publicEvents(next.events).find(event => event.type === 'kong')).toMatchObject({
      kind: 'added', tile: '5t', scoreDelta: '18',
    })
  })
  it('allows robbing added kong before payment or upgrading meld', () => {
    const state = playing(); state.phase = 'self_action'
    state.players[0].hand = ['5t','8w']
    state.players[0].melds = [{type:'pung',tiles:['5t','5t','5t']}]
    state.players[1].hand = winning.slice(0,-1)
    let next = act(state, 'a', 'kong', { tile:'5t' })
    expect(next.scores).toEqual(['0','0','0','0'])
    next = act(next, 'b', 'win')
    expect(next.players[0].melds[0].type).toBe('pung')
    expect(next.players[0].hand).not.toContain('5t')
    expect(next.events.some(e => e.type === 'rob_kong')).toBe(true)
  })
  it('settles exhausted wall and emits monotonic dated events', () => {
    const state = playing(); state.wall = []
    const next = discard(state)
    expect(next.phase).toBe('finished')
    expect(next.events.at(-1).type).toBe('wall_draw')
    expect(next.events.map(e => e.sequence)).toEqual(next.events.map((_, i) => i+1))
    expect(next.events.every(e => e.at === 1000 && Object.hasOwn(e,'actorUid'))).toBe(true)
    expect(next.scores.reduce((sum, score) => sum + BigInt(score), 0n)).toBe(0n)
  })
  it('supports pausing and resuming a round with frozen deadlines and public events', () => {
    const state = playing()
    state.deadlineAt = 11000
    const paused = pauseRound(state, 'a', 4000)
    expect(paused.state.paused).toBe(true)
    expect(paused.state.deadlineAt).toBeNull()
    expect(paused.state.pausedRemainingMs).toBe(7000)
    expect(paused.events).toEqual([{ sequence: 1, type: 'match_paused', actorUid: 'a', at: 4000 }])
    expect(legalActions(paused.state, 'a')).toEqual([])
    expect(() => applyAction(paused.state, 'a', { type: 'discard', tile: '5t' }, 5000)).toThrow('ROOM_PAUSED')
    expect(() => pauseRound(paused.state, 'a', 5000)).toThrow('ROOM_ALREADY_PAUSED')
    expect(advanceTimeouts(paused.state, 999999).events).toEqual([])
    expect(viewFor(paused.state, 'b')).toMatchObject({ paused: true, pausedRemainingMs: 7000 })

    const resumed = resumeRound(paused.state, 'a', 60000)
    expect(resumed.state.paused).toBe(false)
    expect(resumed.state.deadlineAt).toBe(67000)
    expect(resumed.events).toEqual([{ sequence: 2, type: 'match_resumed', actorUid: 'a', at: 60000 }])
    expect(() => resumeRound(resumed.state, 'a', 61000)).toThrow('ROOM_NOT_PAUSED')
    expect(legalActions(resumed.state, 'a').length).toBeGreaterThan(0)
    expect(applyAction(resumed.state, 'a', { type: 'discard', tile: '5t' }, 62000).state.discardCount).toBe(5)
  })
  it('allows ending an active or paused round early without wall-draw penalties', () => {
    const state = playing()
    state.deadlineAt = 11000
    state.players[1].hand = ['1w', '2t', '3s', '4w', '5t', '6s', '7w', '8t', '9s', '1w', '2t', '3s', '4w']
    const paused = pauseRound(state, 'a', 4000).state
    const ended = endRound(paused, 'a', 9000)
    expect(ended.state.phase).toBe('finished')
    expect(ended.state.paused).toBe(false)
    expect(ended.state.endedReason).toBe('host_ended')
    expect(ended.state.scores).toEqual(['0', '0', '0', '0'])
    expect(ended.events).toEqual([{ sequence: 2, type: 'match_ended', actorUid: 'a', at: 9000 }])
    expect(viewFor(ended.state, 'b')).toMatchObject({ phase: 'finished', endedReason: 'host_ended' })
    expect(() => endRound(ended.state, 'a', 10000)).toThrow('ROOM_ALREADY_FINISHED')
  })
})

describe('authoritative room round foundation', () => {
  it('deals four copies of all 27 tiles with an extra dealer tile', () => {
    const state = round()
    const tiles = [...state.wall, ...state.players.flatMap(player => player.hand)]
    expect(tiles).toHaveLength(108)
    expect(new Set(tiles).size).toBe(27)
    for (const tile of new Set(tiles)) {
      expect(tile).toMatch(/^[1-9][wts]$/)
      expect(tiles.filter(value => value === tile)).toHaveLength(4)
    }
    expect(state.players.map(player => player.hand.length)).toEqual([14, 13, 13, 13])
    expect(state.wall).toHaveLength(55)
    expect(state.phase).toBe('select_suit')
    expect(state.version).toBe(0)
    expect(state.deadlineAt).toBeNull()
    expect(state.lastEventSequence).toBe(0)
  })

  it('uses deterministic injected randomness and matches the bot opening deal', () => {
    const state = round()
    expect(round()).toEqual(state)
    const bot = createBotGame({ humanName: 'a', random: () => 0.5 })
    expect(state.wall).toEqual(bot.wall)
    expect(state.players.map(player => player.hand)).toEqual(bot.players.map(player => player.hand))
    expect(createRound({ seatUids, random: () => 0 }).wall).not.toEqual(state.wall)
  })

  it.each([[], ['a', 'b', 'c'], ['a', 'b', 'c', 'a'], ['a', 'b', 'c', ''], ['a', 'b', 'c', ' '], ['a', 'b', 'c', 4]])('rejects invalid seats %j', invalid => {
    expect(() => createRound({ seatUids: invalid })).toThrow('INVALID_PLAYERS')
  })

  it.each([0, -1, 1.5, NaN, Infinity])('rejects invalid base score %s', baseScore => {
    expect(() => createRound({ seatUids, baseScore })).toThrow('INVALID_SCORING_RULES')
  })

  it('advertises only initial suit choices to each eligible seat', () => {
    const state = round()
    for (const uid of seatUids) expect(legalActions(state, uid)).toEqual([
      { type: 'select_suit', suit: 'w' }, { type: 'select_suit', suit: 't' }, { type: 'select_suit', suit: 's' },
    ])
    state.players[1].missingSuit = 'w'
    expect(legalActions(state, 'b')).toEqual([])
    state.players[2].won = true
    expect(legalActions(state, 'c')).toEqual([])
    state.phase = 'finished'
    expect(legalActions(state, 'a')).toEqual([])
  })

  it('rejects non-seat viewers and action requests', () => {
    expect(() => viewFor(round(), 'outsider')).toThrow('UNKNOWN_PLAYER')
    expect(() => legalActions(round(), 'outsider')).toThrow('UNKNOWN_PLAYER')
  })

  it('projects only the viewing seat hand with detached public state', () => {
    const state = round()
    state.players[1].melds.push({ type: 'pung', tiles: ['1w', '1w', '1w'] })
    state.players[1].privateMarker = 'secret'
    state.events.push({ type: 'wall_draw', players: state.players })
    for (const uid of seatUids) {
      const view = viewFor(state, uid)
      expect(view.wall).toBeUndefined()
      expect(view.events).toBeUndefined()
      expect(view.wallCount).toBe(55)
      for (const player of view.players) {
        expect(player.handCount).toBe(state.players.find(p => p.uid === player.uid).hand.length)
        expect(player.privateMarker).toBeUndefined()
        if (player.uid === uid) expect(player.hand).toEqual(state.players.find(p => p.uid === uid).hand)
        else expect(player.hand).toBeUndefined()
      }
    }
    const view = viewFor(state, 'a')
    view.players[0].hand.pop()
    view.players[1].melds[0].tiles.pop()
    view.players[1].discards.push('9s')
    view.legalActions[0].suit = 'bad'
    expect(state.players[0].hand).toHaveLength(14)
    expect(state.players[1].melds[0].tiles).toHaveLength(3)
    expect(state.players[1].discards).toEqual([])
    expect(legalActions(state, 'a')[0].suit).toBe('w')
  })
})
