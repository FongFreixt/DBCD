<template>
  <MahjongLandscapeTable :view="tableView" :events="events" :legal-actions="legal" @action="act">
    <template #tools><button @click="leave">返回</button><button @click="confirmRestart">重新开局</button><button :disabled="aiBusy" @click="askAi">{{ aiBusy ? '分析中' : 'AI 建议' }}</button></template>
    <template #actions><button v-if="game?.phase === 'finished'" @click="newMatch">再开一局</button></template>
    <template #status><text class="practice-status" role="status">{{ aiMessage || (game?.phase === 'finished' ? '本局结束，人机战绩已保存' : '本地练习 · 点击手牌打出') }}</text></template>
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
function stop() { playback.cancel(); restoreLandscape() }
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
button { margin: 0; min-width: 44px; min-height: 44px; line-height: 44px; padding: 0 10px; font-size: 13px; color: #124B39; background: #F5EBD5; }
.practice-status { display: block; text-align: center; font-size: 11px; min-height: 15px; }
</style>
