import { recommendDiscards } from '../../domain/mahjong/recommender.js'

const ACTION_TYPES = new Set(['draw', 'discard', 'pung', 'kong', 'win', 'wall_draw'])

function actionSnapshot(state, action) {
  if (Array.isArray(action.tiles)) return [...action.tiles]
  const next = [...state.hand]
  if (action.type === 'draw' && action.tile) next.push(action.tile)
  if (action.type === 'discard' && action.tile) {
    const index = next.indexOf(action.tile)
    if (index >= 0) next.splice(index, 1)
  }
  return next
}

export function createTableStore(api) {
  const state = {
    gameId: '', roundId: '', version: 0, sequence: 0, playerIds: [], activePlayerId: '',
    hand: [], melds: [], missingSuit: '', visibleTiles: [], pendingActions: [], actionLog: [], meldCount: 0, turn: 0,
  }

  async function send(action) {
    if (!state.gameId || !state.roundId) throw Object.assign(new Error('请先选择牌局和轮次'), { code: 'ROUND_REQUIRED' })
    if (!ACTION_TYPES.has(action.type)) throw Object.assign(new Error('无效的牌局动作'), { code: 'INVALID_ACTION' })
    const playerId = action.playerId || state.activePlayerId
    if (!playerId) throw Object.assign(new Error('请选择操作玩家'), { code: 'PLAYER_REQUIRED' })
    const tiles = actionSnapshot(state, action)
    const melds = action.melds ?? state.melds
    const response = await api.recordAction({
      gameId: state.gameId,
      roundId: state.roundId,
      expectedVersion: state.version,
      playerId,
      actionType: action.type,
      ...(action.tile ? { tile: action.tile } : {}),
      ...(action.type !== 'wall_draw' ? { tiles } : {}),
      ...(melds.length ? { melds } : {}),
      ...(action.scoreEvent ? { scoreEvent: action.scoreEvent } : {}),
    })
    if (Number.isInteger(response?.version)) state.version = response.version
    else state.version += 1
    if (Number.isInteger(response?.sequence)) state.sequence = response.sequence
    else state.sequence += 1
    state.actionLog.push(response)
    if (action.type === 'draw' || action.type === 'discard' || action.type === 'pung' || action.type === 'kong' || Array.isArray(action.tiles)) state.hand = tiles
    if (Array.isArray(action.melds)) {
      state.melds = [...action.melds]
      state.meldCount = state.melds.length
    }
    if (action.type === 'discard' && action.tile) state.visibleTiles.push(action.tile)
    state.turn += 1
    return response
  }

  return {
    state,
    load(snapshot = {}) {
      Object.assign(state, {
        gameId: snapshot.gameId || '', roundId: snapshot.roundId || '',
        version: snapshot.version || 0, sequence: snapshot.sequence || 0,
        playerIds: [...(snapshot.playerIds || [])], activePlayerId: snapshot.activePlayerId || '',
        hand: [...(snapshot.hand || [])], melds: [...(snapshot.melds || [])], missingSuit: snapshot.missingSuit || '',
        visibleTiles: [...(snapshot.visibleTiles || [])],
        turn: snapshot.turn || 0, pendingActions: [], actionLog: [...(snapshot.actionLog || [])],
        meldCount: snapshot.meldCount ?? (snapshot.melds || []).length,
      })
    },
    setMissingSuit(suit) { state.missingSuit = suit },
    setActivePlayer(playerId) { state.activePlayerId = playerId },
    setMelds(melds) { state.melds = [...melds]; state.meldCount = state.melds.length },
    addTile(tile) {
      if (state.hand.length >= 14 - 3 * state.meldCount) return false
      const tileCount = state.hand.filter(item => item === tile).length +
        state.melds.reduce((total, meld) => total + meld.tiles.filter(item => item === tile).length, 0)
      if (tileCount >= 4) return false
      state.hand.push(tile)
      return true
    },
    removeTile(tile) { const i = state.hand.indexOf(tile); if (i >= 0) state.hand.splice(i, 1) },
    async recordAction(action) {
      try { return await send(action) }
      catch (error) { state.pendingActions = [action]; throw error }
    },
    async retryPendingAction() {
      if (!state.pendingActions.length) return null
      const action = state.pendingActions[0]
      const result = await send(action)
      state.pendingActions.shift()
      return result
    },
    async undo() {
      if (!api.undoLastAction) throw new Error('撤销接口不可用')
      const result = await api.undoLastAction({
        gameId: state.gameId, roundId: state.roundId, expectedVersion: state.version,
      })
      if (Number.isInteger(result?.roundVersion)) state.version = result.roundVersion
      else if (Number.isInteger(result?.version)) state.version = result.version
      else state.version += 1
      if (Array.isArray(result?.restoredTiles)) state.hand = [...result.restoredTiles]
      else if (Array.isArray(result?.previous_tiles)) state.hand = [...result.previous_tiles]
      if (Array.isArray(result?.restoredMelds)) {
        state.melds = [...result.restoredMelds]
        state.meldCount = state.melds.length
      }
      if (Number.isInteger(result?.sequence)) state.sequence = result.sequence
      const index = state.actionLog.findIndex(action => action._id === result?._id)
      if (index >= 0) state.actionLog[index] = result
      if (result?.action_type === 'discard' && result.tile) {
        const visibleIndex = state.visibleTiles.lastIndexOf(result.tile)
        if (visibleIndex >= 0) state.visibleTiles.splice(visibleIndex, 1)
      }
      return result
    },
    get recommendations() {
      if (!state.missingSuit || state.hand.length !== 14 - 3 * state.meldCount) return []
      return recommendDiscards({
        hand: state.hand, missingSuit: state.missingSuit, visibleTiles: state.visibleTiles,
        opponentMissingSuits: [], turn: state.turn, meldCount: state.meldCount,
      }).slice(0, 3)
    },
  }
}
