import { describe, expect, it } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import pages from '../../src/pages.json'

const tabItems = [
  ['pages/table/index', '牌桌', 'static/tabbar/table.png', 'static/tabbar/table-selected.png'],
  ['pages/games/index', '牌局', 'static/tabbar/games.png', 'static/tabbar/games-selected.png'],
  ['pages/stats/index', '统计', 'static/tabbar/stats.png', 'static/tabbar/stats-selected.png'],
  ['pages/profile/index', '我的', 'static/tabbar/profile.png', 'static/tabbar/profile-selected.png'],
]

describe('牌桌主视觉与川渝底栏图标', () => {
  it('uses the generated local illustration in the table empty state only', () => {
    const table = readFileSync(new URL('../../src/pages/table/index.vue', import.meta.url), 'utf8')
    expect(existsSync(new URL('../../src/static/brand/mahjong-table-chongqing.png', import.meta.url))).toBe(true)
    expect(table).toContain('/static/brand/mahjong-table-chongqing.png')
    expect(table).toContain('alt=')
    expect(table).not.toContain('ChuanYuBrandArt')
  })

  it('adds generated default and lifted selected icons without changing tab routes or labels', () => {
    const actual = pages.tabBar.list.map(({ pagePath, text }) => [pagePath, text])
    expect(actual).toEqual(tabItems.map(([pagePath, text]) => [pagePath, text]))
    for (const [pagePath, text, iconPath, selectedIconPath] of tabItems) {
      const item = pages.tabBar.list.find(entry => entry.pagePath === pagePath)
      expect(item.text).toBe(text)
      expect(item.iconPath).toBe(iconPath)
      expect(item.selectedIconPath).toBe(selectedIconPath)
      expect(existsSync(new URL(`../../src/${iconPath}`, import.meta.url))).toBe(true)
      expect(existsSync(new URL(`../../src/${selectedIconPath}`, import.meta.url))).toBe(true)
      const icon = readFileSync(new URL(`../../src/${iconPath}`, import.meta.url))
      const selectedIcon = readFileSync(new URL(`../../src/${selectedIconPath}`, import.meta.url))
      expect(icon.readUInt32BE(16)).toBe(81)
      expect(icon.readUInt32BE(20)).toBe(81)
      expect(icon.byteLength).toBeLessThan(40 * 1024)
      expect(selectedIcon.readUInt32BE(16)).toBe(81)
      expect(selectedIcon.readUInt32BE(20)).toBe(81)
      expect(selectedIcon.byteLength).toBeLessThan(40 * 1024)
      expect(icon).not.toEqual(selectedIcon)
    }
    expect(pages.tabBar.color).toBe('#718077')
    expect(pages.tabBar.selectedColor).toBe('#28734f')
  })
})
