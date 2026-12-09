import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const artPath = new URL('../../src/components/ChuanYuBrandArt.vue', import.meta.url)
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('川渝品牌空状态图片', () => {
  it('uses the generated photographic banner with an accessible description', () => {
    expect(existsSync(artPath)).toBe(true)
    if (!existsSync(artPath)) return

    const art = readFileSync(artPath, 'utf8')
    expect(art).toContain('role="img"')
    expect(art).toContain('/static/brand/chuan-yu-empty-v2.png')
    expect(art).toContain('mode="aspectFill"')
    expect(existsSync(new URL('../../src/static/brand/chuan-yu-empty-v2.png', import.meta.url))).toBe(true)
  })

  it('uses the generated Chongqing photo only in the empty table state', () => {
    const table = read('../../src/pages/table/index.vue')
    expect(table).toContain('/static/brand/mahjong-table-chongqing.png')
    expect(table).not.toContain('ChuanYuBrandArt')
    expect(table).toContain('创建房间')
    expect(table).toContain('凭房间码加入')
    expect(table).not.toContain('class="action-dock"')
  })
})
