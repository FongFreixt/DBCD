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
  const view = await ctx.service('a').startRoom({ roomCode: ctx.code })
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
  it('requires four ready members and the host before start', async () => {
    const { service, code } = await lobby()
    await expect(service('b').startRoom({ roomCode: code })).rejects.toMatchObject({ code: 'HOST_REQUIRED' })
    await expect(service('a').startRoom({ roomCode: code })).rejects.toMatchObject({ code: 'ROOM_NOT_READY' })
    await expect(service('a').setReady({ roomCode: code, ready: 'true' })).rejects.toMatchObject({ code: 'INVALID_READY' })
    for (const uid of ids) await service(uid).setReady({ roomCode: code, ready: true })
    expect(await service('a').startRoom({ roomCode: code })).toMatchObject({ status: 'playing', phase: 'select_suit' })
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
    expect(await authorize(context, { db, checkToken })).toEqual({ uid: 'real' })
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
