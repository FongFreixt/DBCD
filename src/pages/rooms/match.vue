<template>
  <MahjongLandscapeTable :view="view ? { ...view, countdown } : null" :events="events" :legal-actions="view?.legalActions || []" :busy="busy || syncStatus !== 'connected'" @action="onAction">
    <template #tools><button @click="backToRoom">返回房间</button><button :disabled="aiBusy" @click="askAi">{{ aiBusy ? '分析中' : 'AI 建议' }}</button></template>
    <template #actions><button v-if="pendingAction" :disabled="busy || syncStatus !== 'connected'" @click="onAction(pendingAction.action)">重试未确认操作</button><button v-if="canRematch" :disabled="busy || syncStatus !== 'connected'" @click="rematch">再来一局</button></template>
    <template #status><text class="connection" role="status" aria-live="polite">{{ message || aiMessage || (syncStatus === 'connected' ? (busy ? '正在同步操作，等待确认' : `房间 ${roomCode} · 已同步`) : '正在同步，等待连接恢复') }}</text></template>
  </MahjongLandscapeTable>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { getRoomApi } from '../../features/rooms/room-api.js'
import { createRoomSession } from '../../features/rooms/room-session.js'
import { requireAuth } from '../../features/auth/require-auth.js'
import { getAuthSession } from '../../features/auth/session.js'
import MahjongLandscapeTable from '../../components/MahjongLandscapeTable.vue'
import { enterLandscape } from '../../features/games/landscape.js'
import { tileLabel } from '../../features/games/tile-assets.js'
import { aiDiscardAvailability, requestAiRecommendation } from '../../features/settings/ai-provider.js'

const roomCode = ref(''), view = ref(null), events = ref([]), busy = ref(false), message = ref('')
const aiBusy = ref(false), aiMessage = ref('')
const canRematch = computed(() => view.value?.phase === 'finished' && view.value?.hostUid === getAuthSession().uid)
function visibleTableTiles(players = []) {
  return players.flatMap(player => [
    ...(player.discards || []),
    ...(player.melds || []).flatMap(meld => (meld.tiles || []).filter(Boolean)),
  ])
}
function explainActionError(error) {
  const code = error?.errCode || error?.code
  const known = ({
    MISSING_SUIT_FIRST: '请先打出定缺花色',
    DECISION_EXPIRED: '操作已超时，已自动同步最新牌面',
    NOT_YOUR_TURN: '当前还没轮到你操作',
    TILE_NOT_IN_HAND: '这张牌已不在手中，已刷新牌面',
    INVALID_EXCHANGE: '请选择同一花色的 3 张手牌',
    INVALID_ACTION: '当前阶段不能执行该操作',
    VERSION_CONFLICT: '牌局状态已更新，请重新确认操作',
    RATE_LIMITED: '操作太频繁，请稍后重试',
  })[code]
  return known || '操作尚未确认，正在同步，请稍后重试'
}
async function askAi() {
  const current = view.value
  if (aiBusy.value) return
  const own = current?.players?.find(player => Array.isArray(player.hand))
  const availability = aiDiscardAvailability({ phase: current?.phase, legalActions: current?.legalActions,
    connected: syncStatus.value === 'connected', hasHand: Boolean(own) })
  if (availability) { aiMessage.value = availability; return }
  aiBusy.value = true; aiMessage.value = ''
  try {
    const result = await requestAiRecommendation({
      hand: own.hand, missingSuit: own.missingSuit,
      legalTiles: current.legalActions.filter(item => item.type === 'discard').map(item => item.tile),
      visibleTiles: visibleTableTiles(current.players),
    })
    aiMessage.value = view.value?.version === current.version ? `建议打 ${tileLabel(result.tile)}：${result.reason}` : '牌局已变化，请重新获取建议'
  } catch (error) { aiMessage.value = error.message }
  finally { aiBusy.value = false }
}
const syncStatus = ref('stopped'), countdown = ref(0), pendingAction = ref(null)
let session, timer, active = false, generation = 0, restoreLandscape = () => {}
function sync() {
  if (!active || !session) return
  if (view.value !== session.state.snapshot) view.value = session.state.snapshot
  const nextEvents = session.events
  if (events.value.length !== nextEvents.length ||
    events.value[events.value.length - 1]?.sequence !== nextEvents[nextEvents.length - 1]?.sequence) {
    events.value = [...nextEvents]
  }
  syncStatus.value = session.state.status
  countdown.value = session.state.countdown
  pendingAction.value = session.state.pendingAction
}
async function onAction(action) {
  if (busy.value || !active || syncStatus.value !== 'connected') return
  const token = generation
  busy.value = true; message.value = ''
  try { await session.submit(action) }
  catch (error) { if (active && token === generation) message.value = explainActionError(error) }
  finally { if (active && token === generation) { busy.value = false; sync() } }
}
async function rematch() {
  if (busy.value || !active || !canRematch.value) return
  busy.value = true; message.value = ''
  try {
    await getRoomApi().rematch({ roomCode: roomCode.value })
    uni.redirectTo({ url: `/pages/rooms/lobby?roomCode=${encodeURIComponent(roomCode.value)}` })
  } catch (error) { message.value = explainActionError(error) }
  finally { busy.value = false }
}
function stop() { active = false; generation++; busy.value = false; clearInterval(timer); timer = null; session?.stop(); restoreLandscape() }
function backToRoom() {
  uni.redirectTo({ url: `/pages/rooms/lobby?roomCode=${encodeURIComponent(roomCode.value)}&stayInRoom=1` })
}
onLoad(options => { roomCode.value = String(options.roomCode || '') })
onShow(async () => {
  active = true
  const token = ++generation
  message.value = ''
  try {
    requireAuth()
    restoreLandscape = enterLandscape()
    session ||= createRoomSession()
    clearInterval(timer)
    timer = setInterval(sync, 250)
    await session.connect(roomCode.value)
  } catch { if (active && token === generation) { message.value = '对局连接失败，请返回房间重试或重新登录'; restoreLandscape() } }
  finally { if (active && token === generation) sync() }
})
onHide(stop)
onUnload(stop)
</script>

<style scoped>
.connection { display: block; font-size: 11px; text-align: center; min-height: 15px; }button { margin: 0; min-width: 44px; min-height: 44px; line-height: 44px; padding: 0 10px; font-size: 13px; background: #F5EBD5; color: #124B39; }
</style>
