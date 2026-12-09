import { expect, it, vi } from 'vitest'
import { createSettlementStore } from '../../src/features/games/settlement-store.js'

it('confirms server-calculated scores without submitting score lines', async () => {
  const api = {
    previewSettlement: vi.fn().mockResolvedValue({ lines: [
      { playerId: 'a', autoScore: '18', finalScore: '18' },
      { playerId: 'b', autoScore: '-6', finalScore: '-6' },
      { playerId: 'c', autoScore: '-6', finalScore: '-6' },
      { playerId: 'd', autoScore: '-6', finalScore: '-6' },
    ] }),
    confirmSettlement: vi.fn().mockResolvedValue({ status: 'settled' }),
  }
  const store = createSettlementStore(api, { makeRequestId: () => 'req-1' })
  await store.preview('r1')
  await store.confirm()
  expect(api.confirmSettlement).toHaveBeenCalledWith({ roundId: 'r1', requestId: 'req-1' })
})
