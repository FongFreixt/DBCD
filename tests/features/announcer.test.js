import { describe, it, expect, vi } from 'vitest'
import { createAnnouncer, announcement, createSubtitleAudio } from '../../src/features/games/announcer.js'
import { createBotGame, playHumanAction, playBotTurns, publicBotEvents } from '../../src/domain/mahjong/bot-game.js'
import { readFileSync } from 'node:fs'

const tick = async () => { for (let i = 0; i < 10; i++) await Promise.resolve() }
const storage = () => { const values = new Map(); return { get: key => values.get(key), set: (key, value) => values.set(key, value) } }
describe('public move announcer', () => {
  it.each(['self_draw','discard_win','kong_discard','rob_kong'])('announces server %s as win with sequence dedup', async type => {
    const audio = { play: vi.fn().mockResolvedValue(), stop: vi.fn() }
    const announcer = createAnnouncer({ audio, storage: storage() })
    announcer.handle({ sequence: 1, type })
    announcer.handle({ sequence: 1, type })
    await tick()
    expect(announcer.state.caption).toBe('胡')
    expect(audio.play).toHaveBeenCalledExactlyOnceWith('/static/voice/sichuan/win.mp3')
    announcer.dispose()
  })
  it('maps all canonical tiles and public actions with shared captions', () => {
    for (const [suit, label] of Object.entries({ w: '万', t: '筒', s: '条' })) for (let rank = 1; rank <= 9; rank++) {
      expect(announcement({ type: 'discard', tile: `${rank}${suit}` })).toEqual({ clip: `/static/voice/sichuan/${rank}${suit}.mp3`, caption: `打出 ${rank}${label}` })
    }
    for (const [type, caption] of Object.entries({ pung: '碰', kong: '杠', win: '胡' })) expect(announcement({ type })).toEqual({ clip: `/static/voice/sichuan/${type}.mp3`, caption })
    expect(announcement({ type: 'draw', tile: '3s' })).toBe(null)
    expect(announcement({ type: 'discard', tile: 'secret' })).toBe(null)
  })
  it('distinguishes a pung upgraded to a kong and shows its separate kong payment', () => {
    expect(announcement({ type: 'kong', kind: 'added', tile: '5t', scoreDelta: '18' })?.caption)
      .toBe('续杠 5筒 · 杠分 +18')
    expect(announcement({ type: 'kong', kind: 'point', tile: '5t', scoreDelta: '6' })?.caption)
      .toBe('点杠 5筒 · 杠分 +6')
    expect(announcement({ type: 'kong', kind: 'concealed', scoreDelta: '18' })?.caption)
      .toBe('暗杠 · 杠分 +18')
  })
  it('deduplicates reconnect sequences and plays sequentially without blocking commands', async () => {
    const played = [], done = []
    const audio = { play: clip => { played.push(clip); return new Promise(resolve => done.push(resolve)) }, stop: vi.fn() }
    const announcer = createAnnouncer({ audio, storage: storage() })
    expect(announcer.handle({ sequence: 8, type: 'discard', tile: '3s' })).toBeUndefined()
    announcer.handle({ sequence: 8, type: 'discard', tile: '3s' })
    announcer.handle({ sequence: 9, type: 'pung' })
    expect(played).toEqual(['/static/voice/sichuan/3s.mp3'])
    done.shift()(); await tick()
    expect(played).toEqual(['/static/voice/sichuan/3s.mp3', '/static/voice/sichuan/pung.mp3'])
    announcer.dispose()
  })
  it('persists mute, preserves subtitles and does not replay muted events', async () => {
    const saved = storage(), audio = { play: vi.fn(), stop: vi.fn() }
    const announcer = createAnnouncer({ audio, storage: saved })
    announcer.setMuted(true)
    announcer.handle({ sequence: 1, type: 'discard', tile: '2t' })
    expect(announcer.state.caption).toBe('打出 2筒')
    expect(audio.play).not.toHaveBeenCalled()
    const restored = createAnnouncer({ audio, storage: saved })
    expect(restored.state.muted).toBe(true)
    announcer.setMuted(false)
    announcer.handle({ sequence: 1, type: 'discard', tile: '2t' })
    expect(audio.play).not.toHaveBeenCalled()
    announcer.dispose(); restored.dispose()
  })
  it('surfaces nonblocking audio failure while continuing captions and later playback', async () => {
    const audio = { play: vi.fn().mockRejectedValueOnce(Error('interrupted')).mockResolvedValue(), stop: vi.fn() }
    const announcer = createAnnouncer({ audio, storage: storage() })
    announcer.handle({ sequence: 1, type: 'kong' }); await tick()
    expect(announcer.state.caption).toBe('杠')
    expect(announcer.state.audioStatus).toBe('语音暂不可用，已显示字幕')
    announcer.handle({ sequence: 2, type: 'win' }); await tick()
    expect(audio.play).toHaveBeenCalledTimes(2)
    expect(announcer.state.caption).toBe('胡')
    announcer.dispose()
  })
  it('bounds pending clips and cancels all pending playback on dispose or mute', async () => {
    const audio = { play: vi.fn(() => new Promise(() => {})), stop: vi.fn() }
    const announcer = createAnnouncer({ audio, storage: storage() })
    for (let sequence = 1; sequence < 50; sequence++) announcer.handle({ sequence, type: 'pung' })
    expect(announcer.state.pending).toBeLessThanOrEqual(8)
    announcer.dispose(); await tick()
    expect(audio.stop).toHaveBeenCalledOnce()
    expect(announcer.state.pending).toBe(0)
    announcer.handle({ sequence: 100, type: 'win' })
    expect(audio.play).toHaveBeenCalledTimes(1)
  })
  it('uses explicit subtitle mode without attempting missing audio assets', () => {
    const announcer = createAnnouncer({ audio: createSubtitleAudio(), storage: storage() })
    announcer.handle({ sequence: 1, type: 'win' })
    expect(announcer.state.caption).toBe('胡')
    expect(announcer.state.audioStatus).toBe('四川方言录音待配置 · 字幕模式')
    announcer.dispose()
  })
  it('mute interrupts current audio and drops queued clips without replay on unmute', async () => {
    let complete
    const audio = { play: vi.fn(() => new Promise(resolve => { complete = resolve })), stop: vi.fn() }
    const announcer = createAnnouncer({ audio, storage: storage() })
    announcer.handle({ sequence: 1, type: 'pung' })
    announcer.handle({ sequence: 2, type: 'kong' })
    announcer.setMuted(true)
    expect(audio.stop).toHaveBeenCalledOnce()
    announcer.setMuted(false)
    complete(); await tick()
    expect(audio.play).toHaveBeenCalledTimes(1)
    announcer.handle({ sequence: 3, type: 'win' })
    expect(audio.play).toHaveBeenCalledTimes(2)
    announcer.dispose()
  })
})

describe('bot public event presentation', () => {
  it('never publishes a concealed kong tile, including legacy event histories', () => {
    let game = createBotGame({ humanName: '玩家', random: () => .3 })
    game.phase = 'self_action'; game.players[0].missingSuit = 'w'
    game.players[0].hand = ['1t','1t','1t','1t','2s']
    game = playHumanAction(game, { type: 'kong', kind: 'concealed', tile: '1t' })
    expect(game.publicEvents[0]).toEqual({ sequence: 1, type: 'kong', actorSeat: 0, kind: 'concealed', scoreDelta: '18' })
    game.publicEvents[0].tile = '1t'
    expect(publicBotEvents(game)[0]).not.toHaveProperty('tile')
    expect(game.publicEvents[0].tile).toBe('1t')
  })
  it('publishes claim and self-win actions using the same public event vocabulary', () => {
    for (const type of ['pung', 'kong']) {
      const game = createBotGame({ humanName: '玩家', random: () => .3 })
      game.phase = 'claim'; game.players[0].missingSuit = 'w'
      game.players[0].hand = ['1t', '1t', '1t', '2s']
      game.pending = { from: 1, tile: '1t', canPung: true, canKong: true, hadWin: false }
      const result = playHumanAction(game, type === 'kong' ? { type, kind: 'point', tile: '1t' } : { type })
      expect(result.publicEvents).toEqual([{ sequence: 1, type, actorSeat: 0, tile: '1t',
        ...(type === 'kong' ? { kind: 'point', scoreDelta: '6' } : {}) }])
    }
    let game = createBotGame({ humanName: '玩家', random: () => .3 })
    game.players[0].hand = ['1t', '2t', '3t', '4t', '5t', '6t', '7t', '8t', '9t', '1s', '2s', '3s', '5s', '5s']
    game = playHumanAction(playHumanAction(game, { type: 'select_suit', suit: 'w' }), { type: 'win' })
    expect(game.publicEvents).toEqual([{ sequence: 1, type: 'win', actorSeat: 0 }])
  })
  it('defers voice runtime on both routes without requesting missing clips', () => {
    for (const page of ['rooms/match', 'games/bot-match']) {
      const source = readFileSync(new URL(`../../src/pages/${page}.vue`, import.meta.url), 'utf8')
      expect(source).not.toMatch(/announcer|:announcement|toggle-mute|createInnerAudioContext|\.mp3/)
    }
    const bot = readFileSync(new URL('../../src/pages/games/bot-match.vue', import.meta.url), 'utf8')
    expect(bot).toContain('if (game.value)')
    expect(bot).toContain('publicBotEvents(game.value)')
    const table = readFileSync(new URL('../../src/components/MahjongLandscapeTable.vue', import.meta.url), 'utf8')
    expect(table).not.toMatch(/voice-status|announcement: Object|toggle-mute|开启语音|静音|字幕|audioStatus/)
    expect(table).toContain('seat-alert')
    expect(table).toContain('recent-actions')
  })
  it('publishes ordered public moves for the human and bots without private tile data', () => {
    let game = createBotGame({ humanName: '玩家', random: () => .4 })
    game = playHumanAction(game, { type: 'select_suit', suit: 't' })
    expect(game.log[0]).toBe('你选择定缺筒')
    const tile = game.players[0].hand.find(tile => tile.endsWith('t')) || game.players[0].hand[0]
    game = playBotTurns(playHumanAction(game, { type: 'discard', tile }))
    expect(game.publicEvents[0]).toEqual({ sequence: 1, type: 'discard', tile, actorSeat: 0 })
    expect(game.publicEvents.some(event => event.actorSeat !== 0)).toBe(true)
    expect(game.publicEvents.map(event => event.sequence)).toEqual(game.publicEvents.map((_, i) => i + 1))
    for (const event of game.publicEvents) expect(Object.keys(event).sort()).toEqual(['actorSeat', 'sequence', 'tile', 'type'])
  })
})
