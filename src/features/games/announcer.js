import { tileLabel } from './tile-assets.js'
import { reactive } from 'vue'

const MUTE_KEY = 'mahjong-announcer-muted'
const MAX_PENDING = 8
export const announcementType = type => ['self_draw', 'discard_win', 'kong_discard', 'rob_kong'].includes(type) ? 'win' : type
export function announcement({ type, tile, kind, scoreDelta } = {}) {
  type = announcementType(type)
  const validTile = /^[1-9][wts]$/.test(tile || '')
  if (type === 'discard') return validTile ? { clip: `/static/voice/sichuan/${tile}.mp3`, caption: `打出 ${tileLabel(tile)}` } : null
  const label = type === 'kong' ? ({ added: '续杠', point: '点杠', concealed: '暗杠' }[kind] || '杠') :
    { pung: '碰', win: '胡' }[type]
  const payment = type === 'kong' && /^(0|[1-9]\d*)$/.test(String(scoreDelta)) ? ` · 杠分 +${scoreDelta}` : ''
  return label ? { clip: `/static/voice/sichuan/${type}.mp3`, caption: `${label}${validTile ? ` ${tileLabel(tile)}` : ''}${payment}` } : null
}

// No playback adapter is enabled until authorized, reviewed recordings are packaged.
export function createSubtitleAudio() {
  return { available: false, status: '四川方言录音待配置 · 字幕模式', stop() {} }
}

const defaultStorage = () => ({
  get: key => { try { return uni.getStorageSync(key) } catch { return undefined } },
  set: (key, value) => { try { uni.setStorageSync(key, value) } catch {} },
})

export function createAnnouncer({ audio = createSubtitleAudio(), storage = defaultStorage() } = {}) {
  let muted = false
  try { muted = storage.get(MUTE_KEY) === true } catch { /* Storage is optional. */ }
  const state = reactive({ muted, caption: '', audioStatus: audio.status || '', pending: 0 })
  let lastSequence = -1, disposed = false, playing = false, generation = 0
  const queue = []
  function cancel() {
    generation++; queue.length = 0; state.pending = 0; playing = false
    try { audio.stop?.() } catch { state.audioStatus = '语音暂不可用，已显示字幕' }
  }
  async function drain() {
    if (playing || disposed || state.muted || !queue.length) return
    playing = true
    const token = generation
    while (queue.length && !disposed && !state.muted && token === generation) {
      const clip = queue.shift()
      state.pending = queue.length
      try { await audio.play(clip) }
      catch { if (!disposed && token === generation) state.audioStatus = '语音暂不可用，已显示字幕' }
    }
    if (token === generation) playing = false
  }
  return {
    state,
    handle(event) {
      if (disposed || !Number.isSafeInteger(event?.sequence) || event.sequence <= lastSequence) return
      lastSequence = event.sequence
      const item = announcement(event)
      if (!item) return
      state.caption = item.caption
      if (state.muted || audio.available === false) return
      if (queue.length >= MAX_PENDING) queue.shift()
      queue.push(item.clip); state.pending = queue.length
      void drain()
    },
    setMuted(value) {
      if (disposed) return
      state.muted = Boolean(value)
      try { storage.set(MUTE_KEY, state.muted) } catch { /* Keep the in-memory preference. */ }
      if (state.muted) cancel()
    },
    dispose() { if (!disposed) { disposed = true; cancel() } },
  }
}
