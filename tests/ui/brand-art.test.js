import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const artPath = new URL('../../src/components/ChuanYuBrandArt.vue', import.meta.url)
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('川渝品牌插画', () => {
  it('provides an accessible, local panda-hotpot-river illustration', () => {
    expect(existsSync(artPath)).toBe(true)
    if (!existsSync(artPath)) return

    const art = readFileSync(artPath, 'utf8')
    expect(art).toContain('role="img"')
    expect(art).toContain('aria-label="熊猫、竹子与川江火锅插画"')
    for (const landmark of ['class="panda-face"', 'class="bamboo-leaf leaf-one"', 'class="hotpot"', 'class="river-line river-one"', 'class="city-layer hongya"']) {
      expect(art).toContain(landmark)
    }
  })

  it('uses the generated Chongqing photo only in the empty table state', () => {
    const table = read('../../src/pages/table/index.vue')
    expect(table).toContain('/static/brand/mahjong-table-chongqing.png')
    expect(table).not.toContain('ChuanYuBrandArt')
    expect(table).toContain('创建房间')
    expect(table).toContain('加入房间')
    expect(table).not.toContain('class="action-dock"')
  })
})
