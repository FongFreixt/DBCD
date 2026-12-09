import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createMemoryDb } from '../helpers/memory-db.js'

const require = createRequire(import.meta.url)
const room = require('../../uniCloud-alipay/cloudfunctions/mahjong-room/index.obj.js')
const { createRound, viewFor, publicEvents } = require('../../uniCloud-alipay/cloudfunctions/mahjong-room/engine.js')
const { authorize } = require('../../uniCloud-alipay/cloudfunctions/mahjong-room/auth.js')
const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

describe('online room release privacy contract (local only)', () => {
  it.each(['mahjong_rooms', 'mahjong_room_members', 'mahjong_room_events', 'mahjong_room_limits'])('%s denies every direct client operation', name => {
    expect(JSON.parse(read(`uniCloud-alipay/database/${name}.schema.json`)).permission)
      .toEqual({ read: false, create: false, update: false, delete: false })
  })

  it('runs Uni-ID authorization in _before and rejects missing or expired tokens', async () => {
    expect(room._before.toString()).toMatch(/uni-id-common/)
    expect(room._before.toString()).toMatch(/await authorize/)
    expect(room._before.toString()).toMatch(/checkToken/)
    const db = createMemoryDb()
    const context = { uid: 'forged', getUniIdToken: () => '' }
    await expect(authorize(context, { db, checkToken: async () => ({ uid: 'real' }) }))
      .rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    context.getUniIdToken = () => 'expired'
    await expect(authorize(context, { db, checkToken: async () => ({ errCode: 'uni-id-token-expired' }) }))
      .rejects.toMatchObject({ code: 'uni-id-token-expired' })
    await db.insert('uni-id-users', { _id: 'real', status: 0 })
    expect(await authorize(context, { db, checkToken: async () => ({ uid: 'real' }) })).toEqual({ uid: 'real', nickname: '' })
  })

  it('keeps wall, opponent hands and private event payloads out of every viewer projection', () => {
    const state = createRound({ seatUids: ['a', 'b', 'c', 'd'], baseScore: 6, random: () => 0.5 })
    state.events = [{ sequence: 1, type: 'draw', actorUid: 'a', at: 1000, tile: '1w',
      wall: state.wall, hand: state.players[0].hand, scoreEvent: { hand: ['1w'], wall: ['2w'] } }]
    for (const uid of ['a', 'b', 'c', 'd']) {
      const view = viewFor(state, uid)
      expect(view).not.toHaveProperty('wall')
      expect(view).not.toHaveProperty('state')
      for (const player of view.players) {
        if (player.uid === uid) expect(player.hand).toEqual(state.players.find(p => p.uid === uid).hand)
        else expect(player).not.toHaveProperty('hand')
      }
    }
    expect(publicEvents(state.events)).toEqual([{ sequence: 1, type: 'draw', actorUid: 'a', at: 1000 }])
  })

  it('keeps service responses and persisted event streams private through start, submit and reconnect', async () => {
    const db = createMemoryDb()
    const service = uid => room.createRoomService({ db, uid, now: () => 1000, random: () => 0.5 })
    const safe = (view, uid) => {
      expect(view).not.toHaveProperty('wall')
      expect(view).not.toHaveProperty('state')
      for (const player of view.players) if (player.uid !== uid) expect(player).not.toHaveProperty('hand')
      expect(JSON.stringify(view.events)).not.toMatch(/"wall"|"hand"|"scoreEvent"/)
    }
    const created = await service('a').createRoom({ baseScore: 6 })
    safe(created, 'a')
    const input = { roomCode: created.code }
    for (const uid of ['b', 'c', 'd']) safe(await service(uid).joinRoom(input), uid)
    for (const uid of ['a', 'b', 'c', 'd']) safe(await service(uid).setReady({ ...input, ready: true }), uid)
    let started = await service('a').startRoom(input)
    for (const uid of ['a', 'b', 'c', 'd']) {
      const own = await service(uid).snapshot(input)
      const hand = own.players.find(player => player.uid === uid).hand
      const suit = ['w', 't', 's'].find(value => hand.filter(tile => tile.endsWith(value)).length >= 3)
      started = await service(uid).submit({ ...input, actionId: `exchange-${uid}`, expectedVersion: started.version,
        action: { type: 'exchange3', tiles: hand.filter(tile => tile.endsWith(suit)).slice(0, 3) } })
    }
    started = await service('a').snapshot(input)
    safe(started, 'a')
    safe(await service('a').submit({ ...input, actionId: 'contract-suit', expectedVersion: started.version,
      action: { type: 'select_suit', suit: 'w' } }), 'a')
    for (const uid of ['a', 'b', 'c', 'd']) {
      safe(await service(uid).snapshot(input), uid)
      safe(await service(uid).joinRoom(input), uid)
    }
    expect(JSON.stringify(await db.find('mahjong_room_events'))).not.toMatch(/"wall"|"hand"|"scoreEvent"/)
  })
})
