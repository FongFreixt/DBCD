import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { createBotGame } from '../../src/domain/mahjong/bot-game.js'

const require = createRequire(import.meta.url)
const { createRound, viewFor, legalActions } = require('../../uniCloud-alipay/cloudfunctions/mahjong-room/engine.js')
const seatUids = ['a', 'b', 'c', 'd']
const round = () => createRound({ seatUids, baseScore: 6, random: () => 0.5 })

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
