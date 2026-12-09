function gameError(code, message = code) {
  const error = new Error(message)
  error.code = code
  return error
}

function assert(condition, code, message) {
  if (!condition) throw gameError(code, message)
}

function validateGameInput(input) {
  const ids = input?.playerIds
  assert(Array.isArray(ids) && ids.length === 4 &&
    ids.every(id => typeof id === 'string' && id.length > 0) &&
    new Set(ids).size === 4, 'FOUR_PLAYERS_REQUIRED')
  assert(input.gameMode === 'bloody_battle' &&
    Number.isSafeInteger(input.baseScore) && input.baseScore > 0 &&
    (input.heavenlyExcludesAddOns === undefined || typeof input.heavenlyExcludesAddOns === 'boolean'),
  'INVALID_GAME_RULES')
  return ids
}

function validateMissingSuits(playerIds, dealerPlayerId, choices) {
  assert(playerIds.includes(dealerPlayerId), 'INVALID_DEALER')
  assert(choices && typeof choices === 'object' && !Array.isArray(choices) &&
    Object.keys(choices).length === 4 &&
    playerIds.every(id => ['w', 't', 's'].includes(choices[id])), 'INVALID_MISSING_SUITS')
}

function validateMelds(melds) {
  assert(Array.isArray(melds) && melds.length <= 4, 'INVALID_HAND')
  for (const meld of melds) {
    assert(meld && ['pung', 'concealed_kong', 'point_kong', 'added_kong'].includes(meld.type) &&
      Array.isArray(meld.tiles), 'INVALID_HAND')
    const expected = meld.type === 'pung' ? 3 : 4
    assert(meld.tiles.length === expected && meld.tiles.every(tile => tile === meld.tiles[0]) &&
      meld.tiles.every(tile => typeof tile === 'string' && /^[1-9][wts]$/.test(tile)), 'INVALID_HAND')
  }
}

function validateHandSnapshot(tiles, actionType, melds = []) {
  validateMelds(melds)
  const meldCount = melds.length
  const expected = (['draw', 'win', 'pung'].includes(actionType) ? 14 : 13) - 3 * meldCount
  assert(Array.isArray(tiles) && tiles.length === expected, 'INVALID_HAND')
  const counts = new Map()
  for (const tile of [...tiles, ...melds.flatMap(meld => meld.tiles)]) {
    assert(typeof tile === 'string' && /^[1-9][wts]$/.test(tile), 'INVALID_HAND')
    const count = (counts.get(tile) ?? 0) + 1
    assert(count <= 4, 'INVALID_HAND')
    counts.set(tile, count)
  }
}

function rejectScoreInput(input) {
  assert(input && !Object.prototype.hasOwnProperty.call(input, 'lines') &&
    !Object.prototype.hasOwnProperty.call(input, 'adjustments') &&
    !Object.prototype.hasOwnProperty.call(input, 'autoScore') &&
    !Object.prototype.hasOwnProperty.call(input, 'finalScore'), 'UNTRUSTED_SCORE_INPUT')
}

function validateScoreEvent(actionType, actorId, event, playerIds, priorEvents = []) {
  const scoreActions = ['win', 'kong', 'wall_draw']
  if (!scoreActions.includes(actionType)) {
    assert(event === undefined, 'INVALID_SCORE_EVENT')
    return
  }
  assert(event && typeof event === 'object' && !Array.isArray(event), 'INVALID_SCORE_EVENT')
  const forbidden = ['fan', 'totalFan', 'transfers', 'amount', 'points', 'winnerId', 'loserId', 'activePlayerIds', 'rootCount', 'kongActorId']
  assert(forbidden.every(key => !Object.prototype.hasOwnProperty.call(event, key)), 'INVALID_SCORE_EVENT')
  if (actionType === 'win') {
    assert(['self_draw', 'discard_win', 'kong_discard', 'rob_kong'].includes(event.type), 'INVALID_SCORE_EVENT')
    assert(Array.isArray(event.melds ?? []) && (event.melds ?? []).length <= 4, 'INVALID_SCORE_EVENT')
    assert(playerIds.includes(actorId), 'INVALID_SCORE_EVENT')
    if (event.type === 'discard_win' || event.type === 'kong_discard') {
      assert(priorEvents.some(item => item.action_type === 'discard' && !item.is_undone), 'INVALID_SCORE_EVENT')
    }
    if (event.type === 'kong_discard' || event.type === 'rob_kong') {
      assert(priorEvents.some(item => item.action_type === 'kong' && !item.is_undone), 'INVALID_SCORE_EVENT')
    }
  } else if (actionType === 'kong') {
    assert(event.type === 'kong' && ['point', 'concealed', 'added'].includes(event.kind), 'INVALID_SCORE_EVENT')
    assert(playerIds.includes(actorId), 'INVALID_SCORE_EVENT')
  } else {
    assert(event.type === 'wall_draw' && Array.isArray(event.players) && event.players.length === 4,
      'INVALID_SCORE_EVENT')
  }
}

module.exports = {
  gameError, assert, validateGameInput, validateMissingSuits,
  validateMelds, validateHandSnapshot, rejectScoreInput, validateScoreEvent
}
