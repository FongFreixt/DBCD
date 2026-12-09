import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { calculateSettlement as calculateDomain } from '../../src/domain/mahjong/scoring.js'

const require = createRequire(import.meta.url)
const { calculateSettlement: calculateCloud } = require('../../uniCloud-alipay/cloudfunctions/mahjong-game/scoring.js')
const { classifyWinningHand: classifyCloud } = require('../../uniCloud-alipay/cloudfunctions/mahjong-game/hand-scoring.js')
import { classifyWinningHand as classifyDomain } from '../../src/domain/mahjong/hand-scoring.js'
const players = ['a', 'b', 'c', 'd']

describe('cloud scoring parity', () => {
  it('matches hand pattern, root, and unlimited multiplier classification', () => {
    const input = {
      hand: ['1w','1w','1w','1w','2w','2w','2w','2w','3w','3w','4w','4w','5w','5w'],
      melds: [], winContext: { winEvent: 'kong_flower' },
    }
    expect(classifyCloud(input)).toEqual(classifyDomain(input))
  })

  it('matches arbitrary-precision self-draw scoring without fan caps', () => {
    const input = {
      players, baseScore: '6',
      events: [{ type: 'self_draw', winnerId: 'a', totalFan: 80, activePlayerIds: players }],
    }
    expect(calculateCloud(input)).toEqual(calculateDomain(input))
  })

  it('matches event-derived kong, call-transfer, and draw settlement scores', () => {
    const input = {
      players, baseScore: '6',
      events: [
        { type: 'kong', kongId: 'k1', kind: 'concealed', actorId: 'a', activePlayerIds: players },
        { type: 'kong_discard', kongId: 'k1', winnerId: 'b', totalFan: 2 },
      ],
    }
    expect(calculateCloud(input)).toEqual(calculateDomain(input))
  })

  it('matches full kong proceeds paid independently to each kong-discard winner', () => {
    const input = {
      players, baseScore: '6',
      events: [
        { type: 'kong', kongId: 'multi', kind: 'concealed', actorId: 'a', activePlayerIds: players },
        { type: 'kong_discard', kongId: 'multi', winnerId: 'b', totalFan: 2 },
        { type: 'kong_discard', kongId: 'multi', winnerId: 'c', totalFan: 2 },
      ],
    }
    expect(calculateCloud(input)).toEqual(calculateDomain(input))
  })
})
