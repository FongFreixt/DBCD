import { publicBotEvents, stepBotTurn } from '../../domain/mahjong/bot-game.js'

const PAUSE = 2000

export function createBotPlayback({ clock = globalThis, onState = () => {}, onEvent = () => {} } = {}) {
  let timer, generation = 0, game, seen = 0, matchId, pending = []
  function cancel() {
    generation++
    if (timer !== undefined) clock.clearTimeout(timer)
    timer = undefined
  }
  function later(callback, delay, token) {
    timer = clock.setTimeout(() => {
      if (token !== generation) return
      timer = undefined
      callback()
    }, delay)
  }
  function collect() {
    pending = publicBotEvents(game).filter(event => event.sequence > seen)
  }
  function pump(token) {
    if (token !== generation) return
    if (pending.length) {
      const event = pending.shift()
      seen = event.sequence
      onEvent(event)
      // Give every public callout its own visible interval, including multi-wins.
      // A following draw may immediately win or kong, so even a discard must
      // finish its visible interval before another operation can publish.
      later(() => pump(token), PAUSE, token)
      return
    }
    if (game.phase !== 'draw' && !(game.phase === 'discard' && game.players[game.current].isBot)) return
    const step = () => {
      if (token !== generation) return
      game = stepBotTurn(game)
      onState(game)
      collect()
      pump(token)
    }
    if (game.phase === 'discard') later(step, PAUSE, token)
    else step()
  }
  function start(source, { skipHistory = false } = {}) {
    cancel()
    game = source
    if (matchId !== game.id) { matchId = game.id; seen = 0 }
    if (skipHistory) seen = game.publicSequence || 0
    collect()
    pump(generation)
  }
  return { start, cancel }
}
