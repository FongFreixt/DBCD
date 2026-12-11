import { announcement, announcementType } from './announcer.js'

const MUTE_KEY = 'mahjong-sound-muted'
const THEME_KEY = 'mahjong-table-theme'
const PLAY_TIMEOUT_MS = 2800

function readPref(key, fallback) {
  try {
    if (typeof uni !== 'undefined' && typeof uni?.getStorageSync === 'function') {
      const value = uni.getStorageSync(key)
      if (value !== undefined && value !== null && value !== '') return value
    }
  } catch { /* fallback below */ }
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      const raw = globalThis.localStorage.getItem(key)
      if (raw !== null) return JSON.parse(raw)
    }
  } catch { /* ignore storage errors */ }
  return fallback
}

function writePref(key, value) {
  try {
    if (typeof uni !== 'undefined' && typeof uni?.setStorageSync === 'function') {
      uni.setStorageSync(key, value)
    }
  } catch { /* fallback below */ }
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      globalThis.localStorage.setItem(key, JSON.stringify(value))
    }
  } catch { /* ignore storage errors */ }
}

export function resolveClipUrl(clip) {
  if (!clip || typeof clip !== 'string') return ''
  if (/^(https?:|data:|blob:|\.)/.test(clip)) return clip
  // H5 relative path works both at root "/" and under subpath/hash hosting.
  if (typeof window !== 'undefined' && typeof window.Audio === 'function' && clip.startsWith('/')) {
    return `.${clip}`
  }
  return clip
}

let sharedAudioCtx = null

function getAudioContext() {
  if (typeof globalThis === 'undefined') return null
  const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext
  if (typeof Ctor !== 'function') return null
  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') sharedAudioCtx = new Ctor()
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume?.().catch?.(() => {})
    }
    return sharedAudioCtx
  } catch {
    return null
  }
}

function playTileClack(ctx, startAt, { gain = 0.24, pitch = 1.0 } = {}) {
  // Crisp bone/ivory transient using short filtered noise burst
  const dur = 0.032
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * dur))
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < sampleCount; i++) {
    const decay = Math.exp((-i / sampleCount) * 7.5)
    data[i] = (Math.random() * 2 - 1) * decay
  }
  const noise = ctx.createBufferSource()
  noise.buffer = buffer
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(2100 * pitch, startAt)
  filter.Q.setValueAtTime(2.6, startAt)
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(gain, startAt)
  ng.gain.exponentialRampToValueAtTime(0.001, startAt + dur)
  noise.connect(filter)
  filter.connect(ng)
  ng.connect(ctx.destination)
  noise.start(startAt)
  noise.stop(startAt + dur)

  // Warm hollow bamboo/mahjong-table thump
  const osc = ctx.createOscillator()
  const og = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(320 * pitch, startAt)
  osc.frequency.exponentialRampToValueAtTime(115 * pitch, startAt + 0.065)
  og.gain.setValueAtTime(gain * 0.72, startAt)
  og.gain.exponentialRampToValueAtTime(0.001, startAt + 0.07)
  osc.connect(og)
  og.connect(ctx.destination)
  osc.start(startAt)
  osc.stop(startAt + 0.075)
}

function playTone(ctx, startAt, freq, duration, { type = 'sine', gain = 0.14 } = {}) {
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, startAt)
  g.gain.setValueAtTime(0.001, startAt)
  g.gain.linearRampToValueAtTime(gain, startAt + 0.012)
  g.gain.exponentialRampToValueAtTime(0.001, startAt + duration)
  osc.connect(g)
  g.connect(ctx.destination)
  osc.start(startAt)
  osc.stop(startAt + duration + 0.02)
}

export function playMahjongSfx(kind) {
  const ctx = getAudioContext()
  if (!ctx) return false
  const now = ctx.currentTime
  try {
    if (kind === 'select') {
      playTileClack(ctx, now, { gain: 0.09, pitch: 1.38 })
      return true
    }
    if (kind === 'discard') {
      playTileClack(ctx, now, { gain: 0.28, pitch: 1.0 })
      return true
    }
    if (kind === 'pung') {
      playTileClack(ctx, now, { gain: 0.28, pitch: 1.06 })
      playTileClack(ctx, now + 0.07, { gain: 0.3, pitch: 1.2 })
      playTone(ctx, now + 0.03, 523.25, 0.18, { type: 'triangle', gain: 0.1 })
      return true
    }
    if (kind === 'kong') {
      playTileClack(ctx, now, { gain: 0.28, pitch: 0.94 })
      playTileClack(ctx, now + 0.06, { gain: 0.3, pitch: 1.05 })
      playTileClack(ctx, now + 0.12, { gain: 0.34, pitch: 1.18 })
      playTone(ctx, now + 0.05, 392.0, 0.26, { type: 'triangle', gain: 0.12 })
      playTone(ctx, now + 0.11, 587.33, 0.32, { type: 'sine', gain: 0.12 })
      return true
    }
    if (kind === 'win') {
      // Joyful Sichuan pentatonic flourish (C5 - D5 - E5 - G5 - A5 - C6)
      const notes = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]
      notes.forEach((freq, idx) => {
        playTone(ctx, now + idx * 0.065, freq, 0.38, { type: 'triangle', gain: 0.13 })
      })
      playTileClack(ctx, now, { gain: 0.24, pitch: 1.15 })
      return true
    }
    if (kind === 'exchange') {
      for (let i = 0; i < 4; i++) {
        playTileClack(ctx, now + i * 0.055, { gain: 0.16, pitch: 0.95 + i * 0.09 })
      }
      return true
    }
    if (kind === 'chat') {
      playTone(ctx, now, 783.99, 0.11, { type: 'sine', gain: 0.075 })
      playTone(ctx, now + 0.07, 1046.5, 0.16, { type: 'sine', gain: 0.065 })
      return true
    }
  } catch {
    return false
  }
  return false
}

export function createLiveAudioAdapter({ resolveUrl = resolveClipUrl } = {}) {
  const hasWebAudio = typeof globalThis !== 'undefined' && typeof globalThis.Audio === 'function'
  const hasUniAudio = typeof uni !== 'undefined' && typeof uni?.createInnerAudioContext === 'function'
  let activeStop = null

  function stop() {
    if (activeStop) {
      const fn = activeStop
      activeStop = null
      try { fn() } catch { /* ignore stop errors */ }
    }
  }

  function unlock() {
    getAudioContext()
  }

  function play(clip) {
    stop()
    const url = resolveUrl(clip)
    if (!url) return Promise.resolve()

    if (hasWebAudio) {
      return new Promise((resolve, reject) => {
        let settled = false
        const audio = new globalThis.Audio(url)
        audio.preload = 'auto'
        const finish = (err) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          if (activeStop === cleanup) activeStop = null
          audio.onended = null
          audio.onerror = null
          if (err) reject(err)
          else resolve()
        }
        const cleanup = () => {
          try { audio.pause(); audio.currentTime = 0 } catch {}
          finish()
        }
        activeStop = cleanup
        const timer = setTimeout(() => cleanup(), PLAY_TIMEOUT_MS)
        audio.onended = () => finish()
        audio.onerror = () => finish(new Error(`audio load failed: ${url}`))
        try {
          const maybePromise = audio.play()
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(err => finish(err))
          }
        } catch (err) {
          finish(err)
        }
      })
    }

    if (hasUniAudio) {
      return new Promise((resolve, reject) => {
        let settled = false
        const ctx = uni.createInnerAudioContext()
        const finish = (err) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          if (activeStop === cleanup) activeStop = null
          try { ctx.destroy?.() } catch {}
          if (err) reject(err)
          else resolve()
        }
        const cleanup = () => {
          try { ctx.stop?.() } catch {}
          finish()
        }
        activeStop = cleanup
        const timer = setTimeout(() => cleanup(), PLAY_TIMEOUT_MS)
        ctx.onEnded?.(() => finish())
        ctx.onError?.(err => finish(err || new Error(`uni audio failed: ${url}`)))
        ctx.src = url
        try { ctx.play?.() } catch (err) { finish(err) }
      })
    }

    return Promise.resolve()
  }

  return {
    available: hasWebAudio || hasUniAudio,
    status: hasWebAudio || hasUniAudio ? '语音与牌效已开启' : '静音回退模式',
    play,
    stop,
    unlock,
  }
}

export function createTableSoundController({
  adapter = createLiveAudioAdapter(),
  sfx = playMahjongSfx,
} = {}) {
  let muted = Boolean(readPref(MUTE_KEY, false))
  let disposed = false
  let playing = false
  let generation = 0
  const queue = []

  function clearQueue() {
    generation++
    queue.length = 0
    playing = false
    try { adapter.stop?.() } catch {}
  }

  async function drain() {
    if (playing || disposed || muted || !queue.length) return
    playing = true
    const token = generation
    while (queue.length && !disposed && !muted && token === generation) {
      const clip = queue.shift()
      try {
        await adapter.play(clip)
      } catch {
        // Non-blocking: ignore autoplay/network glitches so gameplay is never interrupted.
      }
    }
    if (token === generation) playing = false
  }

  return {
    isMuted: () => muted,
    setMuted(next) {
      muted = Boolean(next)
      writePref(MUTE_KEY, muted)
      if (muted) clearQueue()
      else adapter.unlock?.()
      return muted
    },
    toggleMuted() {
      return this.setMuted(!muted)
    },
    unlock() {
      if (!muted) adapter.unlock?.()
    },
    playSelect() {
      if (disposed || muted) return
      adapter.unlock?.()
      sfx('select')
    },
    playChat() {
      if (disposed || muted) return
      adapter.unlock?.()
      sfx('chat')
    },
    playEvent(event) {
      if (disposed || muted || !event) return
      const canonical = announcementType(event.type)
      if (event.type === 'exchange_complete') {
        sfx('exchange')
        return
      }
      const item = announcement(event)
      if (!item) return
      if (['discard', 'pung', 'kong', 'win'].includes(canonical)) {
        sfx(canonical)
      }
      if (adapter.available === false) return
      if (queue.length >= 6) queue.shift()
      queue.push(item.clip)
      void drain()
    },
    dispose() {
      if (disposed) return
      disposed = true
      clearQueue()
    },
  }
}

export const TABLE_THEMES = [
  { id: 'teahouse', label: '山城茶馆' },
  { id: 'bamboo', label: '竹林清风' },
  { id: 'porcelain', label: '青花夜宴' },
]

export function readTableTheme() {
  const saved = readPref(THEME_KEY, 'teahouse')
  return TABLE_THEMES.some(t => t.id === saved) ? saved : 'teahouse'
}

export function writeTableTheme(themeId) {
  const valid = TABLE_THEMES.some(t => t.id === themeId) ? themeId : 'teahouse'
  writePref(THEME_KEY, valid)
  return valid
}
