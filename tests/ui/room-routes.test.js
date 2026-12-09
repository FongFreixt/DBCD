import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref, computed } from 'vue'
import pages from '../../src/pages.json'
import { enterLandscape } from '../../src/features/games/landscape.js'
import { createAnnouncer } from '../../src/features/games/announcer.js'

const read = name => readFileSync(new URL(`../../src/pages/${name}.vue`, import.meta.url), 'utf8')
function mountPage(name, bindings) {
  const script = read(name).match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
  const hooks = {}
  const api = { joinRoom: vi.fn(async () => ({})), createRoom: vi.fn(), setReady: vi.fn(async () => ({})),
    addBot: vi.fn(async () => ({})), removeBot: vi.fn(async () => ({})), startRoom: vi.fn(async () => ({})),
    pauseMatch: vi.fn(async () => ({ code: 'ABCD2345', hostUid: 'a', status: 'playing', paused: true })),
    resumeMatch: vi.fn(async () => ({ code: 'ABCD2345', hostUid: 'a', status: 'playing', paused: false })),
    endMatch: vi.fn(async () => ({ code: 'ABCD2345', hostUid: 'a', status: 'finished', phase: 'finished', endedReason: 'host_ended' })) }
  const state = { status: 'connected', snapshot: { code: 'ABCD2345', hostUid: 'a', status: 'lobby', seats: [{ uid: 'a', ready: false }] } }
  const session = { state, events: [], connect: vi.fn(async () => state.snapshot), submit: vi.fn(), stop: vi.fn() }
  const deps = { ref, computed, enterLandscape, createAnnouncer, getRoomApi: () => api, createRoomSession: () => session,
    requireAuth: () => true, getAuthSession: () => ({ uid: 'a', userInfo: { nickname: '甲' } }),
    onLoad: fn => { hooks.load = fn }, onShow: fn => { hooks.show = fn },
    onHide: fn => { hooks.hide = fn }, onUnload: fn => { hooks.unload = fn } }
  const page = new Function(...Object.keys(deps), `${script}; return { ${bindings} };`)(...Object.values(deps))
  return { page, api, session, hooks }
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('online room pages', () => {
  it('keeps an explicit return in the lobby and offers return to the active match', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('uni', { redirectTo: vi.fn() })
    const match = mountPage('rooms/match', 'backToRoom')
    match.hooks.load({ roomCode: 'ABCD2345' })
    match.page.backToRoom()
    expect(uni.redirectTo).toHaveBeenLastCalledWith({ url: '/pages/rooms/lobby?roomCode=ABCD2345&stayInRoom=1' })
    uni.redirectTo.mockClear()
    const h = mountPage('rooms/lobby', 'sync, enterMatch, canStart')
    h.session.state.snapshot.status = 'playing'
    h.hooks.load({ roomCode: 'ABCD2345', stayInRoom: '1' })
    await h.hooks.show()
    h.page.sync()
    expect(uni.redirectTo).not.toHaveBeenCalled()
    expect(h.page.canStart.value).toBe(false)
    expect(read('rooms/lobby')).toContain('@click="enterMatch"')
    h.page.enterMatch()
    expect(uni.redirectTo).toHaveBeenLastCalledWith(expect.objectContaining({ url: '/pages/rooms/match?roomCode=ABCD2345' }))
    h.hooks.unload()
  })
  it.each(['playing', 'finished'])('automatically re-enters a %s room without explicit return intent', async status => {
    vi.useFakeTimers()
    vi.stubGlobal('uni', { redirectTo: vi.fn() })
    const h = mountPage('rooms/lobby', 'sync')
    h.session.state.snapshot.status = status
    h.hooks.load({ roomCode: 'ABCD2345' })
    await h.hooks.show()
    expect(uni.redirectTo).toHaveBeenCalledTimes(1)
    h.hooks.unload()
  })
  it('keeps public events synchronized across reconnect without starting audio', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('uni', { createInnerAudioContext: vi.fn() })
    const h = mountPage('rooms/match', 'events, sync')
    h.hooks.load({ roomCode: 'ABCD2345' })
    h.session.events.push({ sequence: 1, type: 'discard', tile: '3s', hand: ['secret'] })
    await h.hooks.show()
    expect(h.page.events.value).toEqual(h.session.events)
    h.page.sync()
    expect(h.page.events.value).toHaveLength(1)
    h.hooks.hide(); await h.hooks.show()
    h.session.events.push({ sequence: 2, type: 'pung', tile: '2t' })
    h.page.sync()
    expect(h.page.events.value).toEqual(h.session.events)
    expect(uni.createInnerAudioContext).not.toHaveBeenCalled()
    h.hooks.unload()
  })
  it('replaces owner-entered four names with room entries and registers both routes', () => {
    for (const name of ['table/index', 'games/index']) {
      expect(read(name)).not.toContain('v-model="players[index]"')
      expect(read(name)).not.toContain('createGame(')
    }
    expect(read('table/index')).toContain('创建房间')
    expect(read('table/index')).toContain('凭房间码加入')
    expect(read('games/index')).not.toContain('创建房间')
    expect(pages.pages.map(p => p.path)).toEqual(expect.arrayContaining(['pages/rooms/lobby', 'pages/rooms/match']))
    expect(read('games/index')).toContain('listGames()')
  })
  it('uses the session snapshot to gate host start and sends only own readiness', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('uni', { redirectTo: vi.fn() })
    const h = mountPage('rooms/lobby', 'roomCode, ready, start, canStart, sync, message')
    h.hooks.load({ roomCode: 'ABCD2345' })
    await h.hooks.show()
    expect(h.session.connect).toHaveBeenCalledWith('ABCD2345')
    expect(h.page.canStart.value).toBe(false)
    await h.page.start()
    expect(h.api.startRoom).not.toHaveBeenCalled()
    await h.page.ready()
    expect(h.api.setReady).toHaveBeenCalledWith({ roomCode: 'ABCD2345', ready: true })
    h.session.state.snapshot.seats = ['a', 'b', 'c', 'd'].map(uid => ({ uid, ready: true }))
    h.page.sync()
    expect(h.page.canStart.value).toBe(true)
    await h.page.start()
    expect(h.api.startRoom).toHaveBeenCalledWith({ roomCode: 'ABCD2345' })
    h.hooks.hide()
    expect(h.session.stop).toHaveBeenCalled()
  })
  it('lets the host add and remove a bot seat from the lobby', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('uni', { redirectTo: vi.fn() })
    const h = mountPage('rooms/lobby', 'addBot, removeBot')
    h.hooks.load({ roomCode: 'ABCD2345' })
    await h.hooks.show()
    await h.page.addBot()
    expect(h.api.addBot).toHaveBeenCalledWith({ roomCode: 'ABCD2345' })
    await h.page.removeBot('ABCD2345:bot:1')
    expect(h.api.removeBot).toHaveBeenCalledWith({ roomCode: 'ABCD2345', botUid: 'ABCD2345:bot:1' })
    h.hooks.unload()
  })
  it('passes a completed lobby action response to the session without another room fetch', async () => {
    vi.useFakeTimers()
    const h = mountPage('rooms/lobby', 'ready')
    h.hooks.load({ roomCode: 'ABCD2345' })
    await h.hooks.show()
    const updated = { ...h.session.state.snapshot, seats: [{ uid: 'a', ready: true }] }
    h.api.setReady.mockResolvedValueOnce(updated)
    h.session.connect.mockClear()
    await h.page.ready()
    expect(h.session.connect).toHaveBeenCalledOnce()
    expect(h.session.connect).toHaveBeenCalledWith('ABCD2345', updated)
    h.hooks.unload()
  })
  it('shows rejected room codes in plain Chinese and never opens a match', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('uni', { redirectTo: vi.fn() })
    const h = mountPage('rooms/lobby', 'roomCode, join, message')
    await h.hooks.show()
    h.page.roomCode.value = 'ZZZZ9999'
    h.api.joinRoom.mockRejectedValue(Object.assign(new Error('ROOM_NOT_FOUND'), { code: 'ROOM_NOT_FOUND' }))
    await h.page.join()
    expect(h.page.message.value).toBe('房间不存在，请核对房间码')
    expect(h.session.connect).not.toHaveBeenCalled()
    expect(uni.redirectTo).not.toHaveBeenCalled()
    h.hooks.unload()
  })
  it('keeps confirmed cards while submitting and stops match polling on departure', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('uni', { redirectTo: vi.fn() })
    const h = mountPage('rooms/match', 'view, events, onAction, sync, busy')
    h.session.state.snapshot = { players: [{ uid: 'a', hand: ['3s'] }], legalActions: [{ type: 'discard', tile: '3s' }] }
    h.hooks.load({ roomCode: 'ABCD2345' })
    await h.hooks.show()
    let resolve
    h.session.submit.mockImplementation(() => new Promise(done => { resolve = done }))
    const pending = h.page.onAction({ type: 'discard', tile: '3s' })
    expect(h.page.view.value.players[0].hand).toEqual(['3s'])
    expect(h.page.busy.value).toBe(true)
    resolve(); await pending
    h.hooks.hide(); h.hooks.unload()
    expect(h.session.stop).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('allows resumed match actions while an old submit remains pending and ignores its later rejection', async () => {
    vi.useFakeTimers()
    const h = mountPage('rooms/match', 'onAction, busy, message')
    h.hooks.load({ roomCode: 'ABCD2345' })
    await h.hooks.show()
    let rejectOld, resolveCurrent
    h.session.submit.mockImplementationOnce(() => new Promise((resolve, reject) => { rejectOld = reject }))
    const oldSubmit = h.page.onAction({ type: 'pass' })
    expect(h.page.busy.value).toBe(true)
    h.hooks.hide()
    await h.hooks.show()
    expect(h.session.connect).toHaveBeenCalledTimes(2)
    expect(h.page.busy.value).toBe(false)
    h.session.submit.mockImplementationOnce(() => new Promise(resolve => { resolveCurrent = resolve }))
    const currentSubmit = h.page.onAction({ type: 'pass' })
    expect(h.session.submit).toHaveBeenCalledTimes(2)
    rejectOld(new Error('old network failed')); await oldSubmit
    expect(h.page.message.value).toBe('')
    expect(h.page.busy.value).toBe(true)
    resolveCurrent(); await currentSubmit
    expect(h.page.busy.value).toBe(false)
    h.hooks.unload()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('does not restart a hidden lobby session from a stale join response after returning', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('uni', { redirectTo: vi.fn() })
    const h = mountPage('rooms/lobby', 'roomCode, join')
    await h.hooks.show()
    let resolve
    h.api.joinRoom.mockImplementationOnce(() => new Promise(done => { resolve = done }))
    h.page.roomCode.value = 'ABCD2345'
    const staleJoin = h.page.join()
    h.hooks.hide()
    await h.hooks.show()
    h.session.connect.mockClear()
    resolve({}); await staleJoin
    expect(h.session.connect).not.toHaveBeenCalled()
    expect(h.api.joinRoom).toHaveBeenCalledTimes(1)
    h.hooks.unload()
  })
  it('exposes host pause, resume, and end-match controls in the match page', async () => {
    vi.useFakeTimers()
    const h = mountPage('rooms/match', 'canHostControl, togglePause, endMatch, sync')
    h.session.state.snapshot = { code: 'ABCD2345', hostUid: 'a', phase: 'discard', paused: false, players: [{ uid: 'a', hand: ['3s'] }], legalActions: [] }
    h.hooks.load({ roomCode: 'ABCD2345' })
    await h.hooks.show()
    expect(h.page.canHostControl.value).toBe(true)
    await h.page.togglePause()
    expect(h.api.pauseMatch).toHaveBeenCalledWith({ roomCode: 'ABCD2345', sinceSequence: 0 })
    h.session.state.snapshot = { ...h.session.state.snapshot, paused: true }
    h.page.sync()
    await h.page.togglePause()
    expect(h.api.resumeMatch).toHaveBeenCalledWith({ roomCode: 'ABCD2345', sinceSequence: 0 })
    await h.page.endMatch()
    expect(h.api.endMatch).toHaveBeenCalledWith({ roomCode: 'ABCD2345', sinceSequence: 0 })
    expect(read('rooms/match')).toContain('暂停对局')
    expect(read('rooms/match')).toContain('结束对局')
    h.hooks.unload()
  })
})
