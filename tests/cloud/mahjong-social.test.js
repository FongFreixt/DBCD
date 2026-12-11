import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { createMemoryDb } from '../helpers/memory-db.js'
import { makeFriendsApi, explainSocialError } from '../../src/features/social/friends-api.js'

const require = createRequire(import.meta.url)
const roomModule = require('../../uniCloud-alipay/cloudfunctions/mahjong-room/index.obj.js')

function setup() {
  const db = createMemoryDb()
  let clock = 10_000
  const roomService = (uid, extra = {}) => roomModule.createRoomService({
    db, uid, now: () => clock, random: () => 0.5, ...extra,
  })
  const friendService = (uid, extra = {}) => roomModule.createFriendService({
    db, uid, now: () => clock, ...extra,
  })
  return { db, roomService, friendService, tick: value => { clock = value } }
}

async function seedUsers(db) {
  await db.insert('uni-id-users', {
    _id: 'u1', username: 'alice', nickname: '山城阿离', status: 0,
    password: 'hashed-secret-value', avatar_file: { url: 'cloud://avatars/u1.jpg' },
  })
  await db.insert('uni-id-users', {
    _id: 'u2', username: 'bob', nickname: '火锅老王', status: 0,
    password: 'hashed-secret-value-2', avatar_file: { url: 'cloud://avatars/u2.jpg' },
  })
  await db.insert('uni-id-users', {
    _id: 'u3', username: 'charlie', nickname: '竹林小陈', status: 0,
    password: 'hashed-secret-value-3',
  })
}

describe('in-match chat service', () => {
  it('broadcasts sanitized room_chat without bumping game version or causing version conflicts', async () => {
    const ctx = setup()
    await seedUsers(ctx.db)
    const created = await ctx.roomService('u1', { nickname: '山城阿离' }).createRoom({ baseScore: 6 })
    const input = { roomCode: created.code }
    await ctx.roomService('u2', { nickname: '火锅老王' }).joinRoom(input)
    await ctx.roomService('u1').addBot(input)
    await ctx.roomService('u1').addBot(input)
    await ctx.roomService('u1').setReady({ ...input, ready: true })
    await ctx.roomService('u2').setReady({ ...input, ready: true })
    const started = await ctx.roomService('u1', { nickname: '山城阿离' }).startRoom(input)
    const versionBefore = started.version

    await expect(ctx.roomService('u1').sendChat({ ...input, text: '   ' })).rejects.toMatchObject({ code: 'INVALID_CHAT_TEXT' })
    await expect(ctx.roomService('u3').sendChat({ ...input, text: '偷听' })).rejects.toMatchObject({ code: 'NOT_IN_ROOM' })

    const chatted = await ctx.roomService('u1', { nickname: '山城阿离' }).sendChat({
      ...input,
      text: '  快点出牌嘛\n等得花儿都谢了  ',
      sinceSequence: started.lastEventSequence,
    })
    expect(chatted.version).toBe(versionBefore)
    expect(chatted.events).toHaveLength(1)
    expect(chatted.events[0]).toMatchObject({
      type: 'room_chat',
      actorUid: 'u1',
      actorSeat: 0,
      nickname: '山城阿离',
      text: '快点出牌嘛 等得花儿都谢了',
    })

    // Peer polling with sinceSequence receives the chat event immediately.
    const peerView = await ctx.roomService('u2').snapshot({ ...input, sinceSequence: started.lastEventSequence })
    expect(peerView.events.some(event => event.type === 'room_chat' && event.text === '快点出牌嘛 等得花儿都谢了')).toBe(true)
    expect(peerView.players[2].isBot).toBe(true)
    expect(peerView.players[0].isBot).toBe(false)

    // Submitting a gameplay action with versionBefore still succeeds (no VERSION_CONFLICT).
    const u1Hand = started.players[0].hand
    const suit = ['w', 't', 's'].find(value => u1Hand.filter(tile => tile.endsWith(value)).length >= 3)
    const afterPlay = await ctx.roomService('u1').submit({
      ...input,
      actionId: 'exchange-after-chat',
      expectedVersion: versionBefore,
      action: { type: 'exchange3', tiles: u1Hand.filter(tile => tile.endsWith(suit)).slice(0, 3) },
    })
    expect(afterPlay.version).toBe(versionBefore + 1)
  })
})

describe('friends, friend historical stats, and room invites', () => {
  it('manages friend requests, mutual auto-accept, and enforces friendship for historical stats', async () => {
    const ctx = setup()
    await seedUsers(ctx.db)

    await expect(ctx.friendService('u1').sendFriendRequest({ targetUsername: 'alice' })).rejects.toMatchObject({ code: 'CANNOT_ADD_SELF' })
    await expect(ctx.friendService('u1').sendFriendRequest({ targetUsername: 'ghost' })).rejects.toMatchObject({ code: 'USER_NOT_FOUND' })
    await expect(ctx.friendService('u1').getFriendStats({ targetUid: 'u2' })).rejects.toMatchObject({ code: 'FRIENDSHIP_REQUIRED' })

    // u1 sends request by username; u2 sees incoming without private fields.
    const sent = await ctx.friendService('u1').sendFriendRequest({ targetUsername: 'bob' })
    expect(sent.status).toBe('pending')
    const u2List = await ctx.friendService('u2').listFriends()
    expect(u2List.incoming).toHaveLength(1)
    expect(u2List.incoming[0]).toMatchObject({ uid: 'u1', username: 'alice', nickname: '山城阿离' })
    expect(u2List.incoming[0]).not.toHaveProperty('password')

    // u2 accepts the request.
    const accepted = await ctx.friendService('u2').respondFriendRequest({ requesterUid: 'u1', accept: true })
    expect(accepted.status).toBe('accepted')

    // Finish a real match so u2 has archived stats & match history.
    const created = await ctx.roomService('u1', { nickname: '山城阿离' }).createRoom({ baseScore: 6 })
    const input = { roomCode: created.code }
    await ctx.roomService('u2', { nickname: '火锅老王' }).joinRoom(input)
    await ctx.roomService('u1').addBot(input)
    await ctx.roomService('u1').addBot(input)
    await ctx.roomService('u1').setReady({ ...input, ready: true })
    await ctx.roomService('u2').setReady({ ...input, ready: true })
    await ctx.roomService('u1').startRoom(input)
    await ctx.roomService('u1').endMatch(input)

    // Accepted friend u1 can read u2's historical stats and recent games.
    const stats = await ctx.friendService('u1').getFriendStats({ targetUid: 'u2' })
    expect(stats.profile).toMatchObject({ uid: 'u2', username: 'bob', nickname: '火锅老王' })
    expect(stats.profile).not.toHaveProperty('password')
    expect(stats.summary.rounds).toBe(1)
    expect(stats.recentGames).toHaveLength(1)
    expect(stats.recentGames[0].players).toHaveLength(4)
    expect(stats.trend).toHaveLength(1)

    // Stranger u3 still cannot read u2's stats.
    await expect(ctx.friendService('u3').getFriendStats({ targetUid: 'u2' })).rejects.toMatchObject({ code: 'FRIENDSHIP_REQUIRED' })

    // Mutual friend request auto-accepts immediately.
    await ctx.friendService('u3').sendFriendRequest({ targetUid: 'u1' })
    const auto = await ctx.friendService('u1').sendFriendRequest({ targetUid: 'u3' })
    expect(auto).toMatchObject({ status: 'accepted', autoAccepted: true })

    // Removing friend immediately revokes stats access.
    await ctx.friendService('u1').removeFriend({ targetUid: 'u2' })
    await expect(ctx.friendService('u1').getFriendStats({ targetUid: 'u2' })).rejects.toMatchObject({ code: 'FRIENDSHIP_REQUIRED' })
  })

  it('invites an accepted friend during an active match and lets them seamlessly take over a bot seat', async () => {
    const ctx = setup()
    await seedUsers(ctx.db)
    await ctx.friendService('u1').sendFriendRequest({ targetUid: 'u2' })
    await ctx.friendService('u2').respondFriendRequest({ requesterUid: 'u1', accept: true })

    // u1 starts a match with 3 bots.
    const created = await ctx.roomService('u1', { nickname: '山城阿离' }).createRoom({ baseScore: 6 })
    const input = { roomCode: created.code }
    for (let i = 0; i < 3; i++) await ctx.roomService('u1').addBot(input)
    await ctx.roomService('u1').setReady({ ...input, ready: true })
    await ctx.roomService('u1', { nickname: '山城阿离' }).startRoom(input)

    // Uninvited stranger u3 cannot hijack a bot seat mid-match.
    await expect(ctx.roomService('u3').joinRoom(input)).rejects.toMatchObject({ code: 'ROOM_ALREADY_STARTED' })
    // Cannot invite a non-friend.
    await expect(ctx.friendService('u1').inviteFriend({ roomCode: created.code, targetUid: 'u3' }))
      .rejects.toMatchObject({ code: 'FRIENDSHIP_REQUIRED' })

    // u1 invites friend u2 mid-match!
    const invited = await ctx.friendService('u1', { nickname: '山城阿离' }).inviteFriend({
      roomCode: created.code,
      targetUid: 'u2',
    })
    expect(invited).toMatchObject({ invited: true, roomCode: created.code, roomStatus: 'playing', canTakeoverBot: true })

    const inbox = await ctx.friendService('u2').listRoomInvites()
    expect(inbox.invites).toHaveLength(1)
    expect(inbox.invites[0]).toMatchObject({ roomCode: created.code, fromNickname: '山城阿离', hasBotSeat: true, canJoinNow: true })

    // u2 accepts by joining the room and seamlessly takes over seat 1 (formerly a bot)!
    const joined = await ctx.roomService('u2', { nickname: '火锅老王', avatarUrl: 'cloud://avatars/u2.jpg' }).joinRoom(input)
    expect(joined.status).toBe('playing')
    expect(joined.seats[1]).toMatchObject({ uid: 'u2', nickname: '火锅老王', avatarUrl: 'cloud://avatars/u2.jpg' })
    expect(joined.seats[1].isBot).toBeFalsy()
    expect(joined.players[1].hand).toBeInstanceOf(Array)
    expect(joined.players[1].hand.length).toBeGreaterThanOrEqual(13)
    expect(joined.events.some(event => event.type === 'room_chat' && event.actorUid === 'u2')).toBe(true)

    // Invite is now marked accepted and no longer appears as pending.
    expect((await ctx.friendService('u2').listRoomInvites()).invites).toHaveLength(0)
  })

  it('wraps cloud social methods and maps error codes to plain Chinese', async () => {
    const api = makeFriendsApi({
      listFriends: async () => ({ ok: true, data: { friends: [], incoming: [], outgoing: [] } }),
      sendFriendRequest: async () => ({ errCode: 'USER_NOT_FOUND', errMsg: 'USER_NOT_FOUND' }),
      respondFriendRequest: async () => ({ ok: true, data: {} }),
      removeFriend: async () => ({ ok: true, data: {} }),
      getFriendStats: async () => ({ ok: true, data: {} }),
      inviteFriend: async () => ({ ok: true, data: {} }),
      listRoomInvites: async () => ({ ok: true, data: { invites: [] } }),
      declineRoomInvite: async () => ({ ok: true, data: {} }),
    })
    expect(await api.listFriends()).toEqual({ friends: [], incoming: [], outgoing: [] })
    await expect(api.sendFriendRequest({ targetUsername: 'x' })).rejects.toMatchObject({ code: 'USER_NOT_FOUND' })
    expect(explainSocialError({ code: 'FRIENDSHIP_REQUIRED' })).toContain('仅好友')
    expect(explainSocialError({ code: 'ROOM_FULL_PLAYING' })).toContain('4 位真人')
  })
})
