<template>
  <MahjongLandscapeTable :view="view ? { ...view, countdown } : null" :events="events" :announcement="voice" :legal-actions="view?.legalActions || []" :busy="busy || syncStatus !== 'connected'" @toggle-mute="toggleMute" @action="onAction">
    <template #tools><button @click="backToRoom">返回房间</button></template>
    <template #actions><button v-if="pendingAction" :disabled="busy || syncStatus !== 'connected'" @click="onAction(pendingAction.action)">重试未确认操作</button></template>
    <template #status><text class="connection" role="status" aria-live="polite">{{ message || (syncStatus === 'connected' ? (busy ? '正在同步操作，等待确认' : `房间 ${roomCode} · 已同步`) : '正在同步，等待连接恢复') }}</text></template>
  </MahjongLandscapeTable>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { createRoomSession } from '../../features/rooms/room-session.js'
import { requireAuth } from '../../features/auth/require-auth.js'
import MahjongLandscapeTable from '../../components/MahjongLandscapeTable.vue'
import { enterLandscape } from '../../features/games/landscape.js'
import { createAnnouncer } from '../../features/games/announcer.js'

const roomCode = ref(''), view = ref(null), events = ref([]), busy = ref(false), message = ref('')
const syncStatus = ref('stopped'), countdown = ref(0), pendingAction = ref(null)
const voice = ref(null)
let announcer, announcedSequence = -1
function toggleMute() { announcer?.setMuted(!voice.value?.muted) }
let session, timer, active = false, generation = 0, restoreLandscape = () => {}
function sync() {
  if (!active || !session) return
  view.value = session.state.snapshot
  events.value = [...session.events]
  for (const { sequence, type, tile } of events.value) {
    if (sequence > announcedSequence && announcer) {
      announcer.handle({ sequence, type, tile })
      announcedSequence = sequence
    }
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
  catch { if (active && token === generation) message.value = '操作尚未确认，正在同步，请稍后重试' }
  finally { if (active && token === generation) { busy.value = false; sync() } }
}
function stop() { active = false; generation++; busy.value = false; clearInterval(timer); timer = null; session?.stop(); announcer?.dispose(); announcer = null; restoreLandscape() }
function backToRoom() {
  uni.redirectTo({ url: `/pages/rooms/lobby?roomCode=${encodeURIComponent(roomCode.value)}` })
}
onLoad(options => { roomCode.value = String(options.roomCode || '') })
onShow(async () => {
  active = true
  const token = ++generation
  message.value = ''
  try {
    requireAuth()
    announcer?.dispose()
    announcer = createAnnouncer()
    voice.value = announcer.state
    restoreLandscape = enterLandscape()
    session ||= createRoomSession()
    clearInterval(timer)
    timer = setInterval(sync, 250)
    await session.connect(roomCode.value)
  } catch { if (active && token === generation) { message.value = '对局连接失败，请返回房间重试或重新登录'; announcer?.dispose(); announcer = null; restoreLandscape() } }
  finally { if (active && token === generation) sync() }
})
onHide(stop)
onUnload(stop)
</script>

<style scoped>
.connection { display: block; font-size: 11px; text-align: center; min-height: 15px; }button { margin: 0; min-width: 44px; min-height: 44px; line-height: 44px; padding: 0 10px; font-size: 13px; background: #F5EBD5; color: #124B39; }
</style>
