const {
  gameError, assert, validateGameInput, validateMissingSuits,
  validateHandSnapshot, rejectScoreInput, validateScoreEvent
} = require('./validators')
const { nextStats } = require('./stats')
const { calculateSettlement, buildScoringEvents } = require('./scoring')

const GAME = 'mahjong_games'
const GAME_PLAYER = 'mahjong_game_players'
const ROUND = 'mahjong_rounds'
const ACTION = 'mahjong_actions'
const HAND = 'mahjong_hands'
const SETTLEMENT = 'mahjong_settlements'
const STATS = 'mahjong_player_stats'

function createGameService({ db, uid, now = Date.now }) {
  assert(typeof uid === 'string' && uid.length > 0, 'UNAUTHORIZED')
  const metadata = () => ({ owner_id: uid, created_at: now(), updated_at: now() })
  const gamePlayerId = (gameId, playerId) => `${gameId}_${playerId}`
  const handId = (roundId, playerId) => `${roundId}_${playerId}`
  const actionId = (roundId, sequence) => `${roundId}_${sequence}`
  const statsId = playerId => `${uid}_${playerId}`

  async function ownedGame(store, gameId) {
    const game = await store.get(GAME, gameId)
    assert(game, 'GAME_NOT_FOUND')
    assert(game.owner_id === uid, 'FORBIDDEN')
    return game
  }

  async function ownedRound(store, roundId) {
    const round = await store.get(ROUND, roundId)
    assert(round, 'ROUND_NOT_FOUND')
    await ownedGame(store, round.game_id)
    return round
  }

  async function playerIds(store, gameId) {
    const seats = await store.find(GAME_PLAYER, { game_id: gameId })
    assert(seats.length === 4, 'INVALID_GAME_PLAYERS')
    return seats.sort((a, b) => a.seat - b.seat).map(seat => seat.player_id)
  }

  async function scoringActions(store, round) {
    const actions = []
    const batchSize = 20
    for (let start = 1; start <= round.action_sequence; start += batchSize) {
      const end = Math.min(round.action_sequence, start + batchSize - 1)
      const batch = await Promise.all(
        Array.from({ length: end - start + 1 }, (_, index) => store.get(ACTION, actionId(round._id, start + index)))
      )
      for (const action of batch) {
        if (action && !action.is_undone) actions.push(action)
      }
    }
    return actions
  }

  async function scoreRound(store, round) {
    const game = await ownedGame(store, round.game_id)
    const ids = await playerIds(store, game._id)
    const actions = await scoringActions(store, round)
    const events = buildScoringEvents(actions, ids, game, round)
    return calculateSettlement({ players: ids, events, baseScore: game.base_score })
  }

  async function createGame(input) {
    const ids = validateGameInput(input)
    for (const id of ids) {
      const player = await db.get('mahjong_players', id)
      assert(player && player.owner_id === uid, 'PLAYER_NOT_OWNED')
    }
    return db.transaction(async tx => {
      const game = await tx.insert(GAME, {
        ...metadata(), game_mode: input.gameMode, status: 'active',
        base_score: input.baseScore,
        heavenly_excludes_add_ons: input.heavenlyExcludesAddOns === true,
        participant_ids: [uid]
      })
      for (const [seat, playerId] of ids.entries()) {
        await tx.insert(GAME_PLAYER, {
          ...metadata(), _id: gamePlayerId(game._id, playerId),
          game_id: game._id, player_id: playerId, seat,
          initial_score: '0', final_score: '0'
        })
      }
      return game
    })
  }

  async function startRound(input) {
    return db.transaction(async tx => {
      const game = await ownedGame(tx, input?.gameId)
      assert(game.status === 'active', 'GAME_NOT_ACTIVE')
      const ids = await playerIds(tx, game._id)
      validateMissingSuits(ids, input.dealerPlayerId, input.missingSuits)
      if (game.active_round_id) {
        const active = await tx.get(ROUND, game.active_round_id)
        assert(!active || active.status !== 'active', 'ROUND_ALREADY_ACTIVE')
      }
      const round = await tx.insert(ROUND, {
        ...metadata(), game_id: game._id,
        dealer_player_id: input.dealerPlayerId,
        missing_suits: input.missingSuits,
        status: 'active', started_at: now(),
        version: 0, action_sequence: 0
      })
      await tx.update(GAME, game._id, { active_round_id: round._id, updated_at: now() })
      return round
    })
  }

  async function recordAction(input) {
    return db.transaction(async tx => {
      const round = await ownedRound(tx, input?.roundId)
      assert(round.status === 'active', 'ROUND_NOT_ACTIVE')
      assert(Number.isSafeInteger(input.expectedVersion) && input.expectedVersion === round.version,
        'VERSION_CONFLICT')
      assert(['draw', 'discard', 'pung', 'kong', 'win', 'wall_draw'].includes(input.actionType), 'INVALID_ACTION')
      const seat = await tx.get(GAME_PLAYER, gamePlayerId(round.game_id, input.playerId))
      assert(seat, 'UNKNOWN_PLAYER')
      const melds = input.melds ?? input.scoreEvent?.melds ?? []
      if (input.actionType !== 'wall_draw') validateHandSnapshot(input.tiles, input.actionType, melds)
      if (input.tile !== undefined) assert(typeof input.tile === 'string' && /^[1-9][wts]$/.test(input.tile), 'INVALID_TILE')
      const missingSuit = round.missing_suits[input.playerId]
      const exposedMissingSuit = melds.some(meld => meld.tiles.some(tile => tile[1] === missingSuit))
      assert(!exposedMissingSuit, 'MISSING_SUIT_REQUIRED')
      if (input.actionType === 'discard' && input.tiles.some(tile => tile[1] === missingSuit)) {
        assert(input.tile?.[1] === missingSuit, 'MISSING_SUIT_REQUIRED')
      }
      if (['pung', 'kong'].includes(input.actionType)) {
        assert(!input.tiles.some(tile => tile[1] === missingSuit), 'MISSING_SUIT_REQUIRED')
      }
      const game = await ownedGame(tx, round.game_id)
      const ids = await playerIds(tx, round.game_id)
      const priorActions = await scoringActions(tx, round)
      validateScoreEvent(input.actionType, input.playerId, input.scoreEvent, ids, priorActions)
      const candidate = {
        _id: actionId(round._id, round.action_sequence + 1),
        action_type: input.actionType, player_id: input.playerId,
        sequence: round.action_sequence + 1, tiles: input.tiles,
        score_event: input.scoreEvent, is_undone: false
      }
      if (input.actionType === 'win' || input.actionType === 'kong' || input.actionType === 'wall_draw') {
        const events = buildScoringEvents([...priorActions, candidate], ids, game, round)
        calculateSettlement({ players: ids, events, baseScore: game.base_score })
      }
      const isWallDraw = input.actionType === 'wall_draw'
      const key = handId(round._id, input.playerId)
      const previous = isWallDraw ? null : await tx.get(HAND, key)
      const version = round.version + 1
      const sequence = round.action_sequence + 1
      const action = await tx.insert(ACTION, {
        ...metadata(), _id: actionId(round._id, sequence),
        game_id: round.game_id, round_id: round._id,
        sequence, version, action_type: input.actionType,
        player_id: input.playerId, tile: input.tile,
        ...(isWallDraw ? {} : { tiles: input.tiles }),
        ...(melds.length ? { melds } : {}),
        is_undone: false,
        ...(input.scoreEvent ? { score_event: input.scoreEvent } : {}),
        ...(previous ? { previous_tiles: previous.tiles, previous_melds: previous.melds ?? [] } : {})
      })
      if (!isWallDraw) {
        const snapshot = {
          ...metadata(), game_id: round.game_id, round_id: round._id,
          player_id: input.playerId, tiles: input.tiles, melds, version
        }
        if (previous) await tx.update(HAND, key, { tiles: input.tiles, melds, version, updated_at: now() })
        else await tx.insert(HAND, { ...snapshot, _id: key })
      }
      await tx.update(ROUND, round._id, { version, action_sequence: sequence, updated_at: now() })
      return action
    })
  }

  async function undoLastAction(input) {
    return db.transaction(async tx => {
      const round = await ownedRound(tx, input?.roundId)
      assert(round.status === 'active', 'ROUND_NOT_ACTIVE')
      assert(Number.isSafeInteger(input.expectedVersion) && input.expectedVersion === round.version,
        'VERSION_CONFLICT')
      let action
      for (let sequence = round.action_sequence; sequence > 0; sequence--) {
        const candidate = await tx.get(ACTION, actionId(round._id, sequence))
        if (candidate && !candidate.is_undone) { action = candidate; break }
      }
      assert(action, 'NO_ACTION_TO_UNDO')
      const version = round.version + 1
      if (action.action_type !== 'wall_draw') {
        const key = handId(round._id, action.player_id)
        if (!Array.isArray(action.previous_tiles)) await tx.delete(HAND, key)
        else await tx.update(HAND, key, { tiles: action.previous_tiles, melds: action.previous_melds ?? [], version, updated_at: now() })
      }
      const undone = await tx.update(ACTION, action._id, { is_undone: true, updated_at: now() })
      await tx.update(ROUND, round._id, { version, updated_at: now() })
      return { ...undone, roundVersion: version, restoredTiles: action.previous_tiles ?? [], restoredMelds: action.previous_melds ?? [] }
    })
  }

  async function previewSettlement(input) {
    rejectScoreInput(input)
    const round = await ownedRound(db, input?.roundId)
    assert(round.status === 'active', 'ROUND_NOT_ACTIVE')
    const { lines } = await scoreRound(db, round)
    return { round_id: round._id, lines }
  }

  async function confirmSettlement(input) {
    rejectScoreInput(input)
    assert(typeof input?.requestId === 'string' && input.requestId.length > 0, 'INVALID_REQUEST_ID')
    return db.transaction(async tx => {
      const round = await ownedRound(tx, input.roundId)
      if (round.status === 'settled') {
        assert(round.settlement_request_id === input.requestId, 'ROUND_ALREADY_SETTLED')
        return round
      }
      assert(round.status === 'active', 'ROUND_NOT_ACTIVE')
      const { lines } = await scoreRound(tx, round)
      const highest = lines.reduce((best, line) => BigInt(line.finalScore) > best ? BigInt(line.finalScore) : best,
        BigInt(lines[0].finalScore))
      for (const line of lines) {
        const hand = line.winDetails[0] ?? {}
        await tx.insert(SETTLEMENT, {
          ...metadata(), _id: handId(round._id, line.playerId),
          game_id: round.game_id, round_id: round._id,
          player_id: line.playerId,
          win_type: line.selfDraws > 0 ? 'self_draw' : line.wins > 0 ? 'win' : '',
          fan_types: hand.basePattern ? [hand.basePattern] : [],
          base_pattern: hand.basePattern ?? '', root_count: hand.rootCount ?? 0,
          add_on_fan: hand.addOnFan ?? 0,
          total_fan: hand.totalFan ?? '0', multiplier: hand.multiplier ?? '0',
          kong_score: line.kongScore, draw_score: line.drawScore,
          auto_score: line.autoScore,
          final_score: line.finalScore,
          request_id: input.requestId
        })
        const seatId = gamePlayerId(round.game_id, line.playerId)
        const seat = await tx.get(GAME_PLAYER, seatId)
        await tx.update(GAME_PLAYER, seatId, {
          final_score: (BigInt(seat.final_score ?? '0') + BigInt(line.finalScore)).toString(), updated_at: now()
        })
        const id = statsId(line.playerId)
        const previous = await tx.get(STATS, id)
        const next = nextStats(previous, line, highest, now(), uid)
        if (previous) await tx.update(STATS, id, next)
        else await tx.insert(STATS, { ...next, _id: id })
      }
      return tx.update(ROUND, round._id, {
        status: 'settled', settlement_request_id: input.requestId,
        ended_at: now(), updated_at: now()
      })
    })
  }

  async function finishGame(input) {
    return db.transaction(async tx => {
      const game = await ownedGame(tx, input?.gameId)
      if (game.status === 'finished') return game
      if (game.active_round_id) {
        const active = await tx.get(ROUND, game.active_round_id)
        assert(!active || active.status === 'settled', 'ROUND_STILL_ACTIVE')
      }
      return tx.update(GAME, game._id, { status: 'finished', updated_at: now() })
    })
  }

  return { createGame, startRound, recordAction, undoLastAction, previewSettlement, confirmSettlement, finishGame }
}

function createUniCloudDb() {
  const database = uniCloud.database()
  function adapter(handle, root) {
    return {
      async get(name, id) {
        const result = await handle.collection(name).doc(id).get()
        return Array.isArray(result.data) ? result.data[0] ?? null : result.data ?? null
      },
      async find(name, query) {
        // uniCloud transactions only support single-record reads; seat lists are immutable.
        const result = await root.collection(name).where(query).get()
        return result.data
      },
      async insert(name, record) {
        const result = await handle.collection(name).add(record)
        return { ...record, _id: record._id ?? result.id }
      },
      async update(name, id, changes) {
        await handle.collection(name).doc(id).update(changes)
        return this.get(name, id)
      },
      async delete(name, id) { await handle.collection(name).doc(id).remove() },
      async transaction(callback) {
        const tx = await root.startTransaction()
        try {
          const result = await callback(adapter(tx, root))
          await tx.commit()
          return result
        } catch (error) {
          await tx.rollback()
          throw error
        }
      }
    }
  }
  return adapter(database, database)
}

const commands = ['createGame', 'startRound', 'recordAction', 'undoLastAction', 'previewSettlement', 'confirmSettlement', 'finishGame']
function identityError(errCode, errMsg, code = errCode) {
  return Object.assign(gameError(code, errMsg), { errCode, errMsg })
}

const cloudObject = {
  async _before() {
    // Request identity must always come from Uni-ID, never previous context or client input.
    delete this.uid
    delete this.newToken
    const token = this.getUniIdToken()
    if (typeof token !== 'string' || !token.trim()) {
      throw identityError('uni-id-token-not-exist', '请先登录', 'UNAUTHORIZED')
    }
    const uniIdCommon = require('uni-id-common')
    const result = await uniIdCommon.createInstance({ clientInfo: this.getClientInfo() }).checkToken(token)
    if (result?.errCode) {
      throw identityError(result.errCode, result.errMsg || result.message || '登录状态无效，请重新登录')
    }
    if (typeof result?.uid !== 'string' || !result.uid.trim()) {
      throw identityError('uni-id-check-token-failed', '登录状态无效，请重新登录', 'UNAUTHORIZED')
    }
    const cloudDb = uniCloud.database()
    const [inviteResult, userResult] = await Promise.all([
      cloudDb.collection('mahjong_invites').doc(result.uid).get(),
      cloudDb.collection('uni-id-users').doc(result.uid).get(),
    ])
    const invite = Array.isArray(inviteResult?.data) ? inviteResult.data[0] : inviteResult?.data
    const user = Array.isArray(userResult?.data) ? userResult.data[0] : userResult?.data
    if (!user || user.status !== 0 || (invite && invite.enabled !== true)) {
      throw identityError('INVITE_ACCESS_REVOKED', '邀请码已停用或账号不可用', 'UNAUTHORIZED')
    }
    this.uid = result.uid
    if (typeof result.token === 'string' && result.token && Number.isFinite(result.tokenExpired)) {
      this.newToken = { token: result.token, tokenExpired: result.tokenExpired }
    }
  },
  _after(error, result) {
    if (error) {
      if (error.errCode) {
        return { errCode: error.errCode, errMsg: error.errMsg || error.message, code: error.code || error.errCode }
      }
      throw error
    }
    // The uniCloud SDK persists this response field automatically when a token is renewed.
    return this.newToken ? { ...result, newToken: this.newToken } : result
  }
}
for (const command of commands) {
  cloudObject[command] = async function (input) {
    try {
      const data = await createGameService({ db: createUniCloudDb(), uid: this.uid })[command](input)
      return { ok: true, data }
    } catch (error) {
      if (error.code && error.message) throw error
      throw gameError('INTERNAL_ERROR', error.message)
    }
  }
}

module.exports = cloudObject
Object.defineProperty(module.exports, 'createGameService', { value: createGameService })
