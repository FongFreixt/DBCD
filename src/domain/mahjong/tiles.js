const SUITS = ['w', 't', 's']

export const TILE_IDS = SUITS.flatMap((suit) =>
  Array.from({ length: 9 }, (_, index) => `${index + 1}${suit}`),
)

const TILE_ID_SET = new Set(TILE_IDS)

export function parseTile(id) {
  if (typeof id !== 'string' || !/^[1-9][wts]$/.test(id)) {
    throw new TypeError(`Unknown tile identifier: ${String(id)}`)
  }

  return { suit: id[1], rank: Number(id[0]) }
}

export function countTiles(tiles) {
  const counts = new Map()

  for (const tile of tiles) {
    counts.set(tile, (counts.get(tile) ?? 0) + 1)
  }

  return counts
}

export function validateHand(tiles, expectedSize) {
  const errors = []

  for (const tile of tiles) {
    if (!TILE_ID_SET.has(tile)) errors.push(`Unknown tile identifier: ${String(tile)}`)
  }

  for (const [tile, count] of countTiles(tiles)) {
    if (TILE_ID_SET.has(tile) && count > 4) {
      errors.push(`Tile ${tile} appears ${count} times; maximum is 4`)
    }
  }

  if (expectedSize !== undefined && tiles.length !== expectedSize) {
    errors.push(`Expected ${expectedSize} tiles; received ${tiles.length}`)
  }

  return { valid: errors.length === 0, errors }
}
