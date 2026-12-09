import { describe, expect, it, vi } from 'vitest'
import { makeStatsRepository } from '../../src/features/stats/stats-repository.js'

function makeDb(rows) {
  const calls = []
  const db = {
    collection(name) {
      const query = {
        where(filter) { this.filter = filter; return this },
        orderBy(field, direction) { this.order = [field, direction]; return this },
        limit(count) { this.count = count; return this },
        async get() {
          calls.push({ name, filter: this.filter, order: this.order, count: this.count })
          return { data: (rows[name] || []).filter(row => Object.entries(this.filter || {}).every(([key, value]) =>
            Array.isArray(row[key]) ? row[key].includes(value) : row[key] === value)) }
        },
      }
      return query
    },
  }
  return { db, calls }
}

describe('owner-scoped statistics and history repository', () => {
  it('requires login before any database read', async () => {
    const { db, calls } = makeDb({})
    const repository = makeStatsRepository({ db, getUserId: () => '' })
    await expect(repository.forCurrentUser()).rejects.toMatchObject({ code: 'AUTH_REQUIRED' })
    await expect(repository.listGames()).rejects.toMatchObject({ code: 'AUTH_REQUIRED' })
    expect(calls).toEqual([])
  })

  it('loads owner stats with names and the last thirty settlements for a player', async () => {
    const { db, calls } = makeDb({
      mahjong_player_stats: [{ owner_id: 'u1', player_id: 'p1', total_rounds: 1, total_score: '8' }],
      mahjong_players: [{ owner_id: 'u1', _id: 'p1', nickname: '甲' }],
      mahjong_settlements: [{ owner_id: 'u1', player_id: 'p1', final_score: '8', round_id: 'r1' }],
    })
    const repository = makeStatsRepository({ db, getUserId: () => 'u1' })
    await expect(repository.forCurrentUser()).resolves.toMatchObject([{ nickname: '甲', rounds: 1 }])
    await expect(repository.trend('p1')).resolves.toMatchObject([{ score: '8' }])
    expect(calls.find(call => call.name === 'mahjong_settlements')).toMatchObject({
      filter: { owner_id: 'u1', player_id: 'p1' }, order: ['created_at', 'desc'], count: 30,
    })
  })

  it('lists only owned games newest first and rejects foreign detail before joining records', async () => {
    const { db, calls } = makeDb({ mahjong_games: [
      { _id: 'g1', owner_id: 'u1', created_at: 1 },
      { _id: 'g2', owner_id: 'u1', created_at: 2 },
      { _id: 'foreign', owner_id: 'u2', created_at: 3 },
    ] })
    const repository = makeStatsRepository({ db, getUserId: () => 'u1' })
    await expect(repository.listGames()).resolves.toMatchObject([{ _id: 'g2' }, { _id: 'g1' }])
    await expect(repository.gameDetail('foreign')).rejects.toMatchObject({ code: 'GAME_NOT_FOUND' })
    expect(calls.filter(call => call.name !== 'mahjong_games')).toEqual([])
  })

  it('joins players, rounds, actions and settlements in seat and sequence order', async () => {
    const { db, calls } = makeDb({
      mahjong_games: [{ _id: 'g1', owner_id: 'u1' }],
      mahjong_game_players: [{ game_id: 'g1', owner_id: 'u1', player_id: 'p2', seat: 2, final_score: '-9007199254740993' },
        { game_id: 'g1', owner_id: 'u1', player_id: 'p1', seat: 1, final_score: '9007199254740993' }],
      mahjong_players: [{ _id: 'p1', owner_id: 'u1', nickname: '甲' }, { _id: 'p2', owner_id: 'u1', nickname: '乙' }],
      mahjong_rounds: [{ _id: 'r2', game_id: 'g1', owner_id: 'u1', started_at: 20 },
        { _id: 'r1', game_id: 'g1', owner_id: 'u1', started_at: 10 }],
      mahjong_actions: [{ game_id: 'g1', owner_id: 'u1', round_id: 'r1', sequence: 2 },
        { game_id: 'g1', owner_id: 'u1', round_id: 'r1', sequence: 1 }],
      mahjong_settlements: [{ game_id: 'g1', owner_id: 'u1', round_id: 'r1', player_id: 'p1', final_score: '9007199254740993' }],
    })
    const detail = await makeStatsRepository({ db, getUserId: () => 'u1' }).gameDetail('g1')
    expect(detail.players.map(player => player.nickname)).toEqual(['甲', '乙'])
    expect(detail.players[0].final_score).toBe('9007199254740993')
    expect(detail.rounds.map(round => round._id)).toEqual(['r1', 'r2'])
    expect(detail.rounds[0].actions.map(action => action.sequence)).toEqual([1, 2])
    expect(detail.rounds[0].settlements[0].playerName).toBe('甲')
    expect(calls.filter(call => ['mahjong_actions', 'mahjong_settlements'].includes(call.name)).every(call =>
      call.filter.owner_id === 'u1' && call.filter.game_id === 'g1')).toBe(true)
  })

  it('does not expose another owner’s participating game through ClientDB', async () => {
    const { db, calls } = makeDb({
      mahjong_games: [{ _id: 'guest', owner_id: 'u2', participant_ids: ['u1'], created_at: 2 },
        { _id: 'own', owner_id: 'u1', participant_ids: ['u1'], created_at: 1 }],
      mahjong_game_players: [{ game_id: 'guest', owner_id: 'u2', player_id: 'p1', seat: 0 }],
      mahjong_rounds: [], mahjong_actions: [], mahjong_settlements: [],
    })
    const repository = makeStatsRepository({ db, getUserId: () => 'u1' })
    await expect(repository.listGames()).resolves.toMatchObject([{ _id: 'own' }])
    await expect(repository.gameDetail('guest')).rejects.toMatchObject({ code: 'GAME_NOT_FOUND' })
    expect(calls.filter(call => call.name === 'mahjong_players')).toEqual([])
    expect(calls.filter(call => call.name === 'mahjong_actions')).toEqual([])
  })
})
