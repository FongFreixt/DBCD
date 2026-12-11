const FRIENDS = 'mahjong_friends'
const ROOM_INVITES = 'mahjong_room_invites'
const ROOMS = 'mahjong_rooms'
const LIMITS = 'mahjong_room_limits'
const USERS = 'uni-id-users'
const PLAYERS = 'mahjong_players'
const GAMES = 'mahjong_games'
const GAME_PLAYERS = 'mahjong_game_players'
const SETTLEMENTS = 'mahjong_settlements'
const STATS = 'mahjong_player_stats'
const INVITE_TTL_MS = 10 * 60_000

function assert(ok, code) {
  if (!ok) throw Object.assign(new Error(code), { code })
}

const pairKey = (a, b) => [String(a), String(b)].sort().join(':')
const inviteIdOf = (roomCode, toUid) => `${roomCode}:${toUid}`
const safeIdPart = value => String(value || '').replace(/[^A-Za-z0-9_-]/g, '_')
const codeOf = input => {
  assert(typeof input?.roomCode === 'string' && /^[A-Z2-9]{8}$/.test(input.roomCode), 'INVALID_ROOM_CODE')
  return input.roomCode
}

function publicProfile(user, fallbackUid = '') {
  const uid = user?._id || fallbackUid
  const username = typeof user?.username === 'string' ? user.username : ''
  const rawNick = typeof user?.nickname === 'string' ? user.nickname.trim() : ''
  const nickname = rawNick || username || '牌友'
  const avatarUrl = typeof user?.avatar_file?.url === 'string' ? user.avatar_file.url : ''
  return { uid, username, nickname, avatarUrl }
}

const rate = (part, whole) => (whole ? Number(((part / whole) * 100).toFixed(1)) : 0)

function average(total, rounds) {
  if (!rounds) return 0
  const text = String(total ?? '0')
  const negative = text.startsWith('-')
  const magnitude = BigInt(text.replace(/^[+-]/, '') || '0')
  const divisor = BigInt(rounds)
  const cents = (magnitude * 100n + divisor / 2n) / divisor
  return `${negative && cents !== 0n ? '-' : ''}${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`
}

function mapStatSummary(doc = {}, fallbackPlayerId = '', nickname = '牌友') {
  const rounds = Number(doc.total_rounds || 0)
  const wins = Number(doc.wins || 0)
  const firstPlaces = Number(doc.first_places || 0)
  const selfDraws = Number(doc.self_draws || 0)
  const discards = Number(doc.discards || 0)
  const scoreTotal = String(doc.total_score ?? '0')
  return {
    playerId: doc.player_id || fallbackPlayerId,
    nickname,
    rounds,
    wins,
    firstPlaces,
    selfDraws,
    discards,
    scoreTotal,
    winRate: rate(wins, rounds),
    firstPlaceRate: rate(firstPlaces, rounds),
    selfDrawRate: rate(selfDraws, wins),
    discardRate: rate(discards, rounds),
    averageScore: average(scoreTotal, rounds),
    bestStreak: Number(doc.best_streak || 0),
  }
}

function createFriendService({ db, uid, nickname = '', avatarUrl = '', now = Date.now }) {
  assert(typeof uid === 'string' && uid.trim(), 'UNAUTHORIZED')

  async function throttle(command, limit) {
    await db.transaction(async tx => {
      const id = `${uid}:${command}`
      const at = now()
      const prior = await tx.get(LIMITS, id)
      const current = prior && at < prior.resetAt ? prior : { count: 0, resetAt: at + 60_000 }
      assert(current.count < limit, 'RATE_LIMITED')
      const value = { uid, command, count: current.count + 1, resetAt: current.resetAt }
      if (prior) await tx.update(LIMITS, id, value)
      else await tx.insert(LIMITS, { _id: id, ...value })
    })
  }

  async function findUserByUsername(username) {
    if (typeof db.findUserByUsername === 'function') return db.findUserByUsername(username)
    const rows = await db.find(USERS, { username })
    return rows[0] || null
  }

  async function findFriendsByUid(targetUid) {
    if (typeof db.findFriendsByUid === 'function') return db.findFriendsByUid(targetUid)
    const rows = await db.find(FRIENDS)
    return rows.filter(row => Array.isArray(row.users) && row.users.includes(targetUid))
  }

  async function findPendingInvites(targetUid, at) {
    if (typeof db.findPendingInvitesByRecipient === 'function') {
      return db.findPendingInvitesByRecipient(targetUid, at)
    }
    const rows = await db.find(ROOM_INVITES, { to_uid: targetUid, status: 'pending' })
    return rows
      .filter(row => Number(row.expires_at || 0) > at)
      .sort((a, b) => Number(b.updated_at || 0) - Number(a.updated_at || 0))
  }

  async function findByOwner(collection, ownerId, options = {}) {
    if (typeof db.findByOwner === 'function') return db.findByOwner(collection, ownerId, options)
    const rows = await db.find(collection, { owner_id: ownerId })
    if (options.orderBy) {
      const [field, dir] = options.orderBy
      rows.sort((a, b) => (dir === 'desc' ? Number(b[field] || 0) - Number(a[field] || 0) : Number(a[field] || 0) - Number(b[field] || 0)))
    }
    return options.limit ? rows.slice(0, options.limit) : rows
  }

  async function findSettlements(ownerId, playerId, limit = 30) {
    if (typeof db.findSettlementsByOwnerAndPlayer === 'function') {
      return db.findSettlementsByOwnerAndPlayer(ownerId, playerId, limit)
    }
    const rows = await db.find(SETTLEMENTS, { owner_id: ownerId, player_id: playerId })
    return rows
      .sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0))
      .slice(0, limit)
  }

  async function findGamePlayersForGames(ownerId, gameIds) {
    if (!gameIds.length) return []
    if (typeof db.findGamePlayersByGameIds === 'function') {
      return db.findGamePlayersByGameIds(ownerId, gameIds)
    }
    const rows = await db.find(GAME_PLAYERS, { owner_id: ownerId })
    const set = new Set(gameIds)
    return rows.filter(row => set.has(row.game_id))
  }

  return {
    async sendFriendRequest(input) {
      await throttle('friend_request', 20)
      let target = null
      if (typeof input?.targetUid === 'string' && input.targetUid.trim()) {
        const targetUid = input.targetUid.trim()
        assert(!targetUid.includes(':bot:'), 'INVALID_TARGET')
        target = await db.get(USERS, targetUid)
      } else if (typeof input?.targetUsername === 'string' && input.targetUsername.trim()) {
        const username = input.targetUsername.trim()
        assert(username.length >= 1 && username.length <= 40, 'INVALID_TARGET')
        target = await findUserByUsername(username)
      } else {
        assert(false, 'INVALID_TARGET')
      }
      assert(target && target.status === 0, 'USER_NOT_FOUND')
      assert(target._id !== uid, 'CANNOT_ADD_SELF')

      const key = pairKey(uid, target._id)
      const at = now()
      const friend = publicProfile(target)

      return db.transaction(async tx => {
        const existing = await tx.get(FRIENDS, key)
        if (existing?.status === 'accepted') {
          return { status: 'accepted', alreadyFriends: true, friend }
        }
        if (existing?.status === 'pending') {
          if (existing.requester_uid === uid) {
            return { status: 'pending', alreadyPending: true, friend }
          }
          await tx.update(FRIENDS, key, { status: 'accepted', updated_at: at })
          return { status: 'accepted', autoAccepted: true, friend }
        }
        await tx.insert(FRIENDS, {
          _id: key,
          pair_key: key,
          users: [uid, target._id].sort(),
          requester_uid: uid,
          recipient_uid: target._id,
          status: 'pending',
          created_at: at,
          updated_at: at,
        })
        return { status: 'pending', friend }
      })
    },

    async respondFriendRequest(input) {
      assert(typeof input?.accept === 'boolean', 'INVALID_ACTION')
      const requesterUid = typeof input?.requesterUid === 'string' ? input.requesterUid.trim() : ''
      assert(requesterUid && requesterUid !== uid, 'INVALID_TARGET')
      const key = pairKey(uid, requesterUid)
      const at = now()
      return db.transaction(async tx => {
        const existing = await tx.get(FRIENDS, key)
        assert(existing && existing.status === 'pending' && existing.recipient_uid === uid, 'REQUEST_NOT_FOUND')
        if (input.accept) {
          await tx.update(FRIENDS, key, { status: 'accepted', updated_at: at })
          return { status: 'accepted', requesterUid }
        }
        await tx.delete(FRIENDS, key)
        return { status: 'rejected', requesterUid }
      })
    },

    async removeFriend(input) {
      const targetUid = typeof input?.targetUid === 'string' ? input.targetUid.trim() : ''
      assert(targetUid && targetUid !== uid, 'INVALID_TARGET')
      const key = pairKey(uid, targetUid)
      return db.transaction(async tx => {
        const existing = await tx.get(FRIENDS, key)
        assert(existing && Array.isArray(existing.users) && existing.users.includes(uid), 'FRIENDSHIP_NOT_FOUND')
        await tx.delete(FRIENDS, key)
        return { removed: true, targetUid }
      })
    },

    async listFriends() {
      const rows = await findFriendsByUid(uid)
      const otherIds = [...new Set(rows.map(row => row.users.find(id => id !== uid)).filter(Boolean))]
      const users = await Promise.all(otherIds.map(id => db.get(USERS, id)))
      const userMap = new Map()
      otherIds.forEach((id, idx) => {
        if (users[idx] && users[idx].status === 0) userMap.set(id, publicProfile(users[idx], id))
      })

      const friends = []
      const incoming = []
      const outgoing = []
      for (const row of rows) {
        const otherId = row.users.find(id => id !== uid)
        const profile = userMap.get(otherId)
        if (!profile) continue
        if (row.status === 'accepted') {
          friends.push({ ...profile, since: Number(row.updated_at || row.created_at || 0) })
        } else if (row.status === 'pending' && row.recipient_uid === uid) {
          incoming.push({ ...profile, requestedAt: Number(row.created_at || 0) })
        } else if (row.status === 'pending' && row.requester_uid === uid) {
          outgoing.push({ ...profile, requestedAt: Number(row.created_at || 0) })
        }
      }

      friends.sort((a, b) => b.since - a.since)
      incoming.sort((a, b) => b.requestedAt - a.requestedAt)
      outgoing.sort((a, b) => b.requestedAt - a.requestedAt)
      return { friends, incoming, outgoing }
    },

    async getFriendStats(input) {
      const targetUid = typeof input?.targetUid === 'string' ? input.targetUid.trim() : ''
      assert(targetUid && !targetUid.includes(':bot:'), 'INVALID_TARGET')
      if (targetUid !== uid) {
        const relation = await db.get(FRIENDS, pairKey(uid, targetUid))
        assert(relation && relation.status === 'accepted', 'FRIENDSHIP_REQUIRED')
      }
      const targetUser = await db.get(USERS, targetUid)
      assert(targetUser && targetUser.status === 0, 'USER_NOT_FOUND')
      const profile = publicProfile(targetUser, targetUid)
      const selfPid = `self_${safeIdPart(targetUid)}`

      const [statsRows, gamesRows, playersRows] = await Promise.all([
        findByOwner(STATS, targetUid, { limit: 100 }),
        findByOwner(GAMES, targetUid, { orderBy: ['created_at', 'desc'], limit: 15 }),
        findByOwner(PLAYERS, targetUid, { limit: 200 }),
      ])

      const primaryStat = statsRows.find(row => row.player_id === selfPid) || statsRows[0] || {}
      const effectivePlayerId = primaryStat.player_id || selfPid

      const [settlementRows, gamePlayerRows] = await Promise.all([
        findSettlements(targetUid, effectivePlayerId, 30),
        findGamePlayersForGames(targetUid, gamesRows.map(game => game._id)),
      ])

      const nameById = new Map(playersRows.map(player => [player._id, player.nickname || '牌友']))
      const playersByGame = new Map()
      for (const row of gamePlayerRows) {
        if (!playersByGame.has(row.game_id)) playersByGame.set(row.game_id, [])
        playersByGame.get(row.game_id).push(row)
      }

      const trend = [...settlementRows]
        .sort((a, b) => Number(a.created_at || 0) - Number(b.created_at || 0))
        .map(item => ({
          roundId: item.round_id || '',
          gameId: item.game_id || '',
          score: String(item.final_score ?? '0'),
          winType: item.win_type || '',
          basePattern: item.base_pattern || '',
          totalFan: String(item.total_fan ?? '0'),
          createdAt: Number(item.created_at || 0),
        }))

      const recentGames = gamesRows.map(game => {
        const seats = [...(playersByGame.get(game._id) || [])]
          .sort((a, b) => Number(a.seat || 0) - Number(b.seat || 0))
          .map(seat => ({
            seat: Number(seat.seat || 0),
            nickname: seat.player_id === effectivePlayerId ? profile.nickname : (nameById.get(seat.player_id) || '牌友'),
            score: String(seat.final_score ?? '0'),
            isTarget: seat.player_id === effectivePlayerId,
          }))
        const targetSeat = seats.find(seat => seat.isTarget)
        return {
          gameId: game._id,
          baseScore: Number(game.base_score || 0),
          status: game.status || 'finished',
          createdAt: Number(game.created_at || 0),
          myScore: targetSeat ? targetSeat.score : '0',
          players: seats,
        }
      })

      return {
        profile,
        summary: mapStatSummary(primaryStat, effectivePlayerId, profile.nickname),
        trend,
        recentGames,
      }
    },

    async inviteFriend(input) {
      await throttle('room_invite', 20)
      const roomCode = codeOf(input)
      const targetUid = typeof input?.targetUid === 'string' ? input.targetUid.trim() : ''
      assert(targetUid && targetUid !== uid && !targetUid.includes(':bot:'), 'INVALID_TARGET')

      const relation = await db.get(FRIENDS, pairKey(uid, targetUid))
      assert(relation && relation.status === 'accepted', 'FRIENDSHIP_REQUIRED')

      const room = await db.get(ROOMS, roomCode)
      assert(room, 'ROOM_NOT_FOUND')
      const ownSeat = room.seats.find(seat => seat.uid === uid)
      assert(ownSeat, 'NOT_IN_ROOM')
      assert(!room.seats.some(seat => seat.uid === targetUid), 'ALREADY_IN_ROOM')

      const hasBotSeat = room.seats.some(seat => seat.isBot)
      const roomStatus = room.state ? (room.state.phase === 'finished' ? 'finished' : 'playing') : 'lobby'
      if (roomStatus === 'playing') {
        assert(hasBotSeat, 'ROOM_FULL_PLAYING')
      } else {
        assert(room.seats.length < 4 || hasBotSeat, 'ROOM_FULL')
      }

      const at = now()
      const inviteId = inviteIdOf(roomCode, targetUid)
      const record = {
        _id: inviteId,
        room_code: roomCode,
        from_uid: uid,
        to_uid: targetUid,
        from_nickname: nickname || ownSeat.nickname || '牌友',
        from_avatar_url: avatarUrl || ownSeat.avatarUrl || '',
        base_score: Number(room.baseScore || 6),
        room_status: roomStatus,
        status: 'pending',
        created_at: at,
        updated_at: at,
        expires_at: at + INVITE_TTL_MS,
      }

      await db.transaction(async tx => {
        const prior = await tx.get(ROOM_INVITES, inviteId)
        if (prior) {
          const { _id, ...changes } = record
          await tx.update(ROOM_INVITES, inviteId, changes)
        } else {
          await tx.insert(ROOM_INVITES, record)
        }
      })

      return {
        invited: true,
        roomCode,
        targetUid,
        roomStatus,
        canTakeoverBot: roomStatus === 'playing' && hasBotSeat,
        expiresAt: record.expires_at,
      }
    },

    async listRoomInvites() {
      const at = now()
      const rows = await findPendingInvites(uid, at)
      const invites = []
      for (const row of rows) {
        const room = await db.get(ROOMS, row.room_code)
        if (!room) continue
        if (room.seats.some(seat => seat.uid === uid)) continue
        const roomStatus = room.state ? (room.state.phase === 'finished' ? 'finished' : 'playing') : 'lobby'
        const hasBotSeat = room.seats.some(seat => seat.isBot)
        const canJoinNow = roomStatus === 'lobby'
          ? (room.seats.length < 4 || hasBotSeat)
          : (roomStatus === 'playing' && hasBotSeat)
        invites.push({
          roomCode: row.room_code,
          fromUid: row.from_uid,
          fromNickname: row.from_nickname || '牌友',
          fromAvatarUrl: row.from_avatar_url || '',
          baseScore: Number(room.baseScore || row.base_score || 6),
          roomStatus,
          seatCount: room.seats.length,
          hasBotSeat,
          canJoinNow,
          createdAt: Number(row.created_at || 0),
          expiresAt: Number(row.expires_at || 0),
        })
      }
      return { invites }
    },

    async declineRoomInvite(input) {
      const roomCode = codeOf(input)
      const inviteId = inviteIdOf(roomCode, uid)
      const existing = await db.get(ROOM_INVITES, inviteId)
      if (existing && existing.to_uid === uid && existing.status === 'pending') {
        await db.update(ROOM_INVITES, inviteId, { status: 'declined', updated_at: now() })
      }
      return { declined: true, roomCode }
    },
  }
}

module.exports = { createFriendService, pairKey, inviteIdOf, mapStatSummary }
