import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { createBotGame } from '../../src/domain/mahjong/bot-game.js'

const require = createRequire(import.meta.url)
const { createRound, viewFor, legalActions, applyAction, publicEvents } = require('../../uniCloud-alipay/cloudfunctions/mahjong-room/engine.js')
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
