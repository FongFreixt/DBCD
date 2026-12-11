import { describe, it, expect, vi, afterEach } from 'vitest'
import { ref, computed, reactive, watch, nextTick, effectScope } from 'vue'
import { tileImage, tileLabel, backImage } from '../../src/features/games/tile-assets.js'
import { readFileSync } from 'node:fs'
import { relativeSeat, enterLandscape } from '../../src/features/games/landscape.js'
import { createBotPlayback } from '../../src/features/games/bot-playback.js'
import { createBotGame, getLegalActions, publicBotEvents } from '../../src/domain/mahjong/bot-game.js'
import { createAnnouncer, announcement as describeAnnouncement, announcementType } from '../../src/features/games/announcer.js'
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('shared landscape table', () => {
  it('shows every new batched action in sequence without replaying reconnect history or blocking state', async () => {
    vi.useFakeTimers()
    const props = reactive({ view: { players: [{ hand: [] }, {}, {}, {}], wallCount: 50 }, events: [{ sequence: 10, type: 'win', actorSeat: 0 }], legalActions: [] })
    let unmount
    const deps = { computed, reactive, ref, watch, relativeSeat, tileImage, tileLabel, backImage, describeAnnouncement, announcementType, defineProps: () => props, defineEmits: () => {}, onUnmounted: fn => { unmount = fn } }
    const script = read('../../src/components/MahjongLandscapeTable.vue').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
    const scope = effectScope()
    const table = scope.run(() => new Function(...Object.keys(deps), `${script}; return { latest, alertVisible, seatAlert, decisions };`)(...Object.values(deps)))
    expect(table.alertVisible.value).toBe(false)
    props.events = [...props.events, { sequence: 11, type: 'kong', actorSeat: 1, tile: '2t' }, { sequence: 12, type: 'draw', actorSeat: 1 }]
    props.view.wallCount = 49
    props.legalActions = [{ type: 'pass' }]
    await nextTick()
    expect(table.seatAlert(1)).toBe('杠 2筒')
    expect(table.decisions.value).toEqual([{ type: 'pass' }])
    props.events = [...props.events, { sequence: 13, type: 'discard_win', actorSeat: 2 }, { sequence: 14, type: 'discard_win', actorSeat: 3 }, { sequence: 15, type: 'claim_response', actorSeat: 3 }]
    await nextTick()
    expect(table.latest.value.sequence).toBe(11)
    vi.advanceTimersByTime(1800)
    expect(table.seatAlert(2)).toBe('胡')
    vi.advanceTimersByTime(1800)
    expect(table.seatAlert(3)).toBe('胡')
    vi.advanceTimersByTime(1800)
    expect(table.alertVisible.value).toBe(false)
    props.events = props.events.map(event => ({ ...event }))
    await nextTick()
    expect(table.alertVisible.value).toBe(false)
    props.events.push({ sequence: 16, type: 'pung', actorSeat: 0 })
    await nextTick()
    expect(table.seatAlert(0)).toBe('碰')
    unmount(); scope.stop()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('runs bot entry and restart without constructing audio or requesting voice assets', () => {
    vi.useFakeTimers()
    const hooks = {}, audio = vi.fn(), restore = vi.fn()
    vi.stubGlobal('uni', { getStorageSync: () => null, setStorageSync: vi.fn(), createInnerAudioContext: audio })
    const deps = { ref, computed, createBotPlayback, createBotGame, getLegalActions, publicBotEvents,
      enterLandscape: () => restore, appendBotResult: vi.fn(),
      getAuthSession: () => ({ uid: 'owner', userInfo: { nickname: '玩家' } }),
      onLoad: fn => { hooks.load = fn }, onShow: fn => { hooks.show = fn },
      onHide: fn => { hooks.hide = fn }, onUnload: fn => { hooks.unload = fn } }
    const script = read('../../src/pages/games/bot-match.vue').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
    const page = new Function(...Object.keys(deps), `${script}; return { newMatch, events };`)(...Object.values(deps))
    hooks.load(); hooks.show(); page.newMatch()
    expect(audio).not.toHaveBeenCalled()
    expect(page.events.value).toEqual([])
    hooks.hide(); hooks.unload()
    expect(restore).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('projects bot concealed melds as unknown opponent tiles while keeping own faces', () => {
    const deps = { ref, computed, createBotPlayback, onLoad: () => {}, onShow: () => {}, onHide: () => {}, onUnload: () => {} }
    const script = read('../../src/pages/games/bot-match.vue').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
    const page = new Function(...Object.keys(deps), `${script}; return { game, tableView };`)(...Object.values(deps))
    page.game.value = { phase: 'discard', wall: [], scores: [], players: [0,1].map(index => ({ id: `seat-${index}`, hand: ['3s'], melds: [{ type: 'concealed_kong', tiles: ['5t','5t','5t','5t'] }] })) }
    expect(page.tableView.value.players[0].melds[0].tiles).toEqual(['5t','5t','5t','5t'])
    expect(page.tableView.value.players[1].melds[0].tiles).toEqual([null,null,null,null])
    expect(page.game.value.players[1].melds[0].tiles).toEqual(['5t','5t','5t','5t'])
    expect(read('../../src/components/MahjongLandscapeTable.vue')).toContain('v-if="tile === null"')
  })
  it('does not lock bot orientation when initialization failed after authentication', () => {
    const hooks = {}, enter = vi.fn()
    const deps = { ref, computed, createAnnouncer, createBotPlayback, enterLandscape: enter,
      getAuthSession: () => ({ uid: 'owner', userInfo: { nickname: '玩家' } }),
      createBotGame: () => { throw Error('failed') }, getLegalActions: () => [], appendBotResult: () => {},
      onLoad: fn => { hooks.load = fn }, onShow: fn => { hooks.show = fn }, onHide: () => {}, onUnload: () => {} }
    vi.stubGlobal('uni', { getStorageSync: () => null, showToast: vi.fn() })
    const script = read('../../src/pages/games/bot-match.vue').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
    new Function(...Object.keys(deps), script)(...Object.values(deps))
    hooks.load(); hooks.show()
    expect(enter).not.toHaveBeenCalled()
    expect(uni.showToast).toHaveBeenCalled()
  })
  it('places every viewer below, next seat right, opposite above, prior seat left', () => {
    for (let viewer = 0; viewer < 4; viewer++) {
      expect([0, 1, 2, 3].map(offset => relativeSeat((viewer + offset) % 4, viewer))).toEqual(['bottom', 'right', 'top', 'left'])
    }
  })
  it('restores prior orientation and fullscreen once on exit', () => {
    const screen = { lockOrientation: vi.fn() }
    const navigator = { isFullscreen: () => false, setFullscreen: vi.fn() }
    const cleanup = enterLandscape({ screen, navigator }, { screen: { orientation: { type: 'portrait-secondary' } } })
    expect(screen.lockOrientation).toHaveBeenCalledWith('landscape-primary')
    expect(navigator.setFullscreen).toHaveBeenCalledWith(true)
    cleanup(); cleanup()
    expect(screen.lockOrientation.mock.calls).toEqual([['landscape-primary'], ['portrait-secondary']])
    expect(navigator.setFullscreen.mock.calls).toEqual([[true], [false]])
  })
  it('is safe without App APIs and rolls back partial entry failure', () => {
    expect(() => enterLandscape(null)()).not.toThrow()
    const screen = { lockOrientation: vi.fn() }
    const navigator = { isFullscreen: () => false, setFullscreen: vi.fn().mockImplementationOnce(() => { throw Error('denied') }) }
    expect(() => enterLandscape({ screen, navigator })()).not.toThrow()
    expect(screen.lockOrientation).toHaveBeenLastCalledWith('portrait-primary')
  })
  it('falls back to Web Screen Orientation API in H5 and includes CSS portrait rotation', () => {
    const orientation = { lock: vi.fn(() => Promise.resolve()), unlock: vi.fn() }
    const cleanup = enterLandscape(null, { screen: { orientation } })
    expect(orientation.lock).toHaveBeenCalledWith('landscape')
    cleanup(); cleanup()
    expect(orientation.unlock).toHaveBeenCalledTimes(1)
    const source = read('../../src/components/MahjongLandscapeTable.vue')
    expect(source).toContain('@media (orientation: portrait)')
    expect(source).toContain('rotate(90deg)')
  })

  it('uses the supported uni device direction in an App service without a DOM screen', () => {
    const screen = { lockOrientation: vi.fn() }
    enterLandscape({ screen }, { uni: { getDeviceInfo: () => ({ deviceOrientation: 'landscape' }) } })()
    expect(screen.lockOrientation.mock.calls).toEqual([['landscape-primary'], ['landscape-primary']])
  })
  it('renders image fallback, safe areas, 44px actions and reduced motion', () => {
    const source = read('../../src/components/MahjongLandscapeTable.vue')
    for (const text of ['@error=', 'tileLabel(', 'safe-area-inset-left', 'min-height: 44px', 'min-width: 44px', 'prefers-reduced-motion', 'relativeSeat(', '10', 'aria-live']) expect(source).toContain(text)
    expect(source).not.toContain('event-rail')
    expect(source).toContain('watch(')
    expect(source).toContain('1800')
    expect(source).toContain('v-if="!failedBack"')
    expect(source).toContain('view?.lastDiscard')
  })
  it('both routes use the shared table and restore orientation on unload', () => {
    for (const page of ['../../src/pages/rooms/match.vue', '../../src/pages/games/bot-match.vue']) {
      const source = read(page)
      expect(source).toContain('<MahjongLandscapeTable')
      expect(source).toContain('enterLandscape')
      expect(source).toContain('onUnload')
      expect(source).toContain('restoreLandscape')
    }
  })
  it('restores the App screen when a connected route unloads or connection fails', async () => {
    vi.useFakeTimers()
    for (const fail of [false, true]) {
      const screen = { lockOrientation: vi.fn() }, navigator = { isFullscreen: () => false, setFullscreen: vi.fn() }
      vi.stubGlobal('plus', { screen, navigator })
      const hooks = {}, session = { state: { status: 'connected', snapshot: null }, events: [], connect: async () => { if (fail) throw Error('offline') }, stop: vi.fn() }
      const deps = { ref, computed, enterLandscape, createAnnouncer, requireAuth: () => true,
        getRoomApi: () => ({}), getAuthSession: () => ({ uid: 'a' }), tileLabel, createRoomSession: () => session,
        onLoad: fn => { hooks.load = fn }, onShow: fn => { hooks.show = fn }, onHide: fn => { hooks.hide = fn }, onUnload: fn => { hooks.unload = fn } }
      const script = read('../../src/pages/rooms/match.vue').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
      new Function(...Object.keys(deps), script)(...Object.values(deps))
      hooks.load({ roomCode: 'ABCD2345' })
      await hooks.show()
      if (!fail) expect(navigator.setFullscreen).toHaveBeenLastCalledWith(true)
      hooks.unload()
      expect(screen.lockOrientation.mock.calls).toEqual([['landscape-primary'], ['portrait-primary']])
      expect(navigator.setFullscreen).toHaveBeenLastCalledWith(false)
      expect(vi.getTimerCount()).toBe(0)
    }
  })
  it('keeps discard intents on the hand and expires both seat and center alerts without replay', async () => {
    vi.useFakeTimers()
    const props = reactive({ view: { players: [{uid:'a',handCount:13},{uid:'b',hand:['3s','2t','9w','1w']}] }, events: [], legalActions: [{type:'discard',tile:'2t'},{type:'pass'}] })
    let unmount
    const deps = { computed, reactive, ref, watch, relativeSeat, tileImage, tileLabel, backImage, describeAnnouncement, announcementType, defineProps: () => props, defineEmits: () => {}, onUnmounted: fn => { unmount = fn } }
    const script = read('../../src/components/MahjongLandscapeTable.vue').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
    const scope = effectScope()
    const table = scope.run(() => new Function(...Object.keys(deps), `${script}; return { hand, decisions, viewer, alertVisible, seatAlert };`)(...Object.values(deps)))
    expect(table.viewer.value).toBe(1)
    expect(table.hand.value).toEqual(['1w','9w','2t','3s'])
    expect(props.view.players[1].hand).toEqual(['3s','2t','9w','1w'])
    expect(table.decisions.value).toEqual([{type:'pass'}])
    props.events = [{ sequence:1, type:'pung', actorUid:'a', tile:'2t' }]
    await nextTick()
    expect(table.alertVisible.value).toBe(true)
    expect(table.seatAlert(0)).toBe('碰 2筒')
    vi.advanceTimersByTime(1800)
    expect(table.alertVisible.value).toBe(false)
    expect(table.seatAlert(0)).toBe('')
    props.events = [{ sequence:1, type:'pung', actorUid:'a', tile:'2t' }]
    await nextTick()
    expect(table.alertVisible.value).toBe(false)
    unmount(); scope.stop()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('shows transient seat chat bubbles, tracks unread badges, opens avatar cards, and cleans bubble timers', async () => {
    vi.useFakeTimers()
    const emitted = []
    const props = reactive({
      view: {
        hostUid: 'a',
        scores: ['12', '-6', '0', '-6'],
        players: [
          { uid: 'a', name: '甲', hand: ['1w'], melds: [], missingSuit: 's' },
          { uid: 'b', name: '乙', handCount: 13, melds: [], missingSuit: 'w' },
          { uid: 'c', name: '丙', handCount: 13, melds: [], missingSuit: 't' },
          { uid: 'd', name: '丁', handCount: 13, melds: [], missingSuit: 'w' },
        ],
      },
      events: [{ sequence: 1, type: 'room_chat', actorSeat: 1, nickname: '乙', text: '历史消息' }],
      legalActions: [],
      friendStateMap: { b: 'accepted' },
    })
    let unmount
    const deps = {
      computed, reactive, ref, watch, relativeSeat, tileImage, tileLabel, backImage,
      describeAnnouncement, announcementType,
      defineProps: () => props,
      defineEmits: () => (event, payload) => emitted.push([event, payload]),
      onUnmounted: fn => { unmount = fn },
    }
    const script = read('../../src/components/MahjongLandscapeTable.vue').match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*$/gm, '')
    const scope = effectScope()
    const table = scope.run(() => new Function(...Object.keys(deps), `${script}; return { seatBubbles, unreadChatCount, showChat, toggleChat, openPlayerCard, selectedPlayer, selectedFriendState, selectedPlayerRecentChats, chatDraft, submitChat };`)(...Object.values(deps)))
    // Reconnect history does not trigger bubble or unread badge.
    expect(table.seatBubbles[1]).toBeUndefined()
    expect(table.unreadChatCount.value).toBe(0)

    // New chat event triggers bubble + unread count and does not hijack center alerts.
    props.events = [...props.events, { sequence: 2, type: 'room_chat', actorSeat: 1, nickname: '乙', text: '快点出牌嘛' }]
    await nextTick()
    expect(table.seatBubbles[1]).toBe('快点出牌嘛')
    expect(table.unreadChatCount.value).toBe(1)

    // Clicking seat 1 opens their profile card with recent chats & friend status.
    table.openPlayerCard(1)
    expect(table.selectedPlayer.value.name).toBe('乙')
    expect(table.selectedFriendState.value).toBe('accepted')
    expect(table.selectedPlayerRecentChats.value[0].text).toBe('快点出牌嘛')

    // Opening chat clears unread badge, and sending emits trimmed chat text.
    table.toggleChat()
    expect(table.showChat.value).toBe(true)
    expect(table.unreadChatCount.value).toBe(0)
    table.chatDraft.value = '  巴适得很  '
    table.submitChat()
    expect(emitted).toContainEqual(['chat', '巴适得很'])

    vi.advanceTimersByTime(3600)
    expect(table.seatBubbles[1]).toBeUndefined()
    unmount(); scope.stop()
    expect(vi.getTimerCount()).toBe(0)
  })
})
