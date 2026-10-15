const crypto = require('crypto')
const { createRound, applyAction, advanceTimeouts, viewFor, publicEvents } = require('./engine')
const { authorize } = require('./auth')
const ROOMS = 'mahjong_rooms', MEMBERS = 'mahjong_room_members', EVENTS = 'mahjong_room_events', LIMITS = 'mahjong_room_limits'
function assert(ok, code) { if (!ok) throw Object.assign(new Error(code), { code }) }
const memberId = (code, uid) => `${code}:${uid}`
function createRoomService({ db, uid, now = Date.now, random = Math.random }) {
  assert(typeof uid === 'string' && uid.trim(), 'UNAUTHORIZED')
  async function throttle(command, limit) {
    await db.transaction(async tx => {
      const id = `${uid}:${command}`, at = now(), prior = await tx.get(LIMITS, id)
      const current = prior && at < prior.resetAt ? prior : { count: 0, resetAt: at + 60000 }
      assert(current.count < limit, 'RATE_LIMITED')
      const value = { uid, command, count: current.count + 1, resetAt: current.resetAt }
      if (prior) await tx.update(LIMITS, id, value)
      else await tx.insert(LIMITS, { _id: id, ...value })
    })
  }
  function codeOf(input) {
    assert(typeof input?.roomCode === 'string' && /^[A-Z2-9]{8}$/.test(input.roomCode), 'INVALID_ROOM_CODE')
    return input.roomCode
  }
  function response(room, since = 0) {
    return { code: room._id, hostUid: room.hostUid, status: room.state ? (room.state.phase === 'finished' ? 'finished' : 'playing') : 'lobby',
      seats: room.seats, baseScore: room.baseScore, serverNow: now(),
      ...(room.state ? viewFor(room.state, uid) : { version: 0, players: [], lastEventSequence: 0 }),
      events: room.state ? publicEvents(room.state.events).filter(e => e.sequence > since) : [] }
  }
  async function save(tx, room) {
    await tx.update(ROOMS, room._id, { seats: room.seats, state: room.state, actionIds: room.actionIds })
    await tx.update(EVENTS, room._id, { events: room.state ? publicEvents(room.state.events) : [] })
  }
  async function inRoom(input, operation) {
    const code = codeOf(input)
    // Validation errors are returned through the transaction so elapsed progress commits.
    const result = await db.transaction(async tx => {
      const room = await tx.get(ROOMS, code)
      assert(room, 'ROOM_NOT_FOUND')
      assert(room.seats.some(s => s.uid === uid), 'NOT_IN_ROOM')
      let changed = false
      if (room.state) {
        const next = advanceTimeouts(room.state, now()).state
        changed = next.version !== room.state.version
        room.state = next
      }
      let error
      try { await operation(room, tx) } catch (caught) { if (!caught.code) throw caught; error = caught }
      if (!error || changed) await save(tx, room)
      return error ? { error } : { data: response(room, input?.sinceSequence || 0) }
    })
    if (result.error) throw result.error
    return result.data
  }
  return {
    async createRoom(input) {
      await throttle('create', 5)
      assert(Number.isSafeInteger(input?.baseScore) && input.baseScore > 0, 'INVALID_BASE_SCORE')
      return db.transaction(async tx => {
        let code
        for (let attempt = 0; attempt < 8; attempt++) {
          const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ23456789'
          code = Array.from({ length: 8 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('')
          if (!await tx.get(ROOMS, code)) break
          code = null
        }
        assert(code, 'CODE_UNAVAILABLE')
        const room = { _id: code, hostUid: uid, baseScore: input.baseScore, seats: [{ uid, ready: false }], state: null, actionIds: [] }
        await tx.insert(ROOMS, room)
        await tx.insert(MEMBERS, { _id: memberId(code, uid), roomCode: code, uid, seat: 0 })
        await tx.insert(EVENTS, { _id: code, events: [] })
        return response(room)
      })
    },
    async joinRoom(input) {
      await throttle('join', 20)
      const code = codeOf(input)
      await db.transaction(async tx => {
        const room = await tx.get(ROOMS, code)
        assert(room, 'ROOM_NOT_FOUND')
        if (room.seats.some(s => s.uid === uid)) return
        assert(room.seats.length < 4, 'ROOM_FULL')
        assert(!room.state, 'ROOM_ALREADY_STARTED')
        const seat = room.seats.length
        room.seats.push({ uid, ready: false })
        await tx.update(ROOMS, code, { seats: room.seats })
        await tx.insert(MEMBERS, { _id: memberId(code, uid), roomCode: code, uid, seat })
      })
      return inRoom(input, async () => {})
    },
    async setReady(input) {
      assert(typeof input?.ready === 'boolean', 'INVALID_READY')
      return inRoom(input, async room => {
        assert(!room.state, 'ROOM_ALREADY_STARTED')
        room.seats.find(s => s.uid === uid).ready = input.ready
      })
    },
    async startRoom(input) {
      return inRoom(input, async room => {
        assert(room.hostUid === uid, 'HOST_REQUIRED')
        assert(!room.state, 'ROOM_ALREADY_STARTED')
        assert(room.seats.length === 4 && room.seats.every(s => s.ready), 'ROOM_NOT_READY')
        room.state = createRound({ seatUids: room.seats.map(s => s.uid), baseScore: room.baseScore, random })
      })
    },
    async snapshot(input) {
      assert(input?.sinceSequence === undefined || Number.isSafeInteger(input.sinceSequence) && input.sinceSequence >= 0, 'INVALID_SEQUENCE')
      return inRoom(input, async () => {})
    },
    async submit(input) {
      await throttle('submit', 120)
      return inRoom(input, async room => {
        assert(room.state, 'ROOM_NOT_STARTED')
        assert(typeof input.actionId === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(input.actionId), 'INVALID_ACTION_ID')
        assert(!room.actionIds.includes(input.actionId), 'DUPLICATE_ACTION')
        assert(Number.isSafeInteger(input.expectedVersion) && input.expectedVersion === room.state.version, 'VERSION_CONFLICT')
        // A room holds exactly one finite round; bound the deduplication ledger as well.
        assert(room.actionIds.length < 2048, 'ACTION_LIMIT_REACHED')
        room.state = applyAction(room.state, uid, input.action, now()).state
        room.actionIds.push(input.actionId)
      })
    }
  }
}

function createUniCloudDb() {
  const root = uniCloud.database()
  const adapter = handle => ({
    async get(name, id) { const result = await handle.collection(name).doc(id).get(); return Array.isArray(result.data) ? result.data[0] || null : result.data || null },
    async insert(name, record) { await handle.collection(name).add(record); return record },
    async update(name, id, changes) { await handle.collection(name).doc(id).update(changes) },
    async transaction(callback) {
      const tx = await root.startTransaction()
      try { const result = await callback(adapter(tx)); await tx.commit(); return result }
      catch (error) { await tx.rollback(); throw error }
    }
  })
  return adapter(root)
}
const cloudObject = {
  async _before() {
    delete this.uid
    delete this.newToken
    const instance = require('uni-id-common').createInstance({ clientInfo: this.getClientInfo() })
    Object.assign(this, await authorize(this, { db: createUniCloudDb(), checkToken: token => instance.checkToken(token) }))
  },
  _after(error, result) {
    if (error) return { errCode: error.errCode || error.code || 'INTERNAL_ERROR', code: error.code || 'INTERNAL_ERROR', errMsg: error.errMsg || error.code || 'INTERNAL_ERROR' }
    return this.newToken ? { ...result, newToken: this.newToken } : result
  }
}
for (const command of ['createRoom', 'joinRoom', 'setReady', 'startRoom', 'snapshot', 'submit']) {
  cloudObject[command] = async function(input) {
    return { ok: true, data: await createRoomService({ db: createUniCloudDb(), uid: this.uid })[command](input) }
  }
}
module.exports = cloudObject
Object.defineProperty(module.exports, 'createRoomService', { value: createRoomService })
