import { expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
it('mechanically mirrors all cloud rule modules and exports', () => {
  for (const file of ['hand-scoring','scoring']) {
    const target = new URL(`../../uniCloud-alipay/cloudfunctions/mahjong-room/${file}.js`, import.meta.url)
    expect(existsSync(target)).toBe(true)
    const source = new URL(`../../uniCloud-alipay/cloudfunctions/mahjong-game/${file}.js`, import.meta.url)
    expect(readFileSync(target,'utf8')).toBe(readFileSync(source,'utf8'))
    expect(Object.keys(require(fileURLToPath(target)))).toEqual(Object.keys(require(fileURLToPath(source))))
  }
})
it('matches unlimited scoring outcomes', () => {
  const handInput = { hand:['1w','1w','1w','1w','2w','2w','2w','2w','3w','3w','4w','4w','5w','5w'], melds:[], winContext:{winEvent:'kong_flower'} }
  expect(require('../../uniCloud-alipay/cloudfunctions/mahjong-room/hand-scoring.js').classifyWinningHand(handInput))
    .toEqual(require('../../uniCloud-alipay/cloudfunctions/mahjong-game/hand-scoring.js').classifyWinningHand(handInput))
  const input = { players:['a','b','c','d'], baseScore:6, events:[{type:'self_draw',winnerId:'a',activePlayerIds:['a','b','c','d'],totalFan:80}] }
  expect(require('../../uniCloud-alipay/cloudfunctions/mahjong-room/scoring.js').calculateSettlement(input))
    .toEqual(require('../../uniCloud-alipay/cloudfunctions/mahjong-game/scoring.js').calculateSettlement(input))
})
