<template>
  <MahjongLandscapeTable :view="tableView" :events="events" :legal-actions="legal" @action="act" @chat="onChat">
    <template #tools><button @click="leave">返回</button><button @click="confirmRestart">重开</button><button class="ai-tool" :disabled="aiBusy" @click="askAi">{{ aiBusy ? '分析中…' : 'AI 建议' }}</button></template>
    <template #actions><button v-if="game?.phase === 'finished'" @click="newMatch">再开一局</button></template>
    <template #status><view class="status-bar"><text class="practice-status" :class="{ highlight: Boolean(aiMessage) }" role="status">{{ aiMessage || (game?.phase === 'finished' ? '本局结束，人机战绩已保存' : '本地练习 · 轻点选牌，再点打出') }}</text></view></template>
  </MahjongLandscapeTable>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { getAuthSession } from '../../features/auth/session.js'
import { createBotGame, getLegalActions, playHumanAction, publicBotEvents } from '../../domain/mahjong/bot-game.js'
import { createBotPlayback } from '../../features/games/bot-playback.js'
import { appendBotResult } from '../../features/games/bot-history.js'
import MahjongLandscapeTable from '../../components/MahjongLandscapeTable.vue'
import { enterLandscape } from '../../features/games/landscape.js'
import { tileLabel } from '../../features/games/tile-assets.js'
import { aiDiscardAvailability, requestAiRecommendation } from '../../features/settings/ai-provider.js'

const game = ref(null), ownerId = ref(''), events = ref([])
const aiBusy = ref(false), aiMessage = ref('')
async function askAi() {
  const current = game.value
  if (aiBusy.value) return
  const availability = aiDiscardAvailability({ phase: current?.phase, legalActions: legal.value,
    hasHand: Array.isArray(current?.players?.[0]?.hand) })
  if (availability) { aiMessage.value = availability; return }
  aiBusy.value = true; aiMessage.value = ''
  try {
    const visibleTiles = current.players.flatMap((player, index) => [
      ...player.discards,
      ...player.melds.filter(meld => index === 0 || meld.type !== 'concealed_kong').flatMap(meld => meld.tiles),
    ])
    const result = await requestAiRecommendation({
      hand: current.players[0].hand, missingSuit: current.players[0].missingSuit,
      legalTiles: legal.value.filter(item => item.type === 'discard').map(item => item.tile),
      visibleTiles,
    })
    aiMessage.value = game.value?.id === current.id && game.value.players[0].hand.join(',') === current.players[0].hand.join(',')
      ? `建议打 ${tileLabel(result.tile)}：${result.reason}` : '牌局已变化，请重新获取建议'
  } catch (error) { aiMessage.value = error.message }
  finally { aiBusy.value = false }
}
const BOT_CHAT_REPLIES = [
  '莫催嘛，我在算番数哦！',
  '这把牌巴适得很，小心点炮哈',
  '哈哈，等会儿看我清一色！',
  '茶刚泡好，慢慢打不慌',
]
let botChatTimer = null, localChatSeed = 100000
function clearBotChatTimer() {
  if (botChatTimer !== null) clearTimeout(botChatTimer)
  botChatTimer = null
}
function onChat(text) {
  const clean = String(text || '').trim().slice(0, 60)
  if (!clean || !game.value) return
  const humanName = game.value.players?.[0]?.name || '我'
  const maxSeq = events.value.reduce((best, item) => Math.max(best, Number(item.sequence) || 0), localChatSeed)
  localChatSeed = maxSeq + 1
  events.value = [...events.value, {
    sequence: localChatSeed,
    type: 'room_chat',
    actorSeat: 0,
    nickname: humanName,
    text: clean,
    at: Date.now(),
  }].slice(-120)
  clearBotChatTimer()
  const botSeat = 1 + (localChatSeed % 3)
  const botPlayer = game.value.players?.[botSeat]
  const reply = BOT_CHAT_REPLIES[localChatSeed % BOT_CHAT_REPLIES.length]
  botChatTimer = setTimeout(() => {
    botChatTimer = null
    if (!game.value) return
    const nextSeq = events.value.reduce((best, item) => Math.max(best, Number(item.sequence) || 0), localChatSeed) + 1
    localChatSeed = nextSeq
    events.value = [...events.value, {
      sequence: nextSeq,
      type: 'room_chat',
      actorSeat: botSeat,
      nickname: botPlayer?.name || `人机${botSeat}`,
      text: reply,
      at: Date.now(),
    }].slice(-120)
  }, 900)
}
function stop() { clearBotChatTimer(); playback.cancel(); restoreLandscape() }
let restoreLandscape = () => {}
const savedResults = new Set()
const playback = createBotPlayback({
  onState(state) { game.value = state; persist() },
  onEvent(event) {
    events.value = [...events.value.filter(item => item.sequence !== event.sequence), event].slice(-100)
  },
})
const storageKey = uid => `mahjong-bot-active:${uid}`
const legal = computed(() => game.value ? getLegalActions(game.value) : [])
const tableView = computed(() => game.value ? {
  phase: game.value.phase, current: game.value.current, wallCount: game.value.wall.length, scores: game.value.scores, lastDiscard: game.value.lastDiscard,
  ...(game.value.phase === 'finished' ? { settlement: game.value.settlement } : {}),
  players: game.value.players.map((player, index) => {
    const { hand, ...publicPlayer } = player
    return { ...publicPlayer, melds: player.melds.map(meld => ({ ...meld,
      tiles: index !== 0 && meld.type === 'concealed_kong' ? meld.tiles.map(() => null) : [...meld.tiles],
    })), handCount: hand.length, ...(index === 0 ? { hand: [...hand] } : {}) }
  }),
} : null)

function persist() {
  if (!ownerId.value || !game.value) return
  uni.setStorageSync(storageKey(ownerId.value), game.value)
  if (game.value.phase === 'finished' && !savedResults.has(game.value.id)) {
    appendBotResult(ownerId.value, {
      id: game.value.id, score: game.value.scores[0], won: game.value.players[0].won,
      finishedAt: game.value.finishedAt, name: game.value.players[0].name,
    })
    savedResults.add(game.value.id)
  }
}
function start() {
  const session = getAuthSession()
  if (!session.uid) { restoreLandscape(); uni.redirectTo({ url: '/pages/account/login' }); return }
  ownerId.value = session.uid
  const saved = uni.getStorageSync(storageKey(session.uid))
  game.value = saved?.players?.[0]?.id === 'seat-0' && saved.phase !== 'finished'
    ? saved : createBotGame({ humanName: session.userInfo.nickname || '玩家' })
  events.value = publicBotEvents(game.value)
  persist()
}
function act(action) {
  try {
    game.value = playHumanAction(game.value, action)
    persist()
    playback.start(game.value)
  } catch (error) { uni.showToast({ title: error?.message || '操作失败', icon: 'none' }) }
}
function newMatch() {
  if (!ownerId.value) return
  clearBotChatTimer()
  playback.cancel()
  game.value = createBotGame({ humanName: getAuthSession().userInfo.nickname || '玩家' })
  events.value = []
  persist()
  playback.start(game.value)
}
function confirmRestart() {
  uni.showModal({ title: '重新开局', content: '当前未完成的对局将被替换，确定吗？', success: result => { if (result.confirm) newMatch() } })
}
function leave() { stop(); uni.navigateBack({ fail: () => uni.switchTab({ url: '/pages/games/index' }) }) }
onLoad(() => { try { start() } catch (error) { restoreLandscape(); uni.showToast({ title: error?.message || '对局加载失败', icon: 'none' }) } })
onShow(() => { if (game.value) { restoreLandscape = enterLandscape(); playback.start(game.value, { skipHistory: true }) } })
onHide(stop)
onUnload(stop)
</script>

<style scoped>
.status-bar { display: flex; justify-content: center; margin-top: 2px; }
button { margin: 0; min-width: 44px; min-height: 32px; height: 32px; line-height: 1; padding: 0 10px; font-size: 11px; border-radius: 999px; border: 1px solid rgba(231, 184, 107, .3); background: rgba(11, 47, 35, .82); color: #F5EBD5; font-weight: 700; }
.ai-tool { background: linear-gradient(155deg, rgba(240, 200, 118, .25), rgba(201, 148, 63, .22)); border-color: rgba(242, 203, 122, .72); color: #FCE2A8; }
.practice-status { display: inline-block; max-width: 88%; padding: 1px 10px; border-radius: 999px; text-align: center; font-size: 11px; line-height: 1.45; color: rgba(245, 235, 213, .85); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.practice-status.highlight { padding: 3px 12px; background: rgba(11, 46, 34, .92); border: 1px solid rgba(231, 184, 107, .65); color: #FCE1A6; font-size: 12px; font-weight: 700; }
</style>
