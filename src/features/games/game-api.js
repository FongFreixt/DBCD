function unwrap(response) {
  if (response?.errCode) {
    throw Object.assign(new Error(response.errMsg || String(response.errCode)), response,
      { code: response.errCode || response.code })
  }
  if (response?.ok === true) return response.data
  return response
}

export function makeGameApi(cloudObject) {
  if (!cloudObject || typeof cloudObject.createGame !== 'function') {
    throw new TypeError('A mahjong-game cloud object is required')
  }
  const call = async (method, input) => unwrap(await cloudObject[method](input))

  return {
    createGame(input) {
      const { maxFan: _ignored, ...settings } = input
      return call('createGame', { ...settings, gameMode: 'bloody_battle' })
    },
    startRound: input => call('startRound', input),
    recordAction: input => call('recordAction', input),
    undoLastAction: input => call('undoLastAction', input),
    previewSettlement: input => call('previewSettlement', input),
    confirmSettlement: input => call('confirmSettlement', input),
    finishGame: input => call('finishGame', input),
  }
}

export function getGameApi() {
  if (typeof uniCloud === 'undefined') throw new Error('uniCloud is unavailable')
  return makeGameApi(uniCloud.importObject('mahjong-game'))
}
