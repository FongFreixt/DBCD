import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { tileImage, tileLabel, backImage } from '../../src/features/games/tile-assets.js'

describe('packaged photographic tiles', () => {
  it('maps all 27 identities and back to distinct equal-size PNG assets', () => {
    const paths = []
    for (const suit of ['w', 't', 's']) for (let rank = 1; rank <= 9; rank++) {
      const path = tileImage(`${rank}${suit}`)
      expect(path).toBe(`/static/tiles-v2/${rank}${suit}.png`)
      paths.push(path)
    }
    expect(backImage).toBe('/static/tiles/back.png')
    paths.push(backImage)
    const dimensions = paths.map(path => {
      const url = new URL(`../../src${path}`, import.meta.url)
      expect(existsSync(url)).toBe(true)
      const png = readFileSync(url)
      expect(png.subarray(1, 4).toString()).toBe('PNG')
      return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`
    })
    expect(new Set(dimensions).size).toBe(1)
    expect(new Set(paths.map(path => readFileSync(new URL(`../../src${path}`, import.meta.url)).toString('base64'))).size).toBe(28)
  })
  it('provides explicit fallback for unknown identities and canonical suit names', () => {
    expect(tileImage('10w')).toBe(null)
    expect(tileLabel('10w')).toBe('未知牌（10w）')
    expect(tileLabel('1w')).toBe('1万')
    expect(tileLabel('2t')).toBe('2筒')
    expect(tileLabel('3s')).toBe('3条')
  })
})
