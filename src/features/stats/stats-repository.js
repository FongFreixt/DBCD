import { mapStats, mapTrend } from './stats-mappers.js'

export function makeStatsRepository({ db, getUserId }) {
  function ownerId() {
    const id = getUserId()
    if (!id) throw Object.assign(new Error('请先登录'), { code: 'AUTH_REQUIRED' })
    return id
  }
  async function rows(collection, filter, order) {
    const buildQuery = () => {
      let query = db.collection(collection).where(filter)
      if (order) query = query.orderBy(order[0], order[1])
      return query
    }
    const probe = buildQuery()
    // uniCloud clientDB defaults to 20 rows when limit() is omitted; paginate when supported.
    if (typeof probe.skip === 'function' && typeof probe.limit === 'function') {
      const pageSize = 500
      const all = []
      for (let offset = 0; offset < 2000; offset += pageSize) {
        const { data = [] } = await buildQuery().skip(offset).limit(pageSize).get()
        all.push(...data)
        if (data.length < pageSize) break
      }
      return all
    }
    const { data = [] } = await (typeof probe.limit === 'function' ? probe.limit(500) : probe).get()
    return data
  }
  async function ownedGame(gameId, owner_id) {
    if (!gameId) throw Object.assign(new Error('牌局不存在'), { code: 'GAME_NOT_FOUND' })
    const [game] = await rows('mahjong_games', { _id: gameId, owner_id })
    if (!game || game.owner_id !== owner_id) {
      throw Object.assign(new Error('牌局不存在'), { code: 'GAME_NOT_FOUND' })
    }
    return game
  }
  async function gamePlayers(gameId, owner_id, viewerId) {
    const [seats, names] = await Promise.all([
      rows('mahjong_game_players', { game_id: gameId, owner_id }),
      owner_id === viewerId ? rows('mahjong_players', { owner_id }) : Promise.resolve([]),
    ])
    const nameById = new Map(names.map(player => [player._id, player.nickname]))
    return seats.sort((a, b) => Number(a.seat) - Number(b.seat))
      .map(seat => ({ ...seat, nickname: nameById.get(seat.player_id) || seat.player_id }))
  }
  return {
    async forCurrentUser() {
      const owner_id = ownerId()
      const [stats, players] = await Promise.all([
        rows('mahjong_player_stats', { owner_id }), rows('mahjong_players', { owner_id }),
      ])
      const nameById = new Map(players.map(player => [player._id, player.nickname]))
      return stats.map(doc => ({ ...mapStats(doc), nickname: nameById.get(doc.player_id) || doc.player_id }))
    },
    async comparePlayers(gameId) {
      const owner_id = ownerId()
      const game = await ownedGame(gameId, owner_id)
      return gamePlayers(gameId, game.owner_id, owner_id)
    },
    async trend(playerId) {
      const owner_id = ownerId()
      if (!playerId) return []
      const { data = [] } = await db.collection('mahjong_settlements')
        .where({ owner_id, player_id: playerId }).orderBy('created_at', 'desc').limit(30).get()
      return mapTrend(data)
    },
    async listGames() {
      const owner_id = ownerId()
      return (await rows('mahjong_games', { owner_id }, ['created_at', 'desc']))
        .sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0))
    },
    async gameDetail(gameId) {
      const owner_id = ownerId()
      const game = await ownedGame(gameId, owner_id)
      const [players, rounds, actions, settlements] = await Promise.all([
        gamePlayers(gameId, game.owner_id, owner_id), rows('mahjong_rounds', { game_id: gameId, owner_id: game.owner_id }),
        rows('mahjong_actions', { game_id: gameId, owner_id: game.owner_id }),
        rows('mahjong_settlements', { game_id: gameId, owner_id: game.owner_id }),
      ])
      const nameById = new Map(players.map(player => [player.player_id, player.nickname]))
      return { game, players, rounds: rounds
        .sort((a, b) => Number(a.started_at || 0) - Number(b.started_at || 0))
        .map(round => ({ ...round,
          actions: actions.filter(action => action.round_id === round._id)
            .sort((a, b) => Number(a.sequence) - Number(b.sequence))
            .map(action => ({ ...action, playerName: nameById.get(action.player_id) || action.player_id })),
          settlements: settlements.filter(line => line.round_id === round._id)
            .map(line => ({ ...line, playerName: nameById.get(line.player_id) || line.player_id })),
        })) }
    },
  }
}
