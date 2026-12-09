import { describe, expect, it } from 'vitest'
import { createBotGame, chooseMissingSuit, playBotTurns, playHumanAction, getLegalActions, stepBotTurn } from '../../src/domain/mahjong/bot-game.js'

it('advances only one bot operation without changing its source', () => {
  const game = createBotGame({ humanName: '玩家', random: () => 0.2 })
  game.phase = 'draw'; game.current = 1
  const original = structuredClone(game)
  const next = stepBotTurn(game)
  expect(game).toEqual(original)
  expect(next.wall).toHaveLength(game.wall.length - 1)
  expect(next.discardCount).toBe(0)
})

describe('local Sichuan mahjong bot match', () => {
  it('automatically fills three bot seats, deals valid physical tiles and waits for human missing suit', () => {
    const game = createBotGame({ humanName: '竹影', random: () => 0.3 })
    expect(game.players.map(player => player.name)).toEqual(['竹影', '竹豆', '火锅', '山城'])
    expect(game.players.filter(player => player.isBot)).toHaveLength(3)
    expect(game.players[0].missingSuit).toBe(null)
    expect(game.players.slice(1).every(player => ['w', 't', 's'].includes(player.missingSuit))).toBe(true)
    expect(game.players.reduce((total, player) => total + player.hand.length, game.wall.length)).toBe(108)
    expect(game.phase).toBe('select_suit')
  })

  it('chooses the least represented suit and forces missing-suit discards first', () => {
    expect(chooseMissingSuit(['1w', '2w', '1t', '2t', '3t', '1s'])).toBe('s')
    let game = createBotGame({ humanName: '竹影', random: () => 0.4 })
    game = playHumanAction(game, { type: 'select_suit', suit: 'w' })
    expect(game.phase).toBe('discard')
    const allowed = getLegalActions(game).filter(action => action.type === 'discard')
    expect(allowed.length).toBeGreaterThan(0)
    expect(allowed.every(action => action.tile.endsWith('w'))).toBe(true)
    expect(() => playHumanAction(game, { type: 'discard', tile: '9z' })).toThrow()
  })

  it('runs bot turns until the human can act again or the match ends', () => {
    let game = createBotGame({ humanName: '竹影', random: () => 0.2 })
    game = playHumanAction(game, { type: 'select_suit', suit: 'w' })
    const tile = getLegalActions(game).find(action => action.type === 'discard').tile
    game = playBotTurns(playHumanAction(game, { type: 'discard', tile }))
    expect(['discard', 'claim', 'finished']).toContain(game.phase)
    expect(game.events.every(event => typeof event === 'object')).toBe(true)
  })

  it('recognizes a dealer opening hand as six-fan heavenly win', () => {
    const game = createBotGame({ humanName: '竹影', random: () => 0.3 })
    game.players[0].hand = ['1t', '2t', '3t', '4t', '5t', '6t', '7t', '8t', '9t', '1s', '2s', '3s', '5s', '5s']
    const selected = playHumanAction(game, { type: 'select_suit', suit: 'w' })
    expect(selected.phase).toBe('self_action')
    const won = playHumanAction(selected, { type: 'win' })
    expect(won.events[0]).toMatchObject({ type: 'self_draw', totalFan: 6, winnerId: 'seat-0' })
  })
  it('upgrades a previous pung to an added kong and publishes the independent payment', () => {
    const game = createBotGame({ humanName: '竹影', baseScore: 6, random: () => 0.3 })
    game.phase = 'self_action'; game.current = 0; game.wall = ['8w', '9w']
    game.players[0].missingSuit = 's'
    game.players[0].hand = ['5t', '8w']
    game.players[0].melds = [{ type: 'pung', tiles: ['5t', '5t', '5t'] }]
    for (const opponent of game.players.slice(1)) { opponent.hand = ['9s']; opponent.missingSuit = 's' }
    const action = getLegalActions(game).find(item => item.type === 'kong' && item.kind === 'added')
    expect(action).toEqual({ type: 'kong', kind: 'added', tile: '5t' })
    const next = playHumanAction(game, action)
    expect(next.players[0].melds[0]).toEqual({ type: 'added_kong', tiles: ['5t', '5t', '5t', '5t'] })
    expect(next.scores).toEqual([18, -6, -6, -6])
    expect(next.publicEvents.at(-1)).toMatchObject({ type: 'kong', kind: 'added', tile: '5t', scoreDelta: '18' })
  })

  it('can complete seeded four-seat games with balanced automatic scores', () => {
    for (const seed of Array.from({ length: 30 }, (_, index) => index + 1)) {
      let value = seed
      const random = () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296 }
      let game = createBotGame({ humanName: '竹影', random })
      for (let step = 0; step < 300 && game.phase !== 'finished'; step++) {
        const actions = getLegalActions(game)
        if (!actions.length) throw new Error(`No legal human action in phase ${game.phase}`)
        const action = actions.find(item => item.type === 'win') || actions.find(item => item.type === 'select_suit' && item.suit === 'w') ||
          actions.find(item => item.type === 'discard') || actions.find(item => item.type === 'pass') || actions[0]
        game = playBotTurns(playHumanAction(game, action))
      }
      expect(game.phase).toBe('finished')
      expect(game.scores.reduce((sum, score) => sum + score, 0)).toBe(0)
      expect(game.players.filter(player => player.won).length).toBeLessThanOrEqual(3)
    }
  })
})
