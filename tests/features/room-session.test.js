import { afterEach, describe, expect, it, vi } from 'vitest'
import { getRoomApi, makeRoomApi } from '../../src/features/rooms/room-api.js'
import { createRoomSession } from '../../src/features/rooms/room-session.js'

const code = 'ABCD2345'
const event = sequence => ({ sequence, type: 'discard', actorUid: 'a', at: 1000, tile: '3s' })
const view = (version = 1, events = []) => ({ code, status: 'playing', version,
  lastEventSequence: events.at(-1)?.sequence || 0, events, serverNow: 50000, deadlineAt: 65000,
  players: [{ uid: 'a', hand: ['3s'] }, { uid: 'b', handCount: 13 }], legalActions: [] })
const failure = code => Object.assign(new Error(code), { code })
function setup(overrides = {}, storage = new Map()) {
  let now = 1000
  const tasks = new Map()
  let id = 0
  const scheduler = {
    setTimeout(fn, delay) { tasks.set(++id, { fn, delay }); return id },
    clearTimeout(key) { tasks.delete(key) },
  }
  const api = { snapshot: vi.fn(async () => view(1, [event(1)])), submit: vi.fn(async () => view(2, [event(2)])), ...overrides }
  const onAuthRequired = vi.fn()
  const session = createRoomSession({ api, storage, clock: () => now, scheduler, onAuthRequired })
  return { session, api, tasks, storage, onAuthRequired, advance: ms => { now += ms },
    async tick() { const [key, task] = tasks.entries().next().value; tasks.delete(key); await task.fn() } }
}
afterEach(() => vi.unstubAllGlobals())

describe('room API', () => {
  it('mirrors all service calls and unwraps the cloud envelope', async () => {
    const methods = ['createRoom', 'joinRoom', 'leaveRoom', 'rematch', 'setReady', 'addBot', 'removeBot', 'startRoom', 'pauseMatch', 'resumeMatch', 'endMatch', 'snapshot', 'submit']
    const cloud = Object.fromEntries(methods.map(method => [method, vi.fn(async input => ({ ok: true, data: input }))]))
    const api = makeRoomApi(cloud)
    for (const method of methods) {
      const input = { roomCode: code }
      expect(await api[method](input)).toEqual(input)
      expect(cloud[method]).toHaveBeenCalledWith(input)
    }
    vi.stubGlobal('uniCloud', { importObject: vi.fn(() => cloud) })
    await getRoomApi().snapshot({ roomCode: code })
    expect(uniCloud.importObject).toHaveBeenCalledWith('mahjong-room', { customUI: true })
  })
  it('rejects returned cloud errors as well as thrown errors', async () => {
    const api = makeRoomApi({ snapshot: async () => ({ errCode: 'VERSION_CONFLICT', errMsg: 'stale' }) })
    await expect(api.snapshot({})).rejects.toMatchObject({ code: 'VERSION_CONFLICT' })
  })
})

describe('room sessions', () => {
  it('calls browser timers with the global receiver', async () => {
    const set = vi.fn(function() {
      if (this !== globalThis) throw new TypeError('Illegal invocation')
      return 7
    })
    const clear = vi.fn(function() {
      if (this !== globalThis) throw new TypeError('Illegal invocation')
    })
    vi.stubGlobal('setTimeout', set)
    vi.stubGlobal('clearTimeout', clear)
    try {
      const session = createRoomSession({
        api: { snapshot: async () => ({ code, status: 'lobby', version: 0, events: [] }) },
        storage: { get: () => null, set: () => {} },
      })
      await session.connect(code)
      expect(set).toHaveBeenCalledOnce()
      session.stop()
      expect(clear).toHaveBeenCalledWith(7)
    } finally { vi.unstubAllGlobals() }
  })
  it('shows the full 30-second exchange countdown', async () => {
    const h = setup({ snapshot: vi.fn(async () => ({ code, status: 'playing', phase: 'exchange3', version: 0,
      serverNow: 1000, deadlineAt: 31000, players: [{ uid: 'a', hand: ['1w'] }], events: [] })) })
    await h.session.connect(code)
    expect(h.session.state.countdown).toBe(30)
  })
  it('accepts room events on Android runtimes without Array.at', async () => {
    const original = Array.prototype.at
    try {
      Array.prototype.at = undefined
      const h = setup({ snapshot: vi.fn(async () => ({ code, status: 'lobby', version: 0,
        lastEventSequence: 1, events: [event(1)], seats: [{ uid: 'a' }] })) })
      await h.session.connect(code)
      expect(h.session.state.status).toBe('connected')
      expect(h.session.state.lastSequence).toBe(1)
    } finally { Array.prototype.at = original }
  })
  it('polls a playing room every two seconds with one scheduler and deduplicates events', async () => {
    const h = setup()
    await h.session.connect(code)
    expect(h.session.state.roomCode).toBe(code)
    expect([...h.tasks.values()].map(t => t.delay)).toEqual([2000])
    h.api.snapshot.mockResolvedValueOnce(view(3, [event(1), event(2), event(2)]))
    await h.tick()
    h.api.snapshot.mockResolvedValueOnce(view(2, [event(1)]))
    await h.tick()
    expect(h.session.state.snapshot.version).toBe(3)
    expect(h.session.events.map(e => e.sequence)).toEqual([1, 2])
    expect(h.api.snapshot).toHaveBeenLastCalledWith({ roomCode: code, sinceSequence: 2 })
    await h.session.connect(code)
    expect(h.tasks.size).toBe(1)
  })
  it('uses slower lobby and finished polls but keeps claim prompts timely', async () => {
    const h = setup({ snapshot: vi.fn().mockResolvedValueOnce({ code, status: 'lobby', version: 0, events: [] })
      .mockResolvedValueOnce({ code, status: 'playing', phase: 'claim', version: 1, events: [] })
      .mockResolvedValueOnce({ code, status: 'finished', phase: 'finished', version: 2, events: [] }) })
    await h.session.connect(code)
    expect([...h.tasks.values()][0].delay).toBe(8000)
    await h.tick()
    expect([...h.tasks.values()][0].delay).toBe(1000)
    await h.tick()
    expect([...h.tasks.values()][0].delay).toBe(15000)
  })
  it('uses an authoritative action response without fetching another snapshot', async () => {
    const h = setup()
    const room = { code, status: 'lobby', version: 0, events: [], seats: [{ uid: 'a' }] }
    await h.session.connect(code, room)
    expect(h.api.snapshot).not.toHaveBeenCalled()
    expect(h.session.state.snapshot).toEqual(room)
    expect([...h.tasks.values()][0].delay).toBe(8000)
  })
  it('restores only room code and cursor and fetches all missed events', async () => {
    const h = setup()
    await h.session.connect(code)
    h.session.stop()
    expect([...h.storage.values()]).toEqual([{ roomCode: code, lastSequence: 1, updatedAt: 1000 }])
    const next = setup({ snapshot: vi.fn(async () => view(4, [event(2), event(3)])) }, h.storage)
    await next.session.connect()
    expect(next.api.snapshot).toHaveBeenCalledWith({ roomCode: code, sinceSequence: 1 })
    expect(next.session.events.map(e => e.sequence)).toEqual([2, 3])
    expect(next.session.state.snapshot.version).toBe(4)
    expect([...next.storage.values()]).toEqual([{ roomCode: code, lastSequence: 3, updatedAt: 1000 }])
  })
  it('backs off offline polls exponentially and resets after recovery', async () => {
    const h = setup()
    await h.session.connect(code)
    h.api.snapshot.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'))
    await h.tick()
    expect(h.session.state.status).toBe('offline')
    expect([...h.tasks.values()][0].delay).toBe(4000)
    await h.tick()
    expect([...h.tasks.values()][0].delay).toBe(8000)
    await h.tick()
    expect(h.session.state.status).toBe('connected')
    expect([...h.tasks.values()][0].delay).toBe(2000)
  })
  it('keeps retrying a failed first entrant without requiring the reconnect button', async () => {
    const h = setup()
    await h.session.connect(code)
    h.api.snapshot.mockRejectedValueOnce(new Error('events')).mockRejectedValueOnce(new Error('events'))
      .mockRejectedValueOnce(new Error('events')).mockResolvedValueOnce(view(1, []))
    await h.tick()
    expect(h.session.state.status).toBe('offline')
    await h.tick()
    await h.tick()
    expect([...h.tasks.values()][0].delay).toBe(16000)
    await h.tick()
    expect(h.session.state.status).toBe('connected')
    expect([...h.tasks.values()][0].delay).toBe(2000)
  })
  it('shows a newly joined seat to the first entrant on the next poll', async () => {
    const first = { code, status: 'lobby', version: 0, seats: [{ uid: 'a', ready: false }], events: [] }
    const second = { ...first, seats: [...first.seats, { uid: 'b', ready: false }] }
    const h = setup({ snapshot: vi.fn().mockResolvedValueOnce(first).mockResolvedValue(second) })
    await h.session.connect(code)
    expect(h.session.state.snapshot.seats).toHaveLength(1)
    await h.tick()
    expect(h.session.state.snapshot.seats.map(seat => seat.uid)).toEqual(['a', 'b'])
  })
  it('keeps confirmed seats visible during a same-room reconnect', async () => {
    let resolve
    const h = setup()
    await h.session.connect(code)
    const confirmed = h.session.state.snapshot
    h.api.snapshot.mockImplementationOnce(() => new Promise(done => { resolve = done }))
    const reconnecting = h.session.connect(code)
    expect(h.session.state.status).toBe('connecting')
    expect(h.session.state.snapshot).toBe(confirmed)
    resolve(view(2, []))
    await reconnecting
    expect(h.session.state.status).toBe('connected')
  })
  it('stops on leaving a view and ignores a late response', async () => {
    let resolve
    const h = setup({ snapshot: () => new Promise(r => { resolve = r }) })
    const connecting = h.session.connect(code)
    h.session.stop()
    resolve(view())
    await connecting
    expect(h.tasks.size).toBe(0)
    expect(h.session.state.status).toBe('stopped')
    expect(h.session.state.snapshot).toBeNull()
    await expect(h.session.submit({ type: 'discard' })).rejects.toMatchObject({ code: 'SESSION_STOPPED' })
  })
  it('keeps a pending action through network failure and suppresses concurrent submissions', async () => {
    let reject
    const h = setup({ submit: vi.fn(() => new Promise((_, r) => { reject = r })) })
    await h.session.connect(code)
    const action = { type: 'discard', tile: '3s' }
    const first = h.session.submit(action)
    const second = h.session.submit(action)
    expect(h.api.submit).toHaveBeenCalledTimes(1)
    expect(h.session.state.pendingAction.action).toEqual(action)
    reject(new Error('offline'))
    await expect(first).rejects.toThrow('offline')
    await expect(second).rejects.toThrow('offline')
    const input = h.api.submit.mock.calls[0][0]
    h.api.submit.mockResolvedValueOnce(view(2, [event(2)]))
    await h.session.submit(action)
    expect(h.api.submit).toHaveBeenLastCalledWith(input)
    expect(h.session.state.pendingAction).toBeNull()
    expect(h.session.events.map(e => e.sequence)).toEqual([1, 2])
  })
  it.each(['VERSION_CONFLICT', 'INVALID_ACTION', 'NOT_YOUR_TURN', 'TILE_NOT_IN_HAND',
    'MISSING_SUIT_FIRST', 'INVALID_WIN', 'DECISION_EXPIRED', 'INVALID_EXCHANGE', 'INVALID_KONG',
    'ROOM_PAUSED', 'ROOM_ALREADY_FINISHED'])(
    'refreshes after definitive %s rejection and permits a new legal action', async errorCode => {
    const h = setup({ submit: vi.fn().mockRejectedValueOnce(failure(errorCode)).mockResolvedValueOnce(view(5, [event(4)])) })
    await h.session.connect(code)
    h.api.snapshot.mockResolvedValueOnce(view(4, [event(2), event(3)]))
    await expect(h.session.submit({ type: 'discard', tile: '3s' })).rejects.toMatchObject({ code: errorCode })
    expect(h.session.state.snapshot.version).toBe(4)
    expect(h.session.state.pendingAction).toBeNull()
    expect(h.tasks.size).toBe(1)
    await expect(h.session.submit({ type: 'discard', tile: '4s' })).resolves.toMatchObject({ version: 5 })
    const [first, second] = h.api.submit.mock.calls.map(([input]) => input)
    expect(second.actionId).not.toBe(first.actionId)
    expect(second.expectedVersion).toBe(4)
    expect(second.action.tile).toBe('4s')
  })
  it('releases a definitely rejected action even if its snapshot refresh is offline', async () => {
    const h = setup({ submit: vi.fn().mockRejectedValueOnce(failure('INVALID_ACTION')).mockResolvedValueOnce(view(2)) })
    await h.session.connect(code)
    h.api.snapshot.mockRejectedValueOnce(new Error('offline'))
    await expect(h.session.submit({ type: 'discard', tile: '3s' })).rejects.toThrow()
    expect(h.session.state.pendingAction).toBeNull()
    expect(h.session.state.status).toBe('offline')
    await h.tick()
    await expect(h.session.submit({ type: 'pass' })).resolves.toMatchObject({ version: 2 })
  })
  it('preserves saved membership on submit auth failure and stop clears pending memory', async () => {
    const h = setup({ submit: vi.fn().mockRejectedValueOnce(failure('UNAUTHORIZED')) })
    await h.session.connect(code)
    await expect(h.session.submit({ type: 'discard', tile: '3s' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    expect(h.session.state.status).toBe('auth-required')
    expect(h.onAuthRequired).toHaveBeenCalledOnce()
    expect(h.tasks.size).toBe(0)
    expect([...h.storage.values()]).toEqual([{ roomCode: code, lastSequence: 1, updatedAt: 1000 }])
    h.session.stop()
    expect(h.session.state.pendingAction).toBeNull()
    expect(h.session.state.snapshot).toBeNull()
    expect(h.tasks.size).toBe(0)
  })
  it('reconciles a lost successful response by refreshing a duplicate action', async () => {
    const h = setup({ submit: vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(failure('DUPLICATE_ACTION')) })
    await h.session.connect(code)
    const action = { type: 'discard', tile: '3s' }
    await expect(h.session.submit(action)).rejects.toThrow('offline')
    h.api.snapshot.mockResolvedValueOnce(view(2, [event(2)]))
    await expect(h.session.submit(action)).resolves.toMatchObject({ version: 2 })
    expect(h.session.state.pendingAction).toBeNull()
    expect(h.session.events.map(e => e.sequence)).toEqual([1, 2])
  })
  it('retains the same id after a lost success then rate-limited retry until duplicate reconciliation', async () => {
    const h = setup({ submit: vi.fn().mockRejectedValueOnce(new Error('lost response'))
      .mockRejectedValueOnce(failure('RATE_LIMITED')).mockRejectedValueOnce(failure('DUPLICATE_ACTION')) })
    await h.session.connect(code)
    const action = { type: 'discard', tile: '3s' }
    await expect(h.session.submit(action)).rejects.toThrow('lost response')
    const pending = h.session.state.pendingAction
    await expect(h.session.submit(action)).rejects.toMatchObject({ code: 'RATE_LIMITED' })
    expect(h.session.state.pendingAction).toBe(pending)
    expect(h.api.snapshot).toHaveBeenCalledTimes(1)
    await expect(h.session.submit({ type: 'pass' })).rejects.toMatchObject({ code: 'ACTION_PENDING' })
    h.api.snapshot.mockResolvedValueOnce(view(2, [event(2)]))
    await expect(h.session.submit(action)).resolves.toMatchObject({ version: 2 })
    expect(h.api.submit.mock.calls.map(([input]) => input.actionId)).toEqual([pending.actionId, pending.actionId, pending.actionId])
    expect(h.session.state.pendingAction).toBeNull()
    expect(h.session.events.map(e => e.sequence)).toEqual([1, 2])
  })
  it('rejects a different action while an uncertain action is pending', async () => {
    const h = setup({ submit: vi.fn().mockRejectedValueOnce(new Error('offline')) })
    await h.session.connect(code)
    await expect(h.session.submit({ type: 'discard', tile: '3s' })).rejects.toThrow('offline')
    await expect(h.session.submit({ type: 'discard', tile: '4s' })).rejects.toMatchObject({ code: 'ACTION_PENDING' })
    expect(h.api.submit).toHaveBeenCalledTimes(1)
  })
  it('routes auth failures to login and keeps the saved room and server seat', async () => {
    const h = setup()
    await h.session.connect(code)
    h.api.snapshot.mockRejectedValueOnce(failure('uni-id-token-expired'))
    await h.tick()
    expect(h.onAuthRequired).toHaveBeenCalledOnce()
    expect(h.session.state.status).toBe('auth-required')
    expect(h.tasks.size).toBe(0)
    expect([...h.storage.values()]).toEqual([{ roomCode: code, lastSequence: 1, updatedAt: 1000 }])
    expect(h.api.submit).not.toHaveBeenCalled()
  })
  it('derives a capped fifteen-second countdown from server time without submitting timeouts', async () => {
    const h = setup()
    await h.session.connect(code)
    expect(h.session.state.countdown).toBe(15)
    h.advance(3200)
    expect(h.session.state.countdown).toBe(12)
    h.advance(15000)
    expect(h.session.state.countdown).toBe(0)
    expect(h.api.submit).not.toHaveBeenCalled()
  })
  it('automatically retries simultaneous exchange3 after a version conflict when still legal', async () => {
    const initial = { code, status: 'playing', phase: 'exchange3', version: 0, serverNow: 1000, deadlineAt: 31000,
      players: [{ uid: 'a', hand: ['1w', '2w', '3w'] }], legalActions: [{ type: 'exchange3' }], events: [] }
    const refreshed = { ...initial, version: 1, exchangeProgress: 1 }
    const completed = { ...initial, version: 4, phase: 'select_suit', exchangeReceivedTiles: ['4t', '5t', '6t'],
      legalActions: [{ type: 'select_suit', suit: 'w' }], events: [{ sequence: 4, type: 'exchange_complete', at: 2000 }] }
    const h = setup({
      snapshot: vi.fn().mockResolvedValueOnce(initial).mockResolvedValueOnce(refreshed),
      submit: vi.fn().mockRejectedValueOnce(failure('VERSION_CONFLICT')).mockResolvedValueOnce(completed),
    })
    await h.session.connect(code)
    const result = await h.session.submit({ type: 'exchange3', tiles: ['1w', '2w', '3w'] })
    expect(result.phase).toBe('select_suit')
    expect(h.api.submit).toHaveBeenCalledTimes(2)
    expect(h.api.submit.mock.calls[0][0].expectedVersion).toBe(0)
    expect(h.api.submit.mock.calls[1][0].expectedVersion).toBe(1)
    expect(h.api.submit.mock.calls[1][0].actionId).not.toBe(h.api.submit.mock.calls[0][0].actionId)
    expect(h.session.state.pendingAction).toBeNull()
  })

  it('freezes displayed countdown while the match is paused by the host', async () => {
    const h = setup({ snapshot: vi.fn(async () => ({ code, status: 'playing', phase: 'discard', version: 2,
      paused: true, pausedRemainingMs: 6400, deadlineAt: null, serverNow: 50000,
      players: [{ uid: 'a', hand: ['3s'] }], events: [] })) })
    await h.session.connect(code)
    expect(h.session.state.countdown).toBe(7)
    h.advance(20000)
    expect(h.session.state.countdown).toBe(7)
  })
})
