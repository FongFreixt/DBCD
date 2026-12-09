import { describe, expect, it, vi } from 'vitest'
import { makePlayerRepository } from '../../src/features/players/player-repository.js'

function makeDb() {
  const query = {
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    get: vi.fn().mockResolvedValue({ data: [{ _id: 'p1', nickname: '小明' }] }),
    add: vi.fn().mockResolvedValue({ id: 'p2' }),
  }
  return { collection: vi.fn(() => query), query }
}

describe('owner-scoped player repository', () => {
  it('lists only the current owner players in recent-first order', async () => {
    const db = makeDb()
    const repository = makePlayerRepository({ db, getUserId: () => 'u1', requireAuth: vi.fn() })
    await expect(repository.list()).resolves.toEqual([{ _id: 'p1', nickname: '小明' }])
    expect(db.collection).toHaveBeenCalledWith('mahjong_players')
    expect(db.query.where).toHaveBeenCalledWith({ owner_id: 'u1' })
    expect(db.query.orderBy).toHaveBeenCalledWith('created_at', 'desc')
  })

  it('trims player names and rejects blank names before inserting', async () => {
    const db = makeDb()
    const repository = makePlayerRepository({ db, getUserId: () => 'u1', requireAuth: vi.fn() })
    await expect(repository.create({ nickname: '  小红  ', avatarUrl: '' })).resolves.toMatchObject({ _id: 'p2' })
    expect(db.query.add).toHaveBeenCalledWith({ owner_id: 'u1', nickname: '小红', avatar_url: '' })
    await expect(repository.create({ nickname: '   ' })).rejects.toMatchObject({ code: 'INVALID_PLAYER_NAME' })
  })
})
