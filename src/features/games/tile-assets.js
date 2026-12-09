const canonicalTile = /^[1-9][wts]$/
const suitNames = { w: '万', t: '筒', s: '条' }
export const backImage = '/static/tiles/back.png'
export function tileImage(tile) {
  return typeof tile === 'string' && canonicalTile.test(tile) ? `/static/tiles-v2/${tile}.png` : null
}
export function tileLabel(tile) {
  return tileImage(tile) ? `${tile[0]}${suitNames[tile[1]]}` : `未知牌（${String(tile ?? '')}）`
}
