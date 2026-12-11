import { describe, it, expect, vi, afterEach } from 'vitest'
import { existsSync, statSync, readFileSync } from 'node:fs'
import { ref, computed, reactive, watch, nextTick, effectScope } from 'vue'
import {
  createTableSoundController,
  resolveClipUrl,
  TABLE_THEMES,
  readTableTheme,
  writeTableTheme,
} from '../../src/features/games/game-audio.js'
import { relativeSeat } from '../../src/features/games/landscape.js'
import { tileImage, tileLabel, backImage } from '../../src/features/games/tile-assets.js'
import { announcement as describeAnnouncement, announcementType } from '../../src/features/games/announcer.js'

const tick = async () => { for (let i = 0; i < 8; i++) await Promise.resolve() }
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('mahjong voice clips, sound fx, and table themes', () => {
  it('packages all 27 tile voices plus pung, kong, and win mp3 clips on disk', () => {
    const keys = []
    for (const suit of ['w', 't', 's']) {
      for (let rank = 1; rank <= 9; rank++) keys.push(`${rank}${suit}`)
    }
    keys.push('pung', 'kong', 'win')
    expect(keys).toHaveLength(30)
    for (const key of keys) {
      const fileUrl = new URL(`../../src/static/voice/sichuan/${key}.mp3`, import.meta.url)
      expect(existsSync(fileUrl)).toBe(true)
      expect(statSync(fileUrl).size).toBeGreaterThan(1000)
    }
  })

  it('plays discard, pung, kong, win, and exchange sounds sequentially and stops cleanly on mute', async () => {
    const played = [], done = [], sfxCalls = []
    const adapter = {
      available: true,
      play: clip => { played.push(clip); return new Promise(resolve => done.push(resolve)) },
      stop: vi.fn(),
      unlock: vi.fn(),
    }
    const ctrl = createTableSoundController({ adapter, sfx: kind => sfxCalls.push(kind) })
    ctrl.playEvent({ sequence: 1, type: 'discard', tile: '8w' })
    ctrl.playEvent({ sequence: 2, type: 'pung', tile: '8w' })
    ctrl.playEvent({ sequence: 3, type: 'kong', kind: 'point', tile: '8w' })
    ctrl.playEvent({ sequence: 4, type: 'self_draw' })
    ctrl.playEvent({ sequence: 5, type: 'exchange_complete' })

    expect(sfxCalls).toEqual(['discard', 'pung', 'kong', 'win', 'exchange'])
    expect(played).toEqual(['/static/voice/sichuan/8w.mp3'])

    done.shift()(); await tick()
    expect(played).toEqual(['/static/voice/sichuan/8w.mp3', '/static/voice/sichuan/pung.mp3'])

    ctrl.setMuted(true)
    expect(adapter.stop).toHaveBeenCalledOnce()
    done.shift()(); await tick()
    expect(played).toHaveLength(2)

    ctrl.playEvent({ sequence: 6, type: 'discard', tile: '3t' })
    expect(played).toHaveLength(2)
    ctrl.dispose()
  })

  it('resolves H5 relative clip urls and persists table theme preferences', () => {
    vi.stubGlobal('window', { Audio: function FakeAudio() {} })
    expect(resolveClipUrl('/static/voice/sichuan/win.mp3')).toBe('./static/voice/sichuan/win.mp3')

    const store = new Map()
    vi.stubGlobal('uni', {
      getStorageSync: key => store.get(key),
      setStorageSync: (key, val) => store.set(key, val),
    })
    expect(TABLE_THEMES.map(t => t.id)).toEqual(['teahouse', 'bamboo', 'porcelain'])
    expect(readTableTheme()).toBe('teahouse')
    expect(writeTableTheme('porcelain')).toBe('porcelain')
    expect(readTableTheme()).toBe('porcelain')
    expect(writeTableTheme('invalid')).toBe('teahouse')
  })

  it('triggers table audio only for unseen events and supports mute + theme cycling', async () => {
    vi.useFakeTimers()
    const eventsPlayed = [], selectCalls = []
    let mutedState = false
    const fakeSound = {
      isMuted: () => mutedState,
      toggleMuted: () => { mutedState = !mutedState; return mutedState },
      unlock: vi.fn(),
      playSelect: () => selectCalls.push(1),
      playEvent: ev => eventsPlayed.push(ev),
      dispose: vi.fn(),
    }
    const props = reactive({
      view: { players: [{ hand: ['1w', '2w'] }, {}, {}, {}], wallCount: 50 },
      events: [{ sequence: 1, type: 'discard', tile: '1w', actorSeat: 0 }],
      legalActions: [{ type: 'discard', tile: '1w' }],
    })
    let unmount
    const deps = {
      computed, reactive, ref, watch, relativeSeat, tileImage, tileLabel, backImage,
      describeAnnouncement, announcementType,
      createTableSoundController: () => fakeSound,
      TABLE_THEMES,
      readTableTheme: () => 'teahouse',
      writeTableTheme: id => id,
      defineProps: () => props,
      defineEmits: () => {},
      onUnmounted: fn => { unmount = fn },
    }
    const script = readFileSync(new URL('../../src/components/MahjongLandscapeTable.vue', import.meta.url), 'utf8')
      .match(/<script setup>([\s\S]*?)<\/script>/)[1]
      .replace(/^import .*$/gm, '')
    const scope = effectScope()
    const table = scope.run(() => new Function(
      ...Object.keys(deps),
      `${script}; return { soundMuted, toggleSound, tableTheme, cycleTheme, onTile };`,
    )(...Object.values(deps)))

    // Reconnect history (sequence 1) must NOT play audio
    expect(eventsPlayed).toHaveLength(0)

    // New events trigger audio
    props.events = [
      ...props.events,
      { sequence: 2, type: 'discard', tile: '5t', actorSeat: 1 },
      { sequence: 3, type: 'pung', tile: '5t', actorSeat: 2 },
      { sequence: 4, type: 'kong', kind: 'point', tile: '5t', actorSeat: 3 },
      { sequence: 5, type: 'self_draw', actorSeat: 0 },
    ]
    await nextTick()
    expect(eventsPlayed.map(e => e.type)).toEqual(['discard', 'pung', 'kong', 'self_draw'])

    table.onTile(0, '1w')
    expect(selectCalls).toHaveLength(1)

    expect(table.soundMuted.value).toBe(false)
    table.toggleSound()
    expect(table.soundMuted.value).toBe(true)

    expect(table.tableTheme.value).toBe('teahouse')
    table.cycleTheme()
    expect(table.tableTheme.value).toBe('bamboo')
    table.cycleTheme()
    expect(table.tableTheme.value).toBe('porcelain')
    table.cycleTheme()
    expect(table.tableTheme.value).toBe('teahouse')

    unmount(); scope.stop()
    expect(fakeSound.dispose).toHaveBeenCalledOnce()
  })
})
