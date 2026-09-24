import { describe, expect, it } from 'vitest'
import fs from 'node:fs'

describe('uni-app shell', () => {
  it('declares the four primary tab pages', () => {
    const pages = JSON.parse(fs.readFileSync('src/pages.json', 'utf8'))
    expect(pages.tabBar.list.map(item => item.pagePath)).toEqual([
      'pages/table/index', 'pages/games/index',
      'pages/stats/index', 'pages/profile/index'
    ])
  })
})
