import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('川江竹影功能页视觉合同', () => {
  it('separates room creation from practice and history', () => {
    const table = read('../../src/pages/table/index.vue')
    const games = read('../../src/pages/games/index.vue')
    expect(table).toContain('创建房间')
    expect(table).toContain('凭房间码加入')
    expect(games).toContain('ChuanYuBrandArt')
    expect(games).toContain('class="empty-history"')
    expect(games).toContain('class="game-status"')
    expect(games).toContain('openDetail(game._id)')
    expect(games).toContain('人机练习')
    expect(games).not.toContain('创建房间')
    expect(games).toContain('历史牌局')
  })

  it('gives round details and settlement a clear visual hierarchy', () => {
    const detail = read('../../src/pages/games/detail.vue')
    const settlement = read('../../src/pages/games/settlement.vue')
    expect(detail).toContain('class="scoreboard"')
    expect(detail).toContain('class="round-timeline"')
    expect(settlement).toContain('class="score-card"')
    expect(settlement).toContain('class="score-total"')
    expect(settlement).toContain('class="score-label">自动分</text>')
    expect(settlement).toContain('class="score-label">最终分</text>')
  })

  it('keeps stats and profile screens aligned with the shared visual system', () => {
    const stats = read('../../src/pages/stats/index.vue')
    const profile = read('../../src/pages/profile/index.vue')
    const trend = read('../../src/features/stats/components/recent-trend.vue')
    expect(stats).toContain('class="empty-stats"')
    expect(stats).toContain('class="stats-note"')
    expect(profile).toContain('class="card account-card"')
    expect(profile).toContain('class="card ai-card"')
    expect(profile).toContain('var(--mahjong-felt)')
    expect(trend).toContain("Number(item.score) > 0 ? '+' : ''")
  })
})
