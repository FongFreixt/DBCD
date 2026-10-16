import { afterEach, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { computed, ref } from 'vue'
import { createBotPlayback } from '../../src/features/games/bot-playback.js'
import { createBotGame, getLegalActions, playHumanAction, playBotTurns, publicBotEvents } from '../../src/domain/mahjong/bot-game.js'

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
const clock = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: id => clearTimeout(id) }
function ready(seed = 1) {
  let value = seed
  let game = createBotGame({ humanName: '玩家', random: () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296 } })
  game = playHumanAction(game, { type: 'select_suit', suit: 'w' })
  game = playHumanAction(game, getLegalActions(game).find(action => action.type === 'discard'))
  game.publicEvents = []; game.publicSequence = 0
  return game
}
it('waits 2,000 ms before each bot discard and publishes each event once', () => {
  vi.useFakeTimers()
  const events = []
  const playback = createBotPlayback({ clock, onEvent: event => events.push(event) })
  playback.start(ready())
  vi.advanceTimersByTime(1999)
  expect(events.filter(event => event.type === 'discard')).toHaveLength(0)
  vi.advanceTimersByTime(1)
  expect(events.filter(event => event.type === 'discard')).toHaveLength(1)
  vi.advanceTimersByTime(1999)
  expect(events.filter(event => event.type === 'discard')).toHaveLength(1)
  vi.runAllTimers()
  expect(new Set(events.map(event => event.sequence)).size).toBe(events.length)
})
it('cancel and restart invalidate old timers even if the clock delivers cancelled callbacks', () => {
  const callbacks = [], events = []
  const playback = createBotPlayback({ clock: { setTimeout: fn => { callbacks.push(fn); return callbacks.length }, clearTimeout() {} }, onEvent: event => events.push(event) })
  playback.start(ready(1))
  playback.cancel()
  callbacks[0]()
  expect(events).toHaveLength(0)
  playback.start(ready(2))
  const old = callbacks[1]
  playback.start(ready(3))
  old()
  expect(events).toHaveLength(0)
  callbacks[2]()
  expect(events.filter(event => event.type === 'discard')).toHaveLength(1)
})
it.each([
  ['win', ['1t', '2t', '3t', '4t', '5t', '6t', '7t', '8t', '9t', '1s', '2s', '3s', '5s']],
  ['kong', ['5s', '5s', '5s', '1t', '2t', '4t', '6t', '8t', '9t', '1s', '2s', '4s', '7s']],
])('keeps a discard visible before the next seat draw emits %s', (type, hand) => {
  vi.useFakeTimers()
  const game = ready(7), events = []
  game.current = 1; game.phase = 'discard'
  game.players[1].missingSuit = 'w'
  game.players[1].hand = ['1w', '2w', '3w', '4w', '5w', '6w', '7w', '8w', '9w', '1t', '3t', '5t', '7t', '9t']
  game.players[2].missingSuit = 'w'; game.players[2].hand = hand
  game.wall.push('5s')
  const playback = createBotPlayback({ clock, onEvent: event => events.push(event) })
  playback.start(game)
  vi.advanceTimersByTime(2000)
  expect(events.map(event => event.type)).toEqual(['discard'])
  vi.advanceTimersByTime(1999)
  expect(events.map(event => event.type)).toEqual(['discard'])
  vi.advanceTimersByTime(1)
  expect(events.map(event => event.type)).toEqual(['discard', type])
  if (type === 'kong') expect(events[1]).not.toHaveProperty('tile')
  playback.cancel()
})
it('delivers public pung, kong and win callouts once including human actions', () => {
  vi.useFakeTimers()
  const game = createBotGame({ humanName: '玩家' })
  game.publicEvents = ['pung', 'kong', 'win'].map((type, index) => ({ sequence: index + 1, actorSeat: 0, type }))
  game.publicSequence = 3
  const events = []
  const playback = createBotPlayback({ clock, onEvent: event => events.push(event) })
  playback.start(game)
  expect(events.map(event => event.type)).toEqual(['pung'])
  vi.advanceTimersByTime(1999)
  expect(events).toHaveLength(1)
  vi.advanceTimersByTime(1)
  expect(events.map(event => event.type)).toEqual(['pung', 'kong'])
  vi.runAllTimers(); playback.start(game); vi.runAllTimers()
  expect(events.map(event => event.type)).toEqual(['pung', 'kong', 'win'])
})

it('the page cancels on hide/unload/restart, resumes saved steps and writes each finished result once', () => {
  vi.useFakeTimers()
  const hooks = {}, result = vi.fn(), stored = new Map()
  const saved = ready(7)
  stored.set('mahjong-bot-active:owner', saved)
  vi.stubGlobal('uni', { getStorageSync: key => stored.get(key), setStorageSync: (key, value) => stored.set(key, value), showToast: vi.fn() })
  const deps = { ref, computed, createBotGame, getLegalActions, playHumanAction, publicBotEvents, createBotPlayback,
    appendBotResult: result, enterLandscape: () => () => {},
    createAnnouncer: () => ({ state: {}, dispose() {}, handle() {} }),
    getAuthSession: () => ({ uid: 'owner', userInfo: { nickname: '玩家' } }),
    onLoad: fn => { hooks.load = fn }, onShow: fn => { hooks.show = fn }, onHide: fn => { hooks.hide = fn }, onUnload: fn => { hooks.unload = fn } }
  const script = readFileSync(new URL('../../src/pages/games/bot-match.vue', import.meta.url), 'utf8').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
  const page = new Function(...Object.keys(deps), `${script}; return { game, newMatch, persist };`)(...Object.values(deps))
  hooks.load(); hooks.show()
  const count = page.game.value.discardCount
  vi.advanceTimersByTime(1999)
  hooks.hide(); vi.runAllTimers()
  expect(page.game.value.discardCount).toBe(count)
  hooks.show(); vi.advanceTimersByTime(2000)
  expect(page.game.value.discardCount).toBe(count + 1)
  expect(stored.get('mahjong-bot-active:owner').discardCount).toBe(count + 1)
  page.newMatch(); vi.runAllTimers()
  expect(page.game.value.phase).toBe('select_suit')
  hooks.unload(); vi.runAllTimers()
  page.game.value.phase = 'finished'; page.game.value.finishedAt = 123
  page.persist(); page.persist()
  expect(result).toHaveBeenCalledTimes(1)
})
it('finishes fixed seeds with the same scores and settlement events as immediate play', () => {
  vi.useFakeTimers()
  for (const seed of [1, 7, 19]) {
    let immediate = ready(seed), paced = structuredClone(immediate)
    const playback = createBotPlayback({ clock, onState: state => { paced = state } })
    for (let turn = 0; turn < 300 && immediate.phase !== 'finished'; turn++) {
      immediate = playBotTurns(immediate)
      playback.start(paced); vi.runAllTimers()
      expect(paced.events).toEqual(immediate.events)
      expect(paced.scores).toEqual(immediate.scores)
      if (immediate.phase === 'finished') break
      const actions = getLegalActions(immediate)
      const action = actions.find(item => item.type === 'win') || actions.find(item => item.type === 'discard') || actions.find(item => item.type === 'pass') || actions[0]
      immediate = playHumanAction(immediate, action)
      paced = playHumanAction(paced, action)
    }
    expect(paced.phase).toBe('finished')
    playback.cancel()
  }
})
