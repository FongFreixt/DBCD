const crypto = require('crypto')
const { createRound, applyAction, pauseRound, resumeRound, endRound, takeoverBotSeat, advanceTimeouts, viewFor, publicEvents, chooseBotAction, legalActions } = require('./engine')
const { authorize } = require('./auth')
const { createFriendService, inviteIdOf } = require('./friends')
const ROOMS = 'mahjong_rooms', MEMBERS = 'mahjong_room_members', EVENTS = 'mahjong_room_events', LIMITS = 'mahjong_room_limits'
const FRIENDS = 'mahjong_friends', ROOM_INVITES = 'mahjong_room_invites', USERS = 'uni-id-users'
const PLAYERS = 'mahjong_players', GAMES = 'mahjong_games', GAME_PLAYERS = 'mahjong_game_players'
const ROUNDS = 'mahjong_rounds', SETTLEMENTS = 'mahjong_settlements', STATS = 'mahjong_player_stats'
const HEARTBEAT_MS = 30000, LOBBY_IDLE_MS = 5 * 60000, MATCH_IDLE_MS = 30 * 60000, MAX_ROOM_CHATS = 120
const BOT_DELAY_MS = 2000, BOT_NAMES = ['熊猫人机', '竹林人机', '火锅人机']
const secureRandom = () => crypto.randomInt(0x100000000) / 0x100000000
function assert(ok, code) { if (!ok) throw Object.assign(new Error(code), { code }) }
const memberId = (code, uid) => `${code}:${uid}`
const safeIdPart = value => String(value || '').replace(/[^A-Za-z0-9_-]/g, '_')

async function archiveFinishedRoom({ db, room, now = Date.now }) {
  if (!room || room.archived || room.state?.phase !== 'finished' || !room.state?.settlement) return false
  const lines = room.state.settlement.lines || []
  if (lines.length !== 4) return false
  const finishedAt = Number.isFinite(room.state.finishedAt) ? room.state.finishedAt : now()
  const startedAt = Number.isFinite(room.state.events?.[0]?.at) ? room.state.events[0].at : finishedAt
  const roundNumber = Number.isSafeInteger(room.roundNumber) && room.roundNumber > 0 ? room.roundNumber : 1
  const highest = lines.reduce((best, line) => {
    const score = BigInt(line.finalScore ?? '0')
    return score > best ? score : best
  }, BigInt(lines[0].finalScore ?? '0'))

  const humanSeats = room.seats.map((seat, seatIndex) => ({ seat, seatIndex })).filter(({ seat }) => !seat.isBot)
  for (const { seat: ownerSeat, seatIndex: ownerIndex } of humanSeats) {
    const ownerId = ownerSeat.uid
    const gameId = `room_${room._id}_${roundNumber}_${safeIdPart(ownerId)}`
    if (await db.get(GAMES, gameId)) continue
    const roundId = `${gameId}_r1`
    const playerIds = room.seats.map((seat, idx) =>
      seat.uid === ownerId ? `self_${safeIdPart(ownerId)}` : `peer_${safeIdPart(ownerId)}_${safeIdPart(seat.uid || idx)}`)

    for (let idx = 0; idx < room.seats.length; idx++) {
      const seat = room.seats[idx]
      const pid = playerIds[idx]
      const nickname = seat.nickname || (seat.isBot ? `人机${idx + 1}` : `牌友${idx + 1}`)
      const avatarUrl = seat.avatarUrl || ''
      const existing = await db.get(PLAYERS, pid)
      if (!existing) {
        await db.insert(PLAYERS, { _id: pid, owner_id: ownerId, nickname, avatar_url: avatarUrl, created_at: finishedAt, updated_at: finishedAt })
      } else if (existing.nickname !== nickname || (avatarUrl && existing.avatar_url !== avatarUrl)) {
        await db.update(PLAYERS, pid, { nickname, avatar_url: avatarUrl || existing.avatar_url || '', updated_at: finishedAt })
      }
    }

    await db.insert(GAMES, {
      _id: gameId, owner_id: ownerId, game_mode: 'bloody_battle', status: 'finished',
      base_score: room.baseScore, heavenly_excludes_add_ons: false,
      participant_ids: [ownerId], active_round_id: roundId,
      created_at: finishedAt, updated_at: finishedAt,
    })

    const missingSuits = {}
    for (let idx = 0; idx < room.seats.length; idx++) {
      const pid = playerIds[idx]
      const line = lines[idx]
      missingSuits[pid] = room.state.players?.[idx]?.missingSuit || 's'
      await db.insert(GAME_PLAYERS, {
        _id: `${gameId}_${pid}`, owner_id: ownerId, game_id: gameId, player_id: pid,
        seat: idx, initial_score: '0', final_score: String(line?.finalScore ?? '0'),
        created_at: finishedAt, updated_at: finishedAt,
      })
    }

    await db.insert(ROUNDS, {
      _id: roundId, owner_id: ownerId, game_id: gameId,
      dealer_player_id: playerIds[room.state.dealer ?? 0],
      missing_suits: missingSuits, status: 'settled',
      started_at: startedAt, ended_at: finishedAt,
      settlement_request_id: `room_${room._id}_${roundNumber}`,
      version: room.state.version || 0, action_sequence: 0,
      created_at: finishedAt, updated_at: finishedAt,
    })

    for (let idx = 0; idx < room.seats.length; idx++) {
      const pid = playerIds[idx]
      const line = lines[idx]
      const hand = line?.winDetails?.[0] || {}
      await db.insert(SETTLEMENTS, {
        _id: `${roundId}_${pid}`, owner_id: ownerId, game_id: gameId, round_id: roundId, player_id: pid,
        win_type: line.selfDraws > 0 ? 'self_draw' : line.wins > 0 ? 'win' : '',
        fan_types: hand.basePattern ? [hand.basePattern] : [],
        base_pattern: hand.basePattern || '', root_count: hand.rootCount || 0,
        add_on_fan: hand.addOnFan || 0, total_fan: String(hand.totalFan ?? '0'),
        multiplier: String(hand.multiplier ?? '0'),
        kong_score: String(line.kongScore ?? '0'), draw_score: String(line.drawScore ?? '0'),
        auto_score: String(line.autoScore ?? '0'), final_score: String(line.finalScore ?? '0'),
        request_id: `room_${room._id}_${roundNumber}`,
        created_at: finishedAt, updated_at: finishedAt,
      })
    }

    const selfPid = playerIds[ownerIndex]
    const ownLine = lines[ownerIndex]
    const statId = `${ownerId}_${selfPid}`
    const prev = await db.get(STATS, statId)
    const base = prev || {
      owner_id: ownerId, player_id: selfPid, total_rounds: 0, wins: 0, first_places: 0,
      self_draws: 0, discards: 0, total_score: '0', current_streak: 0, best_streak: 0, created_at: finishedAt,
    }
    const won = (ownLine.wins || 0) > 0
    const currentStreak = won ? base.current_streak + 1 : 0
    const next = {
      ...base,
      total_rounds: base.total_rounds + 1,
      wins: base.wins + (ownLine.wins || 0),
      first_places: base.first_places + Number(highest > 0n && BigInt(ownLine.finalScore ?? '0') === highest),
      self_draws: base.self_draws + (ownLine.selfDraws || 0),
      discards: base.discards + (ownLine.discards || 0),
      total_score: (BigInt(base.total_score ?? '0') + BigInt(ownLine.finalScore ?? '0')).toString(),
      current_streak: currentStreak,
      best_streak: Math.max(base.best_streak, currentStreak),
      updated_at: finishedAt,
    }
    if (prev) await db.update(STATS, statId, next)
    else await db.insert(STATS, { ...next, _id: statId })
  }

  await db.update(ROOMS, room._id, { archived: true })
  return true
}

async function cleanupExpiredRooms({ db, now = Date.now }) {
  let removed = 0
  const cutoff = now() - LOBBY_IDLE_MS
  const candidates = typeof db.findExpiredRooms === 'function'
    ? await db.findExpiredRooms(cutoff)
    : await db.find(ROOMS)
  for (const candidate of candidates) {
    const idleLimit = candidate.state && candidate.state.phase !== 'finished' ? MATCH_IDLE_MS : LOBBY_IDLE_MS
    if (Number.isFinite(candidate.lastActiveAt) && now() - candidate.lastActiveAt < idleLimit) continue
    if (candidate.state?.phase === 'finished' && !candidate.archived) {
      try { await archiveFinishedRoom({ db, room: candidate, now }) }
      catch (error) { console.error('[mahjong-room] archive before cleanup failed', error) }
    }
    await db.transaction(async tx => {
      const room = await tx.get(ROOMS, candidate._id)
      if (!room) return
      const at = now()
      // Older deployed rooms have no heartbeat. Give them a full grace period.
      if (!Number.isFinite(room.lastActiveAt)) {
        await tx.update(ROOMS, room._id, { lastActiveAt: at })
        return
      }
      const currentLimit = room.state && room.state.phase !== 'finished' ? MATCH_IDLE_MS : LOBBY_IDLE_MS
      if (at - room.lastActiveAt < currentLimit) return
      for (const seat of room.seats) if (!seat.isBot) await tx.delete(MEMBERS, memberId(room._id, seat.uid))
      await tx.delete(EVENTS, room._id)
      await tx.delete(ROOMS, room._id)
      removed++
    })
  }
  if (typeof db.cleanupExpiredLimits === 'function') {
    try { await db.cleanupExpiredLimits(now()) }
    catch (error) { console.error('[mahjong-room] limit cleanup failed', error) }
  }
  return { removed }
}
function createRoomService({ db, uid, nickname = '', avatarUrl = '', now = Date.now, random = secureRandom }) {
  assert(typeof uid === 'string' && uid.trim(), 'UNAUTHORIZED')
  // Cheap existence check avoids running the expensive discard search just to schedule botDueAt.
  const hasPendingBot = room => Boolean(room.state && room.state.phase !== 'finished' && !room.state.paused &&
    room.seats.some(seat => seat.isBot && legalActions(room.state, seat.uid).length > 0))
  const nextBot = room => {
    if (!room.state || room.state.phase === 'finished' || room.state.paused) return null
    for (const seat of room.seats) {
      if (!seat.isBot) continue
      const action = chooseBotAction(room.state, seat.uid)
      if (action) return { uid: seat.uid, action }
    }
    return null
  }
  async function throttle(command, limit) {
    await db.transaction(async tx => {
      const id = `${uid}:${command}`, at = now(), prior = await tx.get(LIMITS, id)
      const current = prior && at < prior.resetAt ? prior : { count: 0, resetAt: at + 60000 }
      assert(current.count < limit, 'RATE_LIMITED')
      const value = { uid, command, count: current.count + 1, resetAt: current.resetAt }
      if (prior) await tx.update(LIMITS, id, value)
      else await tx.insert(LIMITS, { _id: id, ...value })
    })
  }
  function codeOf(input) {
    assert(typeof input?.roomCode === 'string' && /^[A-Z2-9]{8}$/.test(input.roomCode), 'INVALID_ROOM_CODE')
    return input.roomCode
  }
  function response(room, since = 0) {
    const gameView = room.state ? viewFor(room.state, uid) : { version: 0, players: [], lastEventSequence: 0 }
    return { code: room._id, hostUid: room.hostUid, status: room.state ? (room.state.phase === 'finished' ? 'finished' : 'playing') : 'lobby',
      seats: room.seats, baseScore: room.baseScore, serverNow: now(),
      ...gameView, players: gameView.players.map((player, index) => ({ ...player,
        name: room.seats[index]?.nickname || `牌友${index + 1}`,
        avatarUrl: room.seats[index]?.avatarUrl || '',
        isBot: Boolean(room.seats[index]?.isBot) })),
      events: room.state ? publicEvents(room.state.events).filter(e => e.sequence > since) : [] }
  }
  async function save(tx, room, previousSequence) {
    await tx.update(ROOMS, room._id, { hostUid: room.hostUid, seats: room.seats, state: room.state, actionIds: room.actionIds,
      lastActiveAt: room.lastActiveAt, botDueAt: room.botDueAt || null,
      ...(room.archived !== undefined ? { archived: room.archived } : {}),
      ...(room.roundNumber !== undefined ? { roundNumber: room.roundNumber } : {}) })
    if (room.state && room.state.lastEventSequence !== previousSequence) {
      await tx.update(EVENTS, room._id, { events: publicEvents(room.state.events) })
    }
  }
  async function maybeArchive(room) {
    if (room?.state?.phase === 'finished' && !room.archived) {
      try { await archiveFinishedRoom({ db, room, now }) }
      catch (error) { console.error('[mahjong-room] archive failed', error) }
    }
  }
  async function inRoom(input, operation) {
    const code = codeOf(input)
    // Validation errors are returned through the transaction so elapsed progress commits.
    const result = await db.transaction(async tx => {
      const room = await tx.get(ROOMS, code)
      assert(room, 'ROOM_NOT_FOUND')
      assert(room.seats.some(s => s.uid === uid), 'NOT_IN_ROOM')
      const previousSequence = room.state?.lastEventSequence || 0
      const ownSeat = room.seats.find(s => s.uid === uid)
      if (nickname) ownSeat.nickname = nickname
      if (ownSeat.avatarUrl !== avatarUrl) ownSeat.avatarUrl = avatarUrl
      room.lastActiveAt = now()
      let changed = false
      if (room.state) {
        const next = advanceTimeouts(room.state, now()).state
        changed = next.version !== room.state.version
        room.state = next
      }
      const beforeOperationVersion = room.state?.version
      let error
      try { await operation(room, tx) } catch (caught) { if (!caught.code) throw caught; error = caught }
      const operationChanged = room.state?.version !== beforeOperationVersion
      if (room.state && !room.state.paused && !error) {
        // In simultaneous phases (exchange3 / select_suit), once every human seat has acted,
        // let remaining bots finish in the same transaction so players see swapped tiles immediately.
        const phase = room.state.phase
        const allHumansActed = ['exchange3', 'select_suit'].includes(phase) &&
          !room.seats.some(seat => !seat.isBot && legalActions(room.state, seat.uid).length > 0)
        if (allHumansActed) {
          let bot = nextBot(room)
          while (bot && room.state.phase === phase) {
            room.state = applyAction(room.state, bot.uid, bot.action, now()).state
            changed = true
            bot = nextBot(room)
          }
          room.botDueAt = null
        } else if (!operationChanged && Number.isFinite(room.botDueAt) && now() >= room.botDueAt) {
          const bot = nextBot(room)
          if (bot) { room.state = applyAction(room.state, bot.uid, bot.action, now()).state; changed = true }
          room.botDueAt = null
        }
      }
      if (room.state?.paused) {
        room.botDueAt = null
      } else if (room.state && (!room.botDueAt || operationChanged)) {
        room.botDueAt = hasPendingBot(room) ? now() + BOT_DELAY_MS : null
      }
      if (!error || changed) await save(tx, room, previousSequence)
      return error ? { error, room } : { data: response(room, input?.sinceSequence || 0), room }
    })
    await maybeArchive(result.room)
    if (result.error) throw result.error
    return result.data
  }
  return {
    async createRoom(input) {
      await throttle('create', 5)
      assert(Number.isSafeInteger(input?.baseScore) && input.baseScore > 0, 'INVALID_BASE_SCORE')
      return db.transaction(async tx => {
        let code
        for (let attempt = 0; attempt < 8; attempt++) {
          const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ23456789'
          code = Array.from({ length: 8 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('')
          if (!await tx.get(ROOMS, code)) break
          code = null
        }
        assert(code, 'CODE_UNAVAILABLE')
        const room = { _id: code, hostUid: uid, baseScore: input.baseScore, seats: [{ uid, ready: false,
          ...(nickname ? { nickname } : {}), ...(avatarUrl ? { avatarUrl } : {}) }], state: null, actionIds: [], lastActiveAt: now(), archived: false, roundNumber: 1 }
        await tx.insert(ROOMS, room)
        await tx.insert(MEMBERS, { _id: memberId(code, uid), roomCode: code, uid, seat: 0 })
        await tx.insert(EVENTS, { _id: code, events: [] })
        return response(room)
      })
    },
    async joinRoom(input) {
      await throttle('join', 20)
      const code = codeOf(input)
      await db.transaction(async tx => {
        const room = await tx.get(ROOMS, code)
        assert(room, 'ROOM_NOT_FOUND')
        if (room.seats.some(s => s.uid === uid)) {
          if (nickname) {
            room.seats.find(s => s.uid === uid).nickname = nickname
          }
          room.seats.find(s => s.uid === uid).avatarUrl = avatarUrl
          await tx.update(ROOMS, code, { seats: room.seats, lastActiveAt: now() })
          return
        }
        const inviteId = inviteIdOf(code, uid)
        const invite = await tx.get(ROOM_INVITES, inviteId)
        const hasValidInvite = Boolean(invite && invite.to_uid === uid && invite.status === 'pending' && Number(invite.expires_at || 0) > now())
        const botIndex = room.seats.findIndex(seat => seat.isBot)
        if (room.state) {
          assert(room.state.phase !== 'finished' && botIndex >= 0 && hasValidInvite, 'ROOM_ALREADY_STARTED')
          const previousSequence = room.state.lastEventSequence || 0
          const botSeat = room.seats[botIndex]
          const takeover = takeoverBotSeat(room.state, botSeat.uid, uid, {
            nickname: nickname || `牌友${botIndex + 1}`,
            at: now(),
          })
          room.state = takeover.state
          room.seats[botIndex] = { uid, ready: true, ...(nickname ? { nickname } : {}), ...(avatarUrl ? { avatarUrl } : {}) }
          room.lastActiveAt = now()
          room.botDueAt = !room.state.paused && hasPendingBot(room) ? now() + BOT_DELAY_MS : null
          await save(tx, room, previousSequence)
          await tx.insert(MEMBERS, { _id: memberId(code, uid), roomCode: code, uid, seat: botIndex })
          await tx.update(ROOM_INVITES, inviteId, { status: 'accepted', updated_at: now() })
          return
        }
        assert(room.seats.length < 4 || botIndex >= 0, 'ROOM_FULL')
        const seat = botIndex >= 0 ? botIndex : room.seats.length
        const member = { uid, ready: false, ...(nickname ? { nickname } : {}), ...(avatarUrl ? { avatarUrl } : {}) }
        if (botIndex >= 0) room.seats[seat] = member
        else room.seats.push(member)
        await tx.update(ROOMS, code, { seats: room.seats, lastActiveAt: now() })
        await tx.insert(MEMBERS, { _id: memberId(code, uid), roomCode: code, uid, seat })
        if (hasValidInvite) await tx.update(ROOM_INVITES, inviteId, { status: 'accepted', updated_at: now() })
      })
      return inRoom(input, async () => {})
    },
    async leaveRoom(input) {
      const code = codeOf(input)
      return db.transaction(async tx => {
        const room = await tx.get(ROOMS, code)
        assert(room, 'ROOM_NOT_FOUND')
        const index = room.seats.findIndex(seat => seat.uid === uid)
        assert(index >= 0, 'NOT_IN_ROOM')
        assert(!room.state || room.state.phase === 'finished', 'ROOM_ALREADY_STARTED')
        room.seats.splice(index, 1)
        await tx.delete(MEMBERS, memberId(code, uid))
        const remainingHumans = room.seats.filter(seat => !seat.isBot)
        if (!remainingHumans.length) {
          await tx.delete(EVENTS, code)
          await tx.delete(ROOMS, code)
          return { code, left: true, closed: true }
        }
        if (room.hostUid === uid) room.hostUid = remainingHumans[0].uid
        for (let seat = index; seat < room.seats.length; seat++) {
          if (!room.seats[seat].isBot) await tx.update(MEMBERS, memberId(code, room.seats[seat].uid), { seat })
        }
        await tx.update(ROOMS, code, { hostUid: room.hostUid, seats: room.seats, lastActiveAt: now() })
        return { code, left: true, closed: false }
      })
    },
    async rematch(input) {
      const code = codeOf(input)
      const prior = await db.get(ROOMS, code)
      if (prior?.state?.phase === 'finished' && !prior.archived) await maybeArchive(prior)
      return db.transaction(async tx => {
        const room = await tx.get(ROOMS, code)
        assert(room, 'ROOM_NOT_FOUND')
        assert(room.seats.some(seat => seat.uid === uid), 'NOT_IN_ROOM')
        assert(room.hostUid === uid, 'HOST_REQUIRED')
        assert(room.state?.phase === 'finished', 'ROUND_NOT_FINISHED')
        room.state = null
        room.actionIds = []
        room.botDueAt = null
        room.archived = false
        room.roundNumber = (Number.isSafeInteger(room.roundNumber) ? room.roundNumber : 1) + 1
        room.lastActiveAt = now()
        for (const seat of room.seats) seat.ready = Boolean(seat.isBot)
        await tx.update(ROOMS, code, {
          seats: room.seats, state: null, actionIds: [], botDueAt: null,
          archived: false, roundNumber: room.roundNumber, lastActiveAt: room.lastActiveAt,
        })
        await tx.update(EVENTS, code, { events: [] })
        return response(room)
      })
    },
    async setReady(input) {
      assert(typeof input?.ready === 'boolean', 'INVALID_READY')
      return inRoom(input, async room => {
        assert(!room.state, 'ROOM_ALREADY_STARTED')
        room.seats.find(s => s.uid === uid).ready = input.ready
      })
    },
    async addBot(input) {
      return inRoom(input, async room => {
        assert(room.hostUid === uid, 'HOST_REQUIRED')
        assert(!room.state, 'ROOM_ALREADY_STARTED')
        assert(room.seats.length < 4, 'ROOM_FULL')
        const number = [1, 2, 3].find(value => !room.seats.some(seat => seat.uid === `${room._id}:bot:${value}`))
        room.seats.push({ uid: `${room._id}:bot:${number}`, nickname: BOT_NAMES[number - 1], isBot: true, ready: true })
      })
    },
    async removeBot(input) {
      return inRoom(input, async (room, tx) => {
        assert(room.hostUid === uid, 'HOST_REQUIRED')
        assert(!room.state, 'ROOM_ALREADY_STARTED')
        const index = room.seats.findIndex(seat => seat.isBot && seat.uid === input?.botUid)
        assert(index >= 0, 'BOT_NOT_FOUND')
        room.seats.splice(index, 1)
        for (let seat = index; seat < room.seats.length; seat++) {
          if (!room.seats[seat].isBot) await tx.update(MEMBERS, memberId(room._id, room.seats[seat].uid), { seat })
        }
      })
    },
    async startRoom(input) {
      return inRoom(input, async room => {
        assert(room.hostUid === uid, 'HOST_REQUIRED')
        assert(!room.state, 'ROOM_ALREADY_STARTED')
        assert(room.seats.length === 4 && room.seats.every(s => s.ready), 'ROOM_NOT_READY')
        const dice = [Math.floor(random() * 6) + 1, Math.floor(random() * 6) + 1]
        room.archived = false
        room.state = createRound({ seatUids: room.seats.map(s => s.uid), baseScore: room.baseScore,
          random, dice, exchangeThree: true, now: now() })
      })
    },
    async pauseMatch(input) {
      return inRoom(input, async room => {
        assert(room.hostUid === uid, 'HOST_REQUIRED')
        assert(room.state, 'ROOM_NOT_STARTED')
        room.state = pauseRound(room.state, uid, now()).state
        room.botDueAt = null
      })
    },
    async resumeMatch(input) {
      return inRoom(input, async room => {
        assert(room.hostUid === uid, 'HOST_REQUIRED')
        assert(room.state, 'ROOM_NOT_STARTED')
        room.state = resumeRound(room.state, uid, now()).state
      })
    },
    async endMatch(input) {
      return inRoom(input, async room => {
        assert(room.hostUid === uid, 'HOST_REQUIRED')
        assert(room.state, 'ROOM_NOT_STARTED')
        room.state = endRound(room.state, uid, now()).state
        room.botDueAt = null
      })
    },
    async snapshot(input) {
      assert(input?.sinceSequence === undefined || Number.isSafeInteger(input.sinceSequence) && input.sinceSequence >= 0, 'INVALID_SEQUENCE')
      const room = await db.get(ROOMS, codeOf(input))
      assert(room, 'ROOM_NOT_FOUND')
      const seat = room.seats.find(s => s.uid === uid)
      assert(seat, 'NOT_IN_ROOM')
      // Most polls only observe state. Avoid a transaction and two writes on
      // every phone every second; enter the transaction only for progress or
      // a changed display name.
      const progress = room.state && !room.state.paused ? advanceTimeouts(room.state, now()).state.version !== room.state.version : false
      const botDue = room.state && !room.state.paused && (!Number.isFinite(room.botDueAt) && hasPendingBot(room) || Number.isFinite(room.botDueAt) && now() >= room.botDueAt)
      const heartbeatDue = !Number.isFinite(room.lastActiveAt) || now() - room.lastActiveAt >= HEARTBEAT_MS
      if (!progress && !botDue && !heartbeatDue && (!nickname || seat.nickname === nickname) &&
        (seat.avatarUrl || '') === avatarUrl) {
        await maybeArchive(room)
        return response(room, input?.sinceSequence || 0)
      }
      return inRoom(input, async () => {})
    },
    async submit(input) {
      await throttle('submit', 120)
      return inRoom(input, async room => {
        assert(room.state, 'ROOM_NOT_STARTED')
        assert(typeof input.actionId === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(input.actionId), 'INVALID_ACTION_ID')
        assert(!room.actionIds.includes(input.actionId), 'DUPLICATE_ACTION')
        assert(Number.isSafeInteger(input.expectedVersion) && input.expectedVersion === room.state.version, 'VERSION_CONFLICT')
        // A room holds exactly one finite round; bound the deduplication ledger as well.
        assert(room.actionIds.length < 2048, 'ACTION_LIMIT_REACHED')
        room.state = applyAction(room.state, uid, input.action, now()).state
        room.actionIds.push(input.actionId)
      })
    },
    async sendChat(input) {
      await throttle('chat', 30)
      const text = typeof input?.text === 'string'
        ? input.text.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()
        : ''
      assert(text.length >= 1 && text.length <= 60, 'INVALID_CHAT_TEXT')
      return inRoom(input, async room => {
        assert(room.state, 'ROOM_NOT_STARTED')
        const existingChats = room.state.events.filter(event => event.type === 'room_chat').length
        assert(existingChats < MAX_ROOM_CHATS, 'CHAT_LIMIT_REACHED')
        const seatIndex = room.seats.findIndex(seat => seat.uid === uid)
        const senderName = nickname || room.seats[seatIndex]?.nickname || `牌友${seatIndex + 1}`
        room.state.events.push({
          sequence: ++room.state.lastEventSequence,
          type: 'room_chat',
          actorUid: uid,
          actorSeat: seatIndex,
          nickname: senderName,
          text,
          at: now(),
        })
      })
    }
  }
}

function createUniCloudDb() {
  const root = uniCloud.database()
  const cmd = root.command
  const adapter = handle => ({
    async get(name, id) { const result = await handle.collection(name).doc(id).get(); return Array.isArray(result.data) ? result.data[0] || null : result.data || null },
    async find(name) {
      const rows = []
      for (let offset = 0; offset < 1000; offset += 100) {
        const result = await handle.collection(name).skip(offset).limit(100).get()
        const batch = Array.isArray(result.data) ? result.data : []
        rows.push(...batch)
        if (batch.length < 100) break
      }
      return rows
    },
    async findExpiredRooms(cutoff) {
      const rows = []
      const filter = cmd.or({ lastActiveAt: cmd.lt(cutoff) }, { lastActiveAt: cmd.exists(false) })
      for (let offset = 0; offset < 1000; offset += 100) {
        const result = await handle.collection(ROOMS).where(filter).skip(offset).limit(100).get()
        const batch = Array.isArray(result.data) ? result.data : []
        rows.push(...batch)
        if (batch.length < 100) break
      }
      return rows
    },
    async cleanupExpiredLimits(at) {
      await handle.collection(LIMITS).where({ resetAt: cmd.lte(at) }).remove()
    },
    async findUserByUsername(username) {
      const result = await handle.collection(USERS).where({ username }).limit(1).get()
      return Array.isArray(result.data) ? result.data[0] || null : result.data || null
    },
    async findFriendsByUid(targetUid) {
      const result = await handle.collection(FRIENDS).where({ users: targetUid }).limit(200).get()
      return Array.isArray(result.data) ? result.data : []
    },
    async findPendingInvitesByRecipient(targetUid, at) {
      const result = await handle.collection(ROOM_INVITES)
        .where({ to_uid: targetUid, status: 'pending', expires_at: cmd.gt(at) })
        .orderBy('updated_at', 'desc')
        .limit(30)
        .get()
      return Array.isArray(result.data) ? result.data : []
    },
    async findByOwner(name, ownerId, { orderBy, limit = 100 } = {}) {
      let query = handle.collection(name).where({ owner_id: ownerId })
      if (orderBy) query = query.orderBy(orderBy[0], orderBy[1])
      const result = await query.limit(limit).get()
      return Array.isArray(result.data) ? result.data : []
    },
    async findSettlementsByOwnerAndPlayer(ownerId, playerId, limit = 30) {
      const result = await handle.collection(SETTLEMENTS)
        .where({ owner_id: ownerId, player_id: playerId })
        .orderBy('created_at', 'desc')
        .limit(limit)
        .get()
      return Array.isArray(result.data) ? result.data : []
    },
    async findGamePlayersByGameIds(ownerId, gameIds) {
      if (!gameIds?.length) return []
      const result = await handle.collection(GAME_PLAYERS)
        .where({ owner_id: ownerId, game_id: cmd.in(gameIds) })
        .limit(200)
        .get()
      return Array.isArray(result.data) ? result.data : []
    },
    async insert(name, record) { await handle.collection(name).add(record); return record },
    async update(name, id, changes) {
      // uniCloud's plain-object update expands state.baseScore into a dotted
      // path, which fails when a newly created room still has state: null.
      const replacement = Object.fromEntries(Object.entries(changes).map(([key, value]) =>
        [key, value && typeof value === 'object' && !Array.isArray(value) ? root.command.set(value) : value]))
      await handle.collection(name).doc(id).update(replacement)
    },
    async delete(name, id) { await handle.collection(name).doc(id).remove() },
    async transaction(callback) {
      const tx = await root.startTransaction()
      try { const result = await callback(adapter(tx)); await tx.commit(); return result }
      catch (error) { await tx.rollback(); throw error }
    }
  })
  return adapter(root)
}
const cloudObject = {
  async _before() {
    if (this.getMethodName?.() === '_timing') return
    delete this.uid
    delete this.newToken
    const instance = require('uni-id-common').createInstance({ clientInfo: this.getClientInfo() })
    Object.assign(this, await authorize(this, { db: createUniCloudDb(), checkToken: token => instance.checkToken(token) }))
  },
  _after(error, result) {
    if (error) {
      if (!error.code && !error.errCode) console.error('[mahjong-room]', error)
      return { errCode: error.errCode || error.code || 'INTERNAL_ERROR', code: error.code || 'INTERNAL_ERROR', errMsg: error.errMsg || error.code || 'INTERNAL_ERROR' }
    }
    return this.newToken ? { ...result, newToken: this.newToken } : result
  },
  async _timing() { return cleanupExpiredRooms({ db: createUniCloudDb() }) }
}
for (const command of ['createRoom', 'joinRoom', 'leaveRoom', 'rematch', 'setReady', 'addBot', 'removeBot', 'startRoom', 'pauseMatch', 'resumeMatch', 'endMatch', 'snapshot', 'submit', 'sendChat']) {
  cloudObject[command] = async function(input) {
    return { ok: true, data: await createRoomService({ db: createUniCloudDb(), uid: this.uid,
      nickname: this.nickname, avatarUrl: this.avatarUrl })[command](input) }
  }
}
for (const command of ['sendFriendRequest', 'respondFriendRequest', 'removeFriend', 'listFriends', 'getFriendStats', 'inviteFriend', 'listRoomInvites', 'declineRoomInvite']) {
  cloudObject[command] = async function(input) {
    return { ok: true, data: await createFriendService({ db: createUniCloudDb(), uid: this.uid,
      nickname: this.nickname, avatarUrl: this.avatarUrl })[command](input) }
  }
}
module.exports = cloudObject
Object.defineProperty(module.exports, 'createRoomService', { value: createRoomService })
Object.defineProperty(module.exports, 'createFriendService', { value: createFriendService })
Object.defineProperty(module.exports, 'cleanupExpiredRooms', { value: cleanupExpiredRooms })
Object.defineProperty(module.exports, 'archiveFinishedRoom', { value: archiveFinishedRoom })
Object.defineProperty(module.exports, 'createUniCloudDb', { value: createUniCloudDb })
