import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { ref } from 'vue'

const source = readFileSync('src/pages/table/index.vue', 'utf8')
const script = source.match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
function openTable(authenticated = true) {
  let show, hide
  vi.useFakeTimers()
  vi.setSystemTime(1_000_000)
  const savedGame = { gameId: 'historical-game', ownerId: 'other-owner' }
  const storage = new Map([['mahjong-current-game', savedGame], ['mahjong-current-room', { roomCode: 'ABCD2345', lastSequence: 1, updatedAt: Date.now() }]])
  const navigateTo = vi.fn()
  vi.stubGlobal('uni', { getStorageSync: key => storage.get(key), removeStorageSync: key => storage.delete(key), hideTabBar: vi.fn(), navigateTo })
  const requireAuth = () => { if (!authenticated) throw new Error('AUTH_REQUIRED') }
  const page = new Function('ref', 'onShow', 'onHide', 'requireAuth', `${script}; return { currentRoom, message, openRoom, resumeRoom };`)(ref, fn => { show = fn }, fn => { hide = fn }, requireAuth)
  return { page, show: () => show(), hide: () => hide(), storage, savedGame, navigateTo }
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('table entry session isolation', () => {
  it('requires authentication before opening online room entry', () => {
    const h = openTable(false)
    h.page.openRoom()
    expect(h.navigateTo).not.toHaveBeenCalled()
    expect(h.page.message.value).toBe('请先登录后加入联机房间')
  })
  it('navigates authenticated players to the lobby', () => {
    const h = openTable()
    h.page.openRoom()
    expect(h.navigateTo).toHaveBeenCalledWith({ url: '/pages/rooms/lobby' })
  })
  it('resumes via room code and never imports the historical owner game as a room', () => {
    const h = openTable()
    h.show(); h.page.resumeRoom()
    expect(h.navigateTo).toHaveBeenCalledWith({ url: '/pages/rooms/lobby?roomCode=ABCD2345' })
    expect(h.storage.get('mahjong-current-game')).toBe(h.savedGame)
  })
  it('leaves historical data untouched when no online room exists or user is logged out', () => {
    const h = openTable(false)
    h.storage.delete('mahjong-current-room')
    h.show()
    expect(h.page.currentRoom.value).toBe('')
    expect(h.storage.get('mahjong-current-game')).toBe(h.savedGame)
    expect(source).toContain("uni.removeStorageSync('mahjong-current-room')")
  })
  it('removes a room hint five minutes after its last successful sync', () => {
    const h = openTable()
    h.show()
    expect(h.page.currentRoom.value).toBe('ABCD2345')
    vi.advanceTimersByTime(5 * 60_000 - 1)
    expect(h.page.currentRoom.value).toBe('ABCD2345')
    vi.advanceTimersByTime(1)
    expect(h.page.currentRoom.value).toBe('')
    expect(h.storage.has('mahjong-current-room')).toBe(false)
    expect(h.storage.get('mahjong-current-game')).toBe(h.savedGame)
  })
  it('clears a legacy room hint without a timestamp', () => {
    const h = openTable()
    h.storage.set('mahjong-current-room', { roomCode: 'ABCD2345' })
    h.show()
    expect(h.page.currentRoom.value).toBe('')
    expect(h.storage.has('mahjong-current-room')).toBe(false)
  })
  it('cancels the home expiry timer when the page is hidden', () => {
    const h = openTable()
    h.show()
    h.hide()
    vi.advanceTimersByTime(5 * 60_000)
    expect(h.storage.has('mahjong-current-room')).toBe(true)
  })
})
