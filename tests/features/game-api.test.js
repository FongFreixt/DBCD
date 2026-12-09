import { describe, expect, it, vi } from 'vitest'
import { makeGameApi } from '../../src/features/games/game-api.js'

describe('game API adapter', () => {
  it('always creates bloody-battle games without a fan cap', async () => {
    const cloud = { createGame: vi.fn().mockResolvedValue({ ok: true, data: { _id: 'g1' } }) }
    const api = makeGameApi(cloud)
    await expect(api.createGame({ playerIds: ['a','b','c','d'], baseScore: 6, heavenlyExcludesAddOns: false }))
      .resolves.toEqual({ _id: 'g1' })
    expect(cloud.createGame).toHaveBeenCalledWith({
      playerIds: ['a','b','c','d'], baseScore: 6, heavenlyExcludesAddOns: false, gameMode: 'bloody_battle',
    })
    expect(cloud.createGame.mock.calls[0][0]).not.toHaveProperty('maxFan')
  })

  it('passes wall-draw facts and does not expose score-line write methods', async () => {
    const cloud = {
      createGame: vi.fn(),
      recordAction: vi.fn().mockResolvedValue({ ok: true, data: { sequence: 1 } }),
    }
    const api = makeGameApi(cloud)
    await expect(api.recordAction({ roundId: 'r1', actionType: 'wall_draw', scoreEvent: { type: 'wall_draw', players: [] } }))
      .resolves.toEqual({ sequence: 1 })
    expect(cloud.recordAction).toHaveBeenCalledWith(expect.objectContaining({ actionType: 'wall_draw' }))
    expect(api).not.toHaveProperty('setAdjustment')
  })

  it('throws on returned cloud error envelopes instead of resolving them as data', async () => {
    const cloud = {
      createGame: vi.fn().mockResolvedValue({ errCode: 'uni-id-token-expired', errMsg: '登录已过期' }),
    }
    const api = makeGameApi(cloud)
    await expect(api.createGame({ playerIds: ['a','b','c','d'], baseScore: 6 }))
      .rejects.toMatchObject({ code: 'uni-id-token-expired', errCode: 'uni-id-token-expired' })
  })
})
