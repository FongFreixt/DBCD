import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { createMemoryDb } from '../helpers/memory-db.js'

const require = createRequire(import.meta.url)
// Optional loading lets the first RED report the missing factory as an assertion.
let roomModule = {}
try { roomModule = require('../../uniCloud-alipay/cloudfunctions/mahjong-room/index.obj.js') }
catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error }
const ids = ['a', 'b', 'c', 'd']
function setup() {
  expect(roomModule.createRoomService).toBeTypeOf('function')
  const db = createMemoryDb()
  // Model serializable transactions; this does not prove the cloud provider's isolation.
  const transaction = db.transaction.bind(db)
  let tail = Promise.resolve()
  db.transaction = callback => {
    const result = tail.then(() => transaction(callback))
    tail = result.catch(() => {})
    return result
  }
  let clock = 1000
  const service = uid => roomModule.createRoomService({ db, uid, now: () => clock, random: () => 0.5 })
  return { db, service, tick: value => { clock = value } }
}
async function lobby() {
  const ctx = setup()
  const room = await ctx.service('a').createRoom({ baseScore: 6 })
  for (const uid of ids.slice(1)) await ctx.service(uid).joinRoom({ roomCode: room.code })
  return { ...ctx, code: room.code }
}
async function started() {
  const ctx = await lobby()
  for (const uid of ids) await ctx.service(uid).setReady({ roomCode: ctx.code, ready: true })
  let view = await ctx.service('a').startRoom({ roomCode: ctx.code })
  for (const uid of ids) {
    const own = await ctx.service(uid).snapshot({ roomCode: ctx.code })
    const hand = own.players.find(player => player.uid === uid).hand
    const suit = ['w', 't', 's'].find(value => hand.filter(tile => tile.endsWith(value)).length >= 3)
    view = await ctx.service(uid).submit({ roomCode: ctx.code, expectedVersion: view.version,
      actionId: `exchange-${uid}`, action: { type: 'exchange3', tiles: hand.filter(tile => tile.endsWith(suit)).slice(0, 3) } })
  }
  view = await ctx.service('a').snapshot({ roomCode: ctx.code })
  return { ...ctx, view }
}
async function chooseSuits(ctx) {
  let view = ctx.view
  for (const uid of ids) view = await ctx.service(uid).submit({ roomCode: ctx.code,
    actionId: `suit-${uid}`, expectedVersion: view.version, action: { type: 'select_suit', suit: 's' } })
  return view
}
function privateSafe(view, uid) {
  expect(view).not.toHaveProperty('wall')
  expect(view).not.toHaveProperty('state')
  expect(view).not.toHaveProperty('pending')
  for (const player of view.players) {
    if (player.uid === uid) expect(player.hand).toBeInstanceOf(Array)
    else expect(player).not.toHaveProperty('hand')
  }
  for (const event of view.events) {
    expect(Object.keys(event).every(key => ['sequence', 'type', 'actorUid', 'at', 'tile'].includes(key))).toBe(true)
    if (event.type === 'draw') expect(event).not.toHaveProperty('tile')
  }
}

describe('secure online room service', () => {
  it('redacts stored legacy concealed kong events and melds in reconnect snapshots', async () => {
    const ctx = await started()
    const room = (await ctx.db.find('mahjong_rooms'))[0]
    room.state.players[0].melds = [{ type: 'concealed_kong', tiles: ['5t','5t','5t','5t'] }]
    room.state.events = [{ sequence: 1, type: 'kong', actorUid: 'a', at: 1000, tile: '5t', scoreEvent: { type: 'kong', kind: 'concealed' } }]
    room.state.lastEventSequence = 1
    await ctx.db.update('mahjong_rooms', room._id, { state: room.state })
    const view = await ctx.service('b').snapshot({ roomCode: ctx.code })
    expect(view.events[0]).not.toHaveProperty('tile')
    expect(view.players[0].melds[0].tiles).toEqual([null,null,null,null])
    expect((await ctx.service('a').snapshot({ roomCode: ctx.code })).players[0].melds[0].tiles).toEqual(['5t','5t','5t','5t'])
  })
  it('returns server time for lobby and active countdown synchronization', async () => {
    const ctx = await lobby()
    ctx.tick(2345)
    expect(await ctx.service('a').snapshot({ roomCode: ctx.code })).toMatchObject({ serverNow: 2345, status: 'lobby' })
    const active = await started()
    active.tick(3456)
    expect(await active.service('b').snapshot({ roomCode: active.code })).toMatchObject({ serverNow: 3456, status: 'playing' })
  })
  it('polls unchanged rooms without writes and refreshes the caller display name', async () => {
    const ctx = await lobby()
    const transaction = ctx.db.transaction.bind(ctx.db)
    let writes = 0
    ctx.db.transaction = callback => { writes++; return transaction(callback) }
    await ctx.service('a').snapshot({ roomCode: ctx.code })
    expect(writes).toBe(0)
    const renamed = roomModule.createRoomService({ db: ctx.db, uid: 'a', nickname: '熊猫', now: () => 1000 })
    expect((await renamed.snapshot({ roomCode: ctx.code })).seats[0].nickname).toBe('熊猫')
    expect(writes).toBe(1)
    await renamed.snapshot({ roomCode: ctx.code })
    expect(writes).toBe(1)
  })
  it('shares uploaded avatars in lobby and match snapshots and refreshes a changed avatar', async () => {
    const ctx = setup()
    const avatar = (uid, url) => roomModule.createRoomService({ db: ctx.db, uid, avatarUrl: url, now: () => 1000 })
    const host = avatar('a', 'cloud://avatars/a.jpg')
    const created = await host.createRoom({ baseScore: 6 })
    const input = { roomCode: created.code }
    await avatar('b', 'cloud://avatars/b.jpg').joinRoom(input)
    expect((await host.snapshot(input)).seats.map(seat => seat.avatarUrl || '')).toEqual([
      'cloud://avatars/a.jpg', 'cloud://avatars/b.jpg',
    ])
    await host.addBot(input)
    await host.addBot(input)
    await host.setReady({ ...input, ready: true })
    await avatar('b', 'cloud://avatars/b.jpg').setReady({ ...input, ready: true })
    const match = await host.startRoom(input)
    expect(match.players[1].avatarUrl).toBe('cloud://avatars/b.jpg')
    await avatar('b', 'cloud://avatars/new.jpg').snapshot(input)
    const refreshed = await host.snapshot(input)
    expect(refreshed.seats[1].avatarUrl).toBe('cloud://avatars/new.jpg')
    expect(refreshed.players[1].avatarUrl).toBe('cloud://avatars/new.jpg')
  })
  it('does not rewrite the event stream for a readiness change', async () => {
    const ctx = await lobby()
    ctx.db.failNext('mahjong_room_events')
    const view = await ctx.service('a').setReady({ roomCode: ctx.code, ready: true })
    expect(view.seats[0].ready).toBe(true)
  })
  it('removes an abandoned lobby and its linked records after five minutes', async () => {
    const ctx = await lobby()
    const cleanup = () => roomModule.cleanupExpiredRooms({ db: ctx.db, now: () => current })
    let current = 1000 + 4 * 60000
    expect(await cleanup()).toEqual({ removed: 0 })
    current = 1000 + 5 * 60000
    expect(await cleanup()).toEqual({ removed: 1 })
    expect(await ctx.db.find('mahjong_rooms')).toHaveLength(0)
    expect(await ctx.db.find('mahjong_room_members')).toHaveLength(0)
    expect(await ctx.db.find('mahjong_room_events')).toHaveLength(0)
  })
  it('keeps a room alive while a player continues to poll', async () => {
    const ctx = await lobby()
    ctx.tick(1000 + 4 * 60000)
    await ctx.service('a').snapshot({ roomCode: ctx.code })
    expect(await roomModule.cleanupExpiredRooms({ db: ctx.db, now: () => 1000 + 5 * 60000 })).toEqual({ removed: 0 })
    expect(await ctx.db.find('mahjong_rooms')).toHaveLength(1)
  })
  it('gives a legacy room one grace period before cleanup', async () => {
    const db = createMemoryDb()
    await db.insert('mahjong_rooms', { _id: 'ABCD2345', seats: [{ uid: 'a' }], state: null })
    expect(await roomModule.cleanupExpiredRooms({ db, now: () => 1000 })).toEqual({ removed: 0 })
    expect(await roomModule.cleanupExpiredRooms({ db, now: () => 1000 + 5 * 60000 })).toEqual({ removed: 1 })
  })
  it('creates unpredictable codes, four seats, reconnect membership, and rejects a fifth seat', async () => {
    const { db, service, code } = await lobby()
    expect(code).toMatch(/^[A-Z2-9]{8}$/)
    const view = await service('b').joinRoom({ roomCode: code })
    expect(view.seats.map(seat => seat.uid)).toEqual(ids)
    expect(await db.find('mahjong_room_members')).toHaveLength(4)
    await expect(service('e').joinRoom({ roomCode: code })).rejects.toMatchObject({ code: 'ROOM_FULL' })
    const second = await service('a').createRoom({ baseScore: 6 })
    expect(second.code).not.toBe(code)
  })
  it('lets only the host add bots and lets a real player replace one before start', async () => {
    const ctx = setup()
    const created = await ctx.service('a').createRoom({ baseScore: 6 })
    const input = { roomCode: created.code }
    await expect(ctx.service('b').addBot(input)).rejects.toMatchObject({ code: 'NOT_IN_ROOM' })
    for (let index = 0; index < 3; index++) await ctx.service('a').addBot(input)
    const filled = await ctx.service('a').snapshot(input)
    expect(filled.seats.filter(seat => seat.isBot)).toHaveLength(3)
    expect(filled.seats.slice(1).every(seat => seat.ready)).toBe(true)
    const replaced = await ctx.service('b').joinRoom(input)
    expect(replaced.seats).toHaveLength(4)
    expect(replaced.seats[1]).toMatchObject({ uid: 'b', ready: false })
    expect(replaced.seats.filter(seat => seat.isBot)).toHaveLength(2)
    await ctx.service('a').removeBot({ ...input, botUid: replaced.seats[2].uid })
    expect((await ctx.service('a').snapshot(input)).seats).toHaveLength(3)
  })
  it('plays bot decisions on the server after two seconds without a bot token', async () => {
    const ctx = setup()
    const created = await ctx.service('a').createRoom({ baseScore: 6 })
    const input = { roomCode: created.code }
    for (let index = 0; index < 3; index++) await ctx.service('a').addBot(input)
    await ctx.service('a').setReady({ ...input, ready: true })
    let view = await ctx.service('a').startRoom(input)
    expect(view.seats.filter(seat => seat.isBot)).toHaveLength(3)
    ctx.tick(2999)
    expect((await ctx.service('a').snapshot(input)).exchangeProgress).toBe(0)
    for (const at of [3000, 5000, 7000]) {
      ctx.tick(at)
      view = await ctx.service('a').snapshot(input)
    }
    expect(view.exchangeProgress).toBe(3)
    const hostHand = view.players.find(player => player.uid === 'a').hand
    const suit = ['w', 't', 's'].find(value => hostHand.filter(tile => tile.endsWith(value)).length >= 3)
    view = await ctx.service('a').submit({ ...input, actionId: 'host-exchange', expectedVersion: view.version,
      action: { type: 'exchange3', tiles: hostHand.filter(tile => tile.endsWith(suit)).slice(0, 3) } })
    for (const at of [9000, 11000, 13000]) {
      ctx.tick(at)
      view = await ctx.service('a').snapshot(input)
    }
    // Opponents' missing suits stay hidden until everyone finishes select_suit.
    expect(view.players.slice(1).every(player => player.missingSuitSelected && player.missingSuit === null)).toBe(true)
    view = await ctx.service('a').submit({ ...input, actionId: 'host-suit', expectedVersion: view.version,
      action: { type: 'select_suit', suit: 's' } })
    expect(view.players.every(player => ['w', 't', 's'].includes(player.missingSuit))).toBe(true)
    const sequence = view.lastEventSequence
    ctx.tick(15000)
    view = await ctx.service('a').snapshot(input)
    expect(view.lastEventSequence).toBeGreaterThan(sequence)
    expect(view.events.some(event => event.actorUid?.includes(':bot:'))).toBe(true)
  })
  it('requires four ready members and the host before start', async () => {
    const { service, code } = await lobby()
    await expect(service('b').startRoom({ roomCode: code })).rejects.toMatchObject({ code: 'HOST_REQUIRED' })
    await expect(service('a').startRoom({ roomCode: code })).rejects.toMatchObject({ code: 'ROOM_NOT_READY' })
    await expect(service('a').setReady({ roomCode: code, ready: 'true' })).rejects.toMatchObject({ code: 'INVALID_READY' })
    for (const uid of ids) await service(uid).setReady({ roomCode: code, ready: true })
    expect(await service('a').startRoom({ roomCode: code })).toMatchObject({ status: 'playing', phase: 'exchange3' })
    await expect(service('a').startRoom({ roomCode: code })).rejects.toMatchObject({ code: 'ROOM_ALREADY_STARTED' })
  })
  it('rejects nonmembers, malformed codes, missing identity and invalid scores', async () => {
    const { db, service, code } = await lobby()
    expect(() => roomModule.createRoomService({ db })).toThrow()
    await expect(service('outsider').snapshot({ roomCode: code })).rejects.toMatchObject({ code: 'NOT_IN_ROOM' })
    await expect(service('a').snapshot({ roomCode: '../bad' })).rejects.toMatchObject({ code: 'INVALID_ROOM_CODE' })
    await expect(service('a').createRoom({ baseScore: -1 })).rejects.toMatchObject({ code: 'INVALID_BASE_SCORE' })
    await expect(service('a').snapshot({ roomCode: code, sinceSequence: -1 })).rejects.toMatchObject({ code: 'INVALID_SEQUENCE' })
  })
  it('exposes only each caller hand in every active response', async () => {
    const ctx = await started()
    privateSafe(ctx.view, 'a')
    for (const uid of ids) {
      privateSafe(await ctx.service(uid).snapshot({ roomCode: ctx.code }), uid)
      privateSafe(await ctx.service(uid).joinRoom({ roomCode: ctx.code }), uid)
    }
    const view = await ctx.service('b').submit({ roomCode: ctx.code, expectedVersion: ctx.view.version,
      actionId: 'suit-b', action: { type: 'select_suit', suit: 'w' } })
    privateSafe(view, 'b')
  })
  it('rejects seat spoofing, stale versions, and duplicate action IDs', async () => {
    const ctx = await started()
    await expect(ctx.service('b').submit({ roomCode: ctx.code, expectedVersion: ctx.view.version,
      actionId: 'spoof', action: { type: 'select_suit', suit: 'w', uid: 'a' } }))
      .rejects.toMatchObject({ code: 'INVALID_ACTION' })
    const input = { roomCode: ctx.code, expectedVersion: ctx.view.version, actionId: 'once', action: { type: 'select_suit', suit: 's' } }
    const view = await ctx.service('a').submit(input)
    await expect(ctx.service('a').submit({ ...input, expectedVersion: view.version })).rejects.toMatchObject({ code: 'DUPLICATE_ACTION' })
    await expect(ctx.service('b').submit({ ...input, actionId: 'new' })).rejects.toMatchObject({ code: 'VERSION_CONFLICT' })
    await expect(ctx.service('b').submit({ ...input, expectedVersion: view.version, actionId: '' })).rejects.toMatchObject({ code: 'INVALID_ACTION_ID' })
  })
  it('persists deadline progress even when a late submit is rejected', async () => {
    const ctx = await started()
    const before = await chooseSuits(ctx)
    ctx.tick(before.deadlineAt)
    await expect(ctx.service('a').submit({ roomCode: ctx.code, expectedVersion: before.version,
      actionId: 'late', action: { type: 'pass' } })).rejects.toMatchObject({ code: 'VERSION_CONFLICT' })
    const after = await ctx.service('b').snapshot({ roomCode: ctx.code, sinceSequence: before.lastEventSequence })
    expect(after.version).toBeGreaterThan(before.version)
    expect(after.events.length).toBeGreaterThan(0)
    expect(after.events.every(event => event.sequence > before.lastEventSequence)).toBe(true)
    privateSafe(after, 'b')
  })
  it('never serializes closed wall or private scoring payloads into public event documents', async () => {
    const ctx = await started()
    await chooseSuits(ctx)
    ctx.tick(10_000_000)
    const view = await ctx.service('b').snapshot({ roomCode: ctx.code })
    expect(view.phase).toBe('finished')
    privateSafe(view, 'b')
    const streams = await ctx.db.find('mahjong_room_events')
    expect(streams).toHaveLength(1)
    expect(streams[0].events).toEqual(view.events)
    expect(JSON.stringify(streams)).not.toMatch(/scoreEvent|"hand"|"wall"|"settlement"/)
  })
  it('rolls back room, membership and public stream if a storage write fails', async () => {
    const ctx = setup()
    ctx.db.failNext('mahjong_room_members')
    await expect(ctx.service('a').createRoom({ baseScore: 6 })).rejects.toThrow()
    expect(await ctx.db.find('mahjong_rooms')).toHaveLength(0)
    const active = await started()
    active.db.failNext('mahjong_room_events')
    await expect(active.service('a').submit({ roomCode: active.code, expectedVersion: active.view.version,
      actionId: 'failed', action: { type: 'select_suit', suit: 's' } })).rejects.toThrow()
    const unchanged = await active.service('a').snapshot({ roomCode: active.code })
    expect(unchanged.version).toBe(active.view.version)
    expect(unchanged.players[0].missingSuit).toBeNull()
  })
  it('serializes competing joins and competing versioned actions', async () => {
    const ctx = setup()
    const room = await ctx.service('a').createRoom({ baseScore: 6 })
    const joins = await Promise.allSettled(['b','c','d','e'].map(uid => ctx.service(uid).joinRoom({ roomCode: room.code })))
    expect(joins.filter(result => result.status === 'fulfilled')).toHaveLength(3)
    const active = await started()
    const actions = await Promise.allSettled(['a','b'].map(uid => active.service(uid).submit({ roomCode: active.code,
      expectedVersion: active.view.version, actionId: uid, action: { type: 'select_suit', suit: 's' } })))
    expect(actions.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(actions.find(result => result.status === 'rejected').reason.code).toBe('VERSION_CONFLICT')
  })
  it('persists per-UID create, failed join and failed submit limits across factory instances', async () => {
    const ctx = setup()
    for (let i = 0; i < 5; i++) await ctx.service('a').createRoom({ baseScore: 6 })
    await expect(ctx.service('a').createRoom({ baseScore: 6 })).rejects.toMatchObject({ code: 'RATE_LIMITED' })
    for (let i = 0; i < 20; i++) await ctx.service('b').joinRoom({ roomCode: 'AAAAAAAA' }).catch(() => {})
    await expect(ctx.service('b').joinRoom({ roomCode: 'AAAAAAAA' })).rejects.toMatchObject({ code: 'RATE_LIMITED' })
    for (let i = 0; i < 120; i++) await ctx.service('c').submit({ roomCode: 'AAAAAAAA' }).catch(() => {})
    await expect(ctx.service('c').submit({ roomCode: 'AAAAAAAA' })).rejects.toMatchObject({ code: 'RATE_LIMITED' })
    ctx.tick(61000)
    await expect(ctx.service('a').createRoom({ baseScore: 6 })).resolves.toHaveProperty('code')
  })
  it('archives finished rooms into historical games and stats and supports leaveRoom and rematch', async () => {
    const ctx = await started()
    await chooseSuits(ctx)
    ctx.tick(10_000_000)
    const finished = await ctx.service('a').snapshot({ roomCode: ctx.code })
    expect(finished.phase).toBe('finished')
    const games = await ctx.db.find('mahjong_games')
    const stats = await ctx.db.find('mahjong_player_stats')
    expect(games).toHaveLength(4)
    expect(stats).toHaveLength(4)
    expect(games.every(game => game.status === 'finished')).toBe(true)
    // Repeated polls do not duplicate archived history.
    await ctx.service('b').snapshot({ roomCode: ctx.code })
    expect(await ctx.db.find('mahjong_games')).toHaveLength(4)

    await expect(ctx.service('b').rematch({ roomCode: ctx.code })).rejects.toMatchObject({ code: 'HOST_REQUIRED' })
    const reset = await ctx.service('a').rematch({ roomCode: ctx.code })
    expect(reset.status).toBe('lobby')
    expect(reset.seats.every(seat => seat.ready === false)).toBe(true)

    const left = await ctx.service('a').leaveRoom({ roomCode: ctx.code })
    expect(left).toMatchObject({ left: true, closed: false })
    const afterLeave = await ctx.service('b').snapshot({ roomCode: ctx.code })
    expect(afterLeave.hostUid).toBe('b')
    expect(afterLeave.seats).toHaveLength(3)
  })

  it('lets only the host pause, resume, and end an active match with public events', async () => {
    const ctx = setup()
    const created = await ctx.service('a').createRoom({ baseScore: 6 })
    const input = { roomCode: created.code }
    await ctx.service('b').joinRoom(input)
    await ctx.service('a').addBot(input)
    await ctx.service('a').addBot(input)
    await ctx.service('a').setReady({ ...input, ready: true })
    await ctx.service('b').setReady({ ...input, ready: true })
    await ctx.service('a').startRoom(input)

    await expect(ctx.service('b').pauseMatch(input)).rejects.toMatchObject({ code: 'HOST_REQUIRED' })
    await expect(ctx.service('b').endMatch(input)).rejects.toMatchObject({ code: 'HOST_REQUIRED' })

    ctx.tick(2000)
    const paused = await ctx.service('a').pauseMatch(input)
    expect(paused.paused).toBe(true)
    expect(paused.events.at(-1)).toMatchObject({ type: 'match_paused', actorUid: 'a' })

    // Neither bots nor timeouts nor human submits advance while paused.
    ctx.tick(120000)
    const stillPaused = await ctx.service('b').snapshot(input)
    expect(stillPaused.version).toBe(paused.version)
    expect(stillPaused.paused).toBe(true)
    await expect(ctx.service('b').submit({ ...input, actionId: 'blocked', expectedVersion: stillPaused.version,
      action: { type: 'exchange3', tiles: ['1w', '2w', '3w'] } })).rejects.toMatchObject({ code: 'ROOM_PAUSED' })

    await expect(ctx.service('b').resumeMatch(input)).rejects.toMatchObject({ code: 'HOST_REQUIRED' })
    const resumed = await ctx.service('a').resumeMatch(input)
    expect(resumed.paused).toBe(false)
    expect(resumed.events.at(-1)).toMatchObject({ type: 'match_resumed', actorUid: 'a' })

    // Bots resume acting after BOT_DELAY_MS.
    ctx.tick(122000)
    const progressed = await ctx.service('a').snapshot(input)
    expect(progressed.version).toBeGreaterThan(resumed.version)

    const ended = await ctx.service('a').endMatch(input)
    expect(ended.status).toBe('finished')
    expect(ended.phase).toBe('finished')
    expect(ended.endedReason).toBe('host_ended')
    expect(ended.events.at(-1)).toMatchObject({ type: 'match_ended', actorUid: 'a' })
    expect(await ctx.db.find('mahjong_games')).toHaveLength(2)
    expect(await ctx.db.find('mahjong_player_stats')).toHaveLength(2)
  })

  it('completes bot exchange3 immediately after the human submits even when a bot timer is already due', async () => {
    const ctx = setup()
    const created = await ctx.service('a').createRoom({ baseScore: 6 })
    const input = { roomCode: created.code }
    for (let index = 0; index < 3; index++) await ctx.service('a').addBot(input)
    await ctx.service('a').setReady({ ...input, ready: true })
    const startedView = await ctx.service('a').startRoom(input)
    const beforeHand = startedView.players.find(player => player.uid === 'a').hand
    const suit = ['w', 't', 's'].find(value => beforeHand.filter(tile => tile.endsWith(value)).length >= 3)
    const outgoing = beforeHand.filter(tile => tile.endsWith(suit)).slice(0, 3)

    // Advance past botDueAt (3000) without polling first; human submit must not hit a self-inflicted VERSION_CONFLICT.
    ctx.tick(3500)
    const swapped = await ctx.service('a').submit({
      ...input,
      actionId: 'human-exchange-after-bot-due',
      expectedVersion: startedView.version,
      action: { type: 'exchange3', tiles: outgoing },
    })
    expect(swapped.phase).toBe('select_suit')
    expect(swapped.exchangeReceivedTiles).toHaveLength(3)
    expect(swapped.players.find(player => player.uid === 'a').hand).toHaveLength(beforeHand.length)
    expect(swapped.events.some(event => event.type === 'exchange_complete')).toBe(true)
    privateSafe(swapped, 'a')
  })

  it('denies all direct client access to authoritative, public, membership and throttle collections', () => {
    for (const name of ['mahjong_rooms','mahjong_room_events','mahjong_room_members','mahjong_room_limits']) {
      const schema = JSON.parse(readFileSync(new URL(`../../uniCloud-alipay/database/${name}.schema.json`, import.meta.url)))
      expect(schema.permission).toEqual({ read: false, create: false, update: false, delete: false })
    }
  })
})

describe('room identity gate', () => {
  it('rejects missing, expired, revoked and disabled identities before accepting caller UID', async () => {
    expect(roomModule.createRoomService).toBeTypeOf('function')
    const { authorize } = require('../../uniCloud-alipay/cloudfunctions/mahjong-room/auth.js')
    const db = createMemoryDb()
    await db.insert('uni-id-users', { _id: 'real', status: 0 })
    const context = { uid: 'spoof', getUniIdToken: () => 'signed', getClientInfo: () => ({}) }
    const checkToken = async () => ({ uid: 'real' })
    expect(await authorize(context, { db, checkToken })).toEqual({ uid: 'real', nickname: '' })
    await expect(authorize({ ...context, getUniIdToken: () => '' }, { db, checkToken })).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(authorize(context, { db, checkToken: async () => ({ errCode: 'uni-id-token-expired' }) }))
      .rejects.toMatchObject({ errCode: 'uni-id-token-expired' })
    await db.insert('mahjong_invites', { _id: 'real', enabled: false })
    await expect(authorize(context, { db, checkToken })).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await db.update('mahjong_invites', 'real', { enabled: true })
    await db.update('uni-id-users', 'real', { status: 1 })
    await expect(authorize(context, { db, checkToken })).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })
})

describe('uniCloud room persistence adapter', () => {
  it('replaces a null round state as one object when the match starts', async () => {
    expect(roomModule.createUniCloudDb).toBeTypeOf('function')
    const updates = []
    const previous = globalThis.uniCloud
    globalThis.uniCloud = { database: () => ({
      command: { set: value => ({ replace: value }) },
      collection: () => ({ doc: () => ({ update: async value => updates.push(value) }) })
    }) }
    try {
      const db = roomModule.createUniCloudDb()
      await db.update('mahjong_rooms', 'ROOM1234', {
        state: { baseScore: 6, phase: 'exchange3' }, lastActiveAt: 1000
      })
      expect(updates).toEqual([{ state: { replace: { baseScore: 6, phase: 'exchange3' } }, lastActiveAt: 1000 }])
    } finally {
      if (previous === undefined) delete globalThis.uniCloud
      else globalThis.uniCloud = previous
    }
  })
})
