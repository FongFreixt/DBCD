import { readFileSync, existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import pages from '../../src/pages.json'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('first-time name and bot match UI', () => {
  it('offers name setup after invite login and a separate bot match route', () => {
    const paths = pages.pages.map(page => page.path)
    expect(paths).toContain('pages/account/setup-name')
    expect(paths).toContain('pages/games/bot-match')
    expect(read('../../src/pages/account/invite-login.vue')).toContain('result.profileInitialized')
    expect(read('../../src/pages/games/index.vue')).toContain('开始练习')
  })

  it('uses generated statistics art and keeps bot records separate from cloud stats', () => {
    const stats = read('../../src/pages/stats/index.vue')
    expect(existsSync(new URL('../../src/static/stats-hero.png', import.meta.url))).toBe(true)
    expect(stats).toContain('/static/stats-hero.png')
    expect(stats).toContain('readBotResults')
    expect(stats).toContain('makeStatsRepository')
  })
})
