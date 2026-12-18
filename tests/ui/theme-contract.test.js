import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('川江竹影 UI 合同', () => {
  it('defines the approved shared palette in app and uni-app theme tokens', () => {
    const app = read('../../src/App.vue')
    const uni = read('../../src/uni.scss')
    const designDoc = read('../../DESIGN.md')
    for (const token of [
      '--jade-house: #123B2B',
      '--mahjong-felt: #175940',
      '--jade-action: #1D6E50',
      '--mahjong-mist: #F4F1EA',
      '--mahjong-ceramic: #ECE7DC',
      '--mahjong-ivory: #FFFDF9',
      '--mahjong-bamboo: #8EA86C',
      '--mahjong-ink: #1E2B24',
      '--mahjong-cinnabar: #B84237',
    ]) expect(app).toContain(token)
    expect(app).toContain('--mahjong-primary: var(--jade-action)')
    expect(app).toContain('--mahjong-surface: var(--mahjong-ivory)')
    expect(uni).toContain('$uni-color-primary: #1D6E50')
    expect(uni).toContain('$uni-color-warning: #C8963E')
    expect(uni).toContain('$uni-color-error: #B84237')
    expect(designDoc).toContain('ChuanMa Tea-House Jade & Parchment')
  })

  it('keeps the confirmed task pages attached to the shared theme', () => {
    const pages = [
      '../../src/pages/table/index.vue',
      '../../src/pages/games/index.vue',
      '../../src/pages/games/detail.vue',
      '../../src/pages/games/settlement.vue',
      '../../src/pages/stats/index.vue',
      '../../src/pages/profile/index.vue',
    ]
    for (const path of pages) expect(read(path)).toContain('class="page')
  })

  it('preserves the main table and game workflow sections', () => {
    const table = read('../../src/pages/table/index.vue')
    const games = read('../../src/pages/games/index.vue')
    expect(table).toContain('创建房间')
    expect(table).toContain('凭房间码加入')
    expect(table).toContain('/pages/rooms/lobby')
    expect(games).toContain('人机练习')
    expect(games).toContain('历史牌局')
  })
})
