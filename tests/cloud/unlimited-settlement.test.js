import { describe, expect, it } from 'vitest'
import { createMemoryDb } from '../helpers/memory-db.js'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { createGameService } = require('../../uniCloud-alipay/cloudfunctions/mahjong-game/index.obj.js')
const ids = ['a', 'b', 'c', 'd']
const missingSuits = { a: 's', b: 'w', c: 's', d: 't' }
const winningHand = ['1w','2w','3w','4w','5w','6w','7w','8w','9w','1t','2t','3t','5t','5t']

async function startGame() {
  const db = createMemoryDb()
  for (const _id of ids) await db.insert('mahjong_players', { _id, owner_id: 'u1' })
  const service = createGameService({ db, uid: 'u1' })
  const game = await service.createGame({ playerIds: ids, gameMode: 'bloody_battle', baseScore: 6, heavenlyExcludesAddOns: false })
  const round = await service.startRound({ gameId: game._id, dealerPlayerId: 'b', missingSuits })
  return { db, service, game, round }
}

describe('server-derived unlimited settlement', () => {
  it('derives the win fan from the recorded winning hand and uses no fan cap', async () => {
    const { service, round } = await startGame()
    await service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'win',
      tiles: winningHand, scoreEvent: { type: 'self_draw', melds: [] }, expectedVersion: 0 })
    const preview = await service.previewSettlement({ roundId: round._id })
    expect(preview.lines.map(line => line.autoScore)).toEqual(['18', '-6', '-6', '-6'])
  })

  it('rejects client-authored fan totals and transfer amounts', async () => {
    const { service, round } = await startGame()
    await expect(service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'win',
      tiles: winningHand, scoreEvent: { type: 'self_draw', fan: 8, melds: [] }, expectedVersion: 0 }))
      .rejects.toMatchObject({ code: 'INVALID_SCORE_EVENT' })
    await expect(service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'kong',
      tiles: winningHand.slice(0, 13), scoreEvent: { type: 'kong', transfers: [{ playerId: 'a', amount: 99 }] }, expectedVersion: 0 }))
      .rejects.toMatchObject({ code: 'INVALID_SCORE_EVENT' })
  })

  it('derives concealed kong payments from active players', async () => {
    const { service, round } = await startGame()
    await service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'kong',
      tiles: winningHand.slice(0, 13), scoreEvent: { type: 'kong', kind: 'concealed', melds: [] }, expectedVersion: 0 })
    const preview = await service.previewSettlement({ roundId: round._id })
    expect(preview.lines.map(line => line.autoScore)).toEqual(['18', '-6', '-6', '-6'])
  })
})
