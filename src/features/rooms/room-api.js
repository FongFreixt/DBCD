// uniCloud cloud objects can either throw or return an error envelope in _after.
export function makeRoomApi(cloudObject) {
  if (!cloudObject) throw new TypeError('A mahjong-room cloud object is required')
  return Object.fromEntries(['createRoom', 'joinRoom', 'setReady', 'startRoom', 'snapshot', 'submit']
    .map(method => [method, async input => {
      const response = await cloudObject[method](input)
      if (response?.errCode) {
        throw Object.assign(new Error(response.errMsg || String(response.errCode)), response,
          { code: response.code || response.errCode })
      }
      return response?.ok === true ? response.data : response
    }]))
}

export function getRoomApi() {
  if (typeof uniCloud === 'undefined') throw new Error('uniCloud is unavailable')
  return makeRoomApi(uniCloud.importObject('mahjong-room'))
}
