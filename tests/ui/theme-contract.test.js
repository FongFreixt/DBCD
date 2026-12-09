import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('川江竹影 UI 合同', () => {
  it('defines the approved shared palette in app and uni-app theme tokens', () => {
    const app = read('../../src/App.vue')
    const uni = read('../../src/uni.scss')
    for (const token of [
      '--mahjong-mist: #EDF3EC',
      '--mahjong-felt: #195D43',
      '--mahjong-bamboo: #91A96E',
      '--mahjong-ivory: #FFFCF5',
      '--mahjong-ink: #23372D',
      '--mahjong-cinnabar: #B94D42',
    ]) expect(app).toContain(token)
    expect(app).toContain('--mahjong-primary: var(--mahjong-felt)')
    expect(app).toContain('--mahjong-surface: var(--mahjong-ivory)')
    expect(uni).toContain('$uni-color-primary: #195D43')
    expect(uni).toContain('$uni-color-warning: #91A96E')
    expect(uni).toContain('$uni-color-error: #B94D42')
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
