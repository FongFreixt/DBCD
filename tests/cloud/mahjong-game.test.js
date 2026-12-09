import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { createMemoryDb } from '../helpers/memory-db.js'
import { calculateSettlement as calculateDomain } from '../../src/domain/mahjong/scoring.js'

const require = createRequire(import.meta.url)
const cloudObject = require('../../uniCloud-alipay/cloudfunctions/mahjong-game/index.obj.js')
const { calculateSettlement: calculateCloud } = require('../../uniCloud-alipay/cloudfunctions/mahjong-game/scoring.js')
const { createGameService } = cloudObject
const ids = ['a', 'b', 'c', 'd']
const missingSuits = { a: 's', b: 'w', c: 's', d: 't' }
const winningHand = ['1w','2w','3w','4w','5w','6w','7w','8w','9w','1t','2t','3t','5t','5t']
const thirteen = winningHand.slice(0, 13)

async function setup() {
  const db = createMemoryDb()
  for (const _id of ids) await db.insert('mahjong_players', { _id, owner_id: 'u1', nickname: _id })
  const service = createGameService({ db, uid: 'u1', now: () => 1000 })
  return { db, service }
}

async function gameAndRound(baseScore = 1, roundMissingSuits = missingSuits) {
  const context = await setup()
  const game = await context.service.createGame({ playerIds: ids, gameMode: 'bloody_battle', baseScore,
    heavenlyExcludesAddOns: false })
  const round = await context.service.startRound({ gameId: game._id, dealerPlayerId: 'b', missingSuits: roundMissingSuits })
  return { ...context, game, round }
}

describe('mahjong-game cloud service with unlimited scoring', () => {
  it('keeps deployable BigInt scoring aligned with the domain scorer', () => {
    const cases = [
      [],
      [{ type: 'self_draw', winnerId: 'a', totalFan: 80, activePlayerIds: ids }],
      [{ type: 'discard_win', winnerId: 'b', loserId: 'c', totalFan: 4 }],
      [{ type: 'kong', kongId: 'k1', kind: 'concealed', actorId: 'a', activePlayerIds: ids },
        { type: 'kong_discard', kongId: 'k1', winnerId: 'b', totalFan: 2 }],
    ]
    for (const events of cases) {
      const input = { players: ids, events, baseScore: '6' }
      expect(calculateCloud(input)).toEqual(calculateDomain(input))
    }
  })

  it('creates four distinct seats and requires four owned players', async () => {
    const { db, service } = await setup()
    await expect(service.createGame({ playerIds: ids.slice(0, 3), gameMode: 'bloody_battle', baseScore: 1 }))
      .rejects.toMatchObject({ code: 'FOUR_PLAYERS_REQUIRED' })
    const game = await service.createGame({ playerIds: ids, gameMode: 'bloody_battle', baseScore: 6 })
    expect(game).toMatchObject({ game_mode: 'bloody_battle', base_score: 6, heavenly_excludes_add_ons: false })
    expect(await db.find('mahjong_game_players', { game_id: game._id })).toHaveLength(4)
  })

  it('requires complete missing-suit choices and one active round per game', async () => {
    const { service, game } = await gameAndRound()
    await expect(service.startRound({ gameId: game._id, dealerPlayerId: 'a', missingSuits: missingSuits }))
      .rejects.toMatchObject({ code: 'ROUND_ALREADY_ACTIVE' })
    const { service: fresh, game: freshGame } = await gameAndRound()
    await expect(fresh.startRound({ gameId: freshGame._id, dealerPlayerId: 'a', missingSuits: { a: 't' } }))
      .rejects.toMatchObject({ code: 'INVALID_MISSING_SUITS' })
  })

  it('records snapshots, rejects stale actions, and restores the hand on undo', async () => {
    const { db, service, round } = await gameAndRound()
    await expect(service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'draw',
      tiles: thirteen, expectedVersion: 0 })).rejects.toMatchObject({ code: 'INVALID_HAND' })
    const draw = await service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'draw',
      tile: '5t', tiles: winningHand, expectedVersion: 0 })
    expect(draw).toMatchObject({ sequence: 1, version: 1, action_type: 'draw' })
    await expect(service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'discard',
      tile: '5t', tiles: thirteen, expectedVersion: 0 })).rejects.toMatchObject({ code: 'VERSION_CONFLICT' })
    const undo = await service.undoLastAction({ roundId: round._id, expectedVersion: 1 })
    expect(undo).toMatchObject({ roundVersion: 2 })
    expect((await db.find('mahjong_hands', { round_id: round._id, player_id: 'a' }))).toHaveLength(0)
  })

  it('validates reduced concealed hand sizes against recorded exposed melds', async () => {
    const { db, service, round } = await gameAndRound()
    const melds = [{ type: 'pung', tiles: ['1w', '1w', '1w'] }]
    const hand = ['1t','2t','3t','4t','5t','6t','7t','8t','9t','5w','5w']
    const action = await service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'draw',
      tile: '5w', tiles: hand, melds, expectedVersion: 0 })
    expect(action.melds).toEqual(melds)
    expect((await db.get('mahjong_hands', `${round._id}_a`)).tiles).toEqual(hand)
    const undone = await service.undoLastAction({ roundId: round._id, expectedVersion: 1 })
    expect(undone.restoredMelds).toEqual([])
    expect(await db.get('mahjong_hands', `${round._id}_a`)).toBeNull()
  })

  it('requires discarding the declared missing suit before another suit', async () => {
    const { service, round } = await gameAndRound()
    const handWithMissingSuit = [...thirteen.slice(0, 12), '1s']
    await expect(service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'discard',
      tile: '1t', tiles: handWithMissingSuit, expectedVersion: 0 }))
      .rejects.toMatchObject({ code: 'MISSING_SUIT_REQUIRED' })
    await expect(service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'discard',
      tile: '1s', tiles: thirteen, expectedVersion: 0 })).resolves.toMatchObject({ sequence: 1 })
  })

  it('classifies a reduced winning hand together with its exposed pung', async () => {
    const { service, round } = await gameAndRound(6)
    const melds = [{ type: 'pung', tiles: ['1w', '1w', '1w'] }]
    const hand = ['1t','2t','3t','4t','5t','6t','7t','8t','9t','5w','5w']
    await service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'win', tiles: hand,
      melds, scoreEvent: { type: 'self_draw', melds }, expectedVersion: 0 })
    const preview = await service.previewSettlement({ roundId: round._id })
    expect(preview.lines.map(line => line.autoScore)).toEqual(['18', '-6', '-6', '-6'])
  })

  it('derives winner fan from the recorded hand and stores exact decimal scores', async () => {
    const { db, service, game, round } = await gameAndRound(6)
    await service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'win',
      tiles: winningHand, scoreEvent: { type: 'self_draw', melds: [] }, expectedVersion: 0 })
    const preview = await service.previewSettlement({ roundId: round._id })
    expect(preview.lines.map(line => line.autoScore)).toEqual(['18', '-6', '-6', '-6'])
    const settled = await service.confirmSettlement({ roundId: round._id, requestId: 'r1' })
    expect(settled.status).toBe('settled')
    const rows = await db.find('mahjong_settlements', { round_id: round._id })
    expect(rows.map(line => line.auto_score)).toEqual(['18', '-6', '-6', '-6'])
    expect(rows.find(line => line.player_id === 'a')).toMatchObject({
      base_pattern: 'plain', root_count: 0, add_on_fan: 0, total_fan: '1', multiplier: '1',
      kong_score: '0', draw_score: '0',
    })
    expect((await db.find('mahjong_game_players', { game_id: game._id, player_id: 'a' }))[0].final_score).toBe('18')
    expect((await db.find('mahjong_player_stats', { player_id: 'a' }))[0].total_score).toBe('18')
    expect(await service.confirmSettlement({ roundId: round._id, requestId: 'r1' })).toMatchObject({ status: 'settled' })
    await expect(service.confirmSettlement({ roundId: round._id, requestId: 'r2' }))
      .rejects.toMatchObject({ code: 'ROUND_ALREADY_SETTLED' })
  })

  it('rejects client fan totals, transfers, score lines, and adjustments', async () => {
    const { db, service, round } = await gameAndRound()
    await expect(service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'win',
      tiles: winningHand, scoreEvent: { type: 'self_draw', fan: 8, melds: [] }, expectedVersion: 0 }))
      .rejects.toMatchObject({ code: 'INVALID_SCORE_EVENT' })
    await expect(service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'kong',
      tiles: thirteen, scoreEvent: { type: 'kong', transfers: [{ playerId: 'a', amount: 99 }] }, expectedVersion: 0 }))
      .rejects.toMatchObject({ code: 'INVALID_SCORE_EVENT' })
    await expect(service.previewSettlement({ roundId: round._id, adjustments: { a: 1 } }))
      .rejects.toMatchObject({ code: 'UNTRUSTED_SCORE_INPUT' })
    expect(await db.find('mahjong_settlements', { round_id: round._id })).toHaveLength(0)
  })

  it('derives point-kong amounts and redirects them on kong-discard', async () => {
    const { service, round } = await gameAndRound(1, { ...missingSuits, b: 's' })
    await service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'discard', tile: '1t',
      tiles: thirteen, expectedVersion: 0 })
    await service.recordAction({ roundId: round._id, playerId: 'b', actionType: 'kong',
      tiles: thirteen, scoreEvent: { type: 'kong', kind: 'point', melds: [] }, expectedVersion: 1 })
    await service.recordAction({ roundId: round._id, playerId: 'b', actionType: 'draw', tile: '5t',
      tiles: winningHand, expectedVersion: 2 })
    await service.recordAction({ roundId: round._id, playerId: 'b', actionType: 'discard', tile: '5t',
      tiles: thirteen, expectedVersion: 3 })
    await service.recordAction({ roundId: round._id, playerId: 'c', actionType: 'win',
      tiles: winningHand, scoreEvent: { type: 'kong_discard', melds: [] }, expectedVersion: 4 })
    const preview = await service.previewSettlement({ roundId: round._id })
    expect(preview.lines.map(line => line.autoScore)).toEqual(['-1', '-2', '3', '0'])
  })

  it('pays a full kong amount separately to each winner on a multi-win kong discard', async () => {
    const { service, round } = await gameAndRound(6, { ...missingSuits, b: 's' })
    await service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'discard', tile: '1t',
      tiles: thirteen, expectedVersion: 0 })
    await service.recordAction({ roundId: round._id, playerId: 'b', actionType: 'kong',
      tiles: thirteen, scoreEvent: { type: 'kong', kind: 'point', melds: [] }, expectedVersion: 1 })
    await service.recordAction({ roundId: round._id, playerId: 'b', actionType: 'draw', tile: '5t',
      tiles: winningHand, expectedVersion: 2 })
    await service.recordAction({ roundId: round._id, playerId: 'b', actionType: 'discard', tile: '5t',
      tiles: thirteen, expectedVersion: 3 })
    for (const [index, playerId] of ['a', 'c'].entries()) {
      await service.recordAction({ roundId: round._id, playerId, actionType: 'win',
        tiles: winningHand, scoreEvent: { type: 'kong_discard', melds: [] }, expectedVersion: 4 + index })
    }
    const preview = await service.previewSettlement({ roundId: round._id })
    expect(preview.lines.map(line => line.autoScore)).toEqual(['12', '-30', '18', '0'])
  })

  it('cancels robbed added-kong income, preserves hands on wall_draw, and supports finishGame', async () => {
    const { db, service, game, round } = await gameAndRound(6, { ...missingSuits, b: 's' })
    await service.recordAction({ roundId: round._id, playerId: 'b', actionType: 'kong',
      tiles: thirteen, scoreEvent: { type: 'kong', kind: 'added', melds: [] }, expectedVersion: 0 })
    await service.recordAction({ roundId: round._id, playerId: 'c', actionType: 'win',
      tiles: winningHand, scoreEvent: { type: 'rob_kong', melds: [] }, expectedVersion: 1 })
    const preview = await service.previewSettlement({ roundId: round._id })
    expect(preview.lines.map(line => line.autoScore)).toEqual(['0', '-12', '12', '0'])
    expect(preview.lines.map(line => line.kongScore)).toEqual(['0', '0', '0', '0'])

    const readyHand = ['1w','2w','3w','4w','5w','6w','7w','8w','9w','1t','2t','3t','5t']
    const beforeHand = await db.get('mahjong_hands', `${round._id}_b`)
    await service.recordAction({ roundId: round._id, playerId: 'b', actionType: 'wall_draw',
      scoreEvent: { type: 'wall_draw', players: ids.map(playerId => ({ playerId, hand: readyHand, melds: [], missingSuit: 's' })) },
      expectedVersion: 2 })
    expect(await db.get('mahjong_hands', `${round._id}_b`)).toEqual(beforeHand)

    await expect(service.finishGame({ gameId: game._id })).rejects.toMatchObject({ code: 'ROUND_STILL_ACTIVE' })
    await service.confirmSettlement({ roundId: round._id, requestId: 'req-finish' })
    const finished = await service.finishGame({ gameId: game._id })
    expect(finished.status).toBe('finished')
  })

  it('derives flower-pig and no-ready draw payments from all four final hand snapshots', async () => {
    const { service, round } = await gameAndRound(6)
    const readyHand = ['1w','2w','3w','4w','5w','6w','7w','8w','9w','1t','2t','3t','5t']
    const players = [
      { playerId: 'a', hand: readyHand, melds: [], missingSuit: 's' },
      { playerId: 'b', hand: readyHand, melds: [], missingSuit: 's' },
      { playerId: 'c', hand: ['1w','4w','7w','2t','5t','8t','3s','6s','9s','1w','2t','3s','5s'], melds: [], missingSuit: 'w' },
      { playerId: 'd', hand: ['1w','2w','4w','6w','8w','2t','3t','5t','7t','9t','1w','5t','7t'], melds: [], missingSuit: 's' },
    ]
    await service.recordAction({ roundId: round._id, playerId: 'a', actionType: 'wall_draw',
      scoreEvent: { type: 'wall_draw', players }, expectedVersion: 0 })
    const preview = await service.previewSettlement({ roundId: round._id })
    expect(preview.lines.map(line => line.autoScore)).toEqual(['18', '18', '-24', '-12'])
  })

  it('rolls back settlement writes when a transaction fails', async () => {
    const { db, service, game, round } = await gameAndRound()
    db.failNext('mahjong_player_stats')
    await expect(service.confirmSettlement({ roundId: round._id, requestId: 'r1' })).rejects.toThrow()
    expect(await db.find('mahjong_settlements', { round_id: round._id })).toHaveLength(0)
    expect((await db.find('mahjong_game_players', { game_id: game._id, player_id: 'a' }))[0].final_score).toBe('0')
    expect((await db.find('mahjong_rounds', { _id: round._id }))[0].status).toBe('active')
  })
})
