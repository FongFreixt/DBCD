import { getRoomApi } from './room-api.js'

const STORAGE_KEY = 'mahjong-current-room'
const authError = error => ['UNAUTHORIZED', 'AUTH_REQUIRED'].includes(error?.errCode || error?.code) ||
  /^uni-id-(token|check-token|account|user)/.test(String(error?.errCode || error?.code || ''))
const sessionError = code => Object.assign(new Error(code), { code })
// Business rejections resolve pending intent as unsuccessful. RATE_LIMITED runs
// before deduplication, so retain an uncertain id for later reconciliation.
const rejectedActions = new Set(['VERSION_CONFLICT', 'INVALID_ACTION', 'NOT_YOUR_TURN',
  'TILE_NOT_IN_HAND', 'MISSING_SUIT_FIRST', 'INVALID_WIN', 'DECISION_EXPIRED',
  'INVALID_EXCHANGE', 'INVALID_KONG',
  'ROOM_PAUSED', 'ROOM_ALREADY_PAUSED', 'ROOM_NOT_PAUSED', 'ROOM_ALREADY_FINISHED',
  'ROOM_NOT_STARTED', 'ROOM_NOT_FOUND', 'NOT_IN_ROOM', 'INVALID_ROOM_CODE',
  'INVALID_ACTION_ID', 'ACTION_LIMIT_REACHED', 'UNKNOWN_PLAYER'])

const defaultStorage = () => ({
  get: key => uni.getStorageSync(key),
  set: (key, value) => uni.setStorageSync(key, value),
})
const defaultOnAuthRequired = () => {
  try { uni.navigateTo({ url: '/pages/account/login' }) } catch {}
}

// Storage is deliberately limited to a resumable public cursor, never a snapshot.
export function createRoomSession({ api = getRoomApi(),
  storage = defaultStorage(),
  clock = Date.now, scheduler = {
    setTimeout: (callback, delay) => globalThis.setTimeout(callback, delay),
    clearTimeout: timerId => globalThis.clearTimeout(timerId),
  },
  onAuthRequired = defaultOnAuthRequired,
} = {}) {
  const saved = storage.get(STORAGE_KEY)
  const state = { roomCode: saved?.roomCode || '', lastSequence: saved?.lastSequence || 0,
    status: 'stopped', snapshot: null, pendingAction: null, error: null,
    get countdown() {
      const limit = state.snapshot?.phase === 'exchange3' ? 30 : state.snapshot?.phase === 'select_suit' ? 20 : 15
      if (state.snapshot?.paused) {
        const remaining = state.snapshot.pausedRemainingMs
        return Number.isFinite(remaining) ? Math.max(0, Math.min(limit, Math.ceil(remaining / 1000))) : 0
      }
      const deadline = state.snapshot?.deadlineAt
      if (!Number.isFinite(deadline)) return 0
      return Math.max(0, Math.min(limit, Math.ceil((deadline - (clock() + serverOffset)) / 1000)))
    },
  }
  const events = []
  let generation = 0, timer = null, failures = 0, serverOffset = 0, sending = null, serial = 0
  const instanceId = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`
  const active = token => generation === token && !['stopped', 'auth-required'].includes(state.status)
  function cancelTimer() {
    if (timer !== null) scheduler.clearTimeout(timer)
    timer = null
  }
  function accept(snapshot) {
    if (!state.snapshot || snapshot.version >= state.snapshot.version) {
      state.snapshot = snapshot
      // Old deployments lack serverNow: local time is only a display approximation.
      serverOffset = Number.isFinite(snapshot.serverNow) ? snapshot.serverNow - clock() : 0
    }
    const seen = new Set(events.map(e => e.sequence))
    for (const event of snapshot.events || []) {
      if (Number.isSafeInteger(event.sequence) && event.sequence > state.lastSequence && !seen.has(event.sequence)) {
        events.push(event)
        seen.add(event.sequence)
      }
    }
    events.sort((a, b) => a.sequence - b.sequence)
    state.lastSequence = Math.max(state.lastSequence, snapshot.lastEventSequence || 0,
      events.length ? events[events.length - 1].sequence : 0)
    storage.set(STORAGE_KEY, { roomCode: state.roomCode, lastSequence: state.lastSequence, updatedAt: clock() })
    failures = 0
    state.error = null
    state.status = 'connected'
  }
  function failed(error) {
    state.error = error
    if (authError(error)) {
      state.status = 'auth-required'
      cancelTimer()
      onAuthRequired(error)
    } else {
      failures++
      state.status = 'offline'
    }
  }
  function schedule(token) {
    cancelTimer()
    if (!active(token)) return
    const room = state.snapshot
    const interval = room?.status === 'lobby' ? 8000 : room?.status === 'finished' ? 15000
      : ['claim', 'exchange3', 'select_suit'].includes(room?.phase) ? 1000 : 2000
    const delay = failures ? Math.min(60000, 2000 * 2 ** Math.min(failures, 5)) : interval
    timer = scheduler.setTimeout(async () => {
      timer = null
      try { await refresh(token) } catch { /* State retains the error for the view. */ }
      if (active(token)) schedule(token)
    }, delay)
  }
  async function refresh(token) {
    try {
      const snapshot = await api.snapshot({ roomCode: state.roomCode, sinceSequence: state.lastSequence })
      if (active(token)) accept(snapshot)
      return snapshot
    } catch (error) {
      if (active(token)) failed(error)
      throw error
    }
  }
  function stop() {
    generation++
    cancelTimer()
    sending = null
    state.status = 'stopped'
    state.snapshot = null
    state.pendingAction = null
  }
  async function connect(code = state.roomCode, initialSnapshot = null) {
    const confirmed = code === state.roomCode && state.status !== 'stopped' ? state.snapshot : null
    stop()
    if (!code) throw sessionError('ROOM_REQUIRED')
    if (code !== state.roomCode) {
      state.lastSequence = 0
      events.splice(0)
    }
    state.roomCode = code
    if (confirmed) state.snapshot = confirmed
    state.status = 'connecting'
    failures = 0
    const token = generation
    try {
      if (initialSnapshot?.code === code) {
        accept(initialSnapshot)
        return initialSnapshot
      }
      return await refresh(token)
    }
    finally { if (active(token)) schedule(token) }
  }
  function submit(action) {
    if (state.pendingAction && JSON.stringify(state.pendingAction.action) !== JSON.stringify(action)) {
      return Promise.reject(sessionError('ACTION_PENDING'))
    }
    if (sending) return sending
    if (!active(generation) || !state.snapshot) return Promise.reject(sessionError('SESSION_STOPPED'))
    const token = generation
    const isSimultaneous = ['exchange3', 'select_suit'].includes(action?.type)
    const stillLegal = candidate => state.snapshot?.phase === candidate?.type &&
      Array.isArray(state.snapshot?.legalActions) &&
      state.snapshot.legalActions.some(item => item.type === candidate.type &&
        (candidate.type === 'exchange3' || item.suit === candidate.suit))
    // Retries reuse the action id/version after transport failures to avoid double play.
    state.pendingAction ||= { roomCode: state.roomCode, sinceSequence: state.lastSequence,
      actionId: `${instanceId}_${++serial}`, expectedVersion: state.snapshot.version,
      action: JSON.parse(JSON.stringify(action)) }
    let input = state.pendingAction
    sending = (async () => {
      try {
        for (let attempt = 0; attempt < 4; attempt++) {
          try {
            const snapshot = await api.submit(input)
            if (active(token)) { accept(snapshot); state.pendingAction = null }
            return snapshot
          } catch (error) {
            if (!active(token)) throw error
            if (error.code === 'VERSION_CONFLICT' && isSimultaneous && attempt < 3) {
              try { await refresh(token) } catch {
                if (token === generation && state.pendingAction === input) state.pendingAction = null
                throw error
              }
              if (!active(token)) throw error
              if (stillLegal(input.action)) {
                input = { roomCode: state.roomCode, sinceSequence: state.lastSequence,
                  actionId: `${instanceId}_${++serial}`, expectedVersion: state.snapshot.version,
                  action: input.action }
                state.pendingAction = input
                continue
              }
              if (token === generation && state.pendingAction === input) state.pendingAction = null
              throw error
            }
            if (rejectedActions.has(error.code)) {
              try { await refresh(token) }
              finally {
                // A failed refresh cannot make the known rejection uncertain again.
                if (token === generation && state.pendingAction === input) state.pendingAction = null
              }
            } else if (error.code === 'DUPLICATE_ACTION') {
              const snapshot = await refresh(token)
              if (active(token)) {
                state.pendingAction = null
                return snapshot
              }
            } else failed(error)
            throw error
          }
        }
      } finally {
        if (token === generation) { sending = null; if (active(token)) schedule(token) }
      }
    })()
    return sending
  }
  async function sendChat(text) {
    if (!active(generation) || !state.roomCode) throw sessionError('SESSION_STOPPED')
    const token = generation
    const snapshot = await api.sendChat({ roomCode: state.roomCode, text, sinceSequence: state.lastSequence })
    if (active(token) && snapshot) accept(snapshot)
    return snapshot
  }
  return { connect, submit, sendChat, stop, state, events }
}
