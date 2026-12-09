import { describe, expect, it, vi } from 'vitest'
import { createTableStore } from '../../src/features/games/table-store.js'

describe('table store', () => {
  it('keeps failed actions queued and only advances snapshot on cloud confirmation', async () => {
    const api = { recordAction: vi.fn().mockRejectedValueOnce({ code: 'NETWORK_ERROR' }).mockResolvedValueOnce({ sequence: 1 }) }
    const store = createTableStore(api)
    store.load({ gameId: 'g1', roundId: 'r1', activePlayerId: 'p1' })
    await expect(store.recordAction({ type: 'discard', tile: '9t' })).rejects.toBeTruthy()
    expect(store.state.pendingActions).toEqual([{ type: 'discard', tile: '9t' }])
    expect(store.state.sequence).toBe(0)
    await store.retryPendingAction()
    expect(store.state.pendingActions).toEqual([])
    expect(store.state.sequence).toBe(1)
  })

  it('ranks local recommendations from the current hand and missing suit', () => {
    const store = createTableStore({ recordAction: vi.fn() })
    store.state.hand = ['1w','2w','3w','4w','5w','6w','7w','8w','9w','4s','5s','6s','8t','9t']
    store.setMissingSuit('t')
    expect(store.recommendations[0].tile.endsWith('t')).toBe(true)
    expect(store.recommendations.length).toBeLessThanOrEqual(3)
  })

  it('sends cloud version, actor, tile snapshot and records confirmed server version', async () => {
    const api = { recordAction: vi.fn().mockResolvedValue({ sequence: 1, version: 4 }) }
    const store = createTableStore(api)
    store.load({ gameId: 'g1', roundId: 'r1', playerIds: ['p1'], activePlayerId: 'p1', version: 3, hand: ['1w'] })
    await store.recordAction({ type: 'draw', tile: '2w' })
    expect(api.recordAction).toHaveBeenCalledWith(expect.objectContaining({
      gameId: 'g1', roundId: 'r1', playerId: 'p1', expectedVersion: 3,
      actionType: 'draw', tiles: ['1w', '2w'],
    }))
    expect(api.recordAction.mock.calls[0][0]).not.toHaveProperty('expectedSequence')
    expect(store.state.version).toBe(4)
  })

  it('adds actions to the log only after cloud confirmation', async () => {
    const api = { recordAction: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ _id: 'a1', sequence: 1, version: 1 }) }
    const store = createTableStore(api)
    store.load({ gameId: 'g1', roundId: 'r1', activePlayerId: 'p1', hand: ['1w'] })
    await expect(store.recordAction({ type: 'discard', tile: '1w' })).rejects.toThrow('offline')
    expect(store.state.actionLog).toEqual([])
    await store.retryPendingAction()
    expect(store.state.actionLog).toEqual([{ _id: 'a1', sequence: 1, version: 1 }])
  })

  it('uses the round version returned by undo rather than the old action version', async () => {
    const api = { undoLastAction: vi.fn().mockResolvedValue({ _id: 'a1', version: 1, roundVersion: 2, previous_tiles: ['1w'], restoredTiles: ['1w'], restoredMelds: [], is_undone: true }) }
    const store = createTableStore(api)
    store.load({ gameId: 'g1', roundId: 'r1', version: 1, hand: [], actionLog: [{ _id: 'a1', sequence: 1, is_undone: false }] })
    await store.undo()
    expect(store.state.version).toBe(2)
    expect(store.state.actionLog[0].is_undone).toBe(true)
  })

  it('submits exposed meld snapshots and keeps the meld count for recommendations', async () => {
    const api = { recordAction: vi.fn().mockResolvedValue({ sequence: 1, version: 1 }) }
    const store = createTableStore(api)
    const melds = [{ type: 'pung', tiles: ['1w','1w','1w'] }]
    const hand = ['1t','2t','3t','4t','5t','6t','7t','8t','9t','5w','5w']
    store.load({ gameId: 'g1', roundId: 'r1', activePlayerId: 'p1' })
    await store.recordAction({ type: 'draw', tiles: hand, melds })
    expect(api.recordAction).toHaveBeenCalledWith(expect.objectContaining({ tiles: hand, melds }))
    expect(store.state.meldCount).toBe(1)
  })

  it('does not allow adding a fifth physical copy of a tile', () => {
    const store = createTableStore({ recordAction: vi.fn() })
    expect([1, 2, 3, 4].map(() => store.addTile('7w'))).toEqual([true, true, true, true])
    expect(store.addTile('7w')).toBe(false)
    expect(store.state.hand).toHaveLength(4)
  })

  it('removes a reverted discard from visible-tile counts on undo', async () => {
    const api = { undoLastAction: vi.fn().mockResolvedValue({ _id: 'a2', action_type: 'discard', tile: '3w', roundVersion: 2, sequence: 2, restoredTiles: ['3w'], restoredMelds: [], is_undone: true }) }
    const store = createTableStore(api)
    store.load({ gameId: 'g1', roundId: 'r1', version: 1, visibleTiles: ['3w'], actionLog: [{ _id: 'a2', action_type: 'discard', tile: '3w', is_undone: false }] })
    await store.undo()
    expect(store.state.visibleTiles).toEqual([])
  })
})
