<template>
  <view class="page match">
    <text class="heading">血战到底 · 房间 {{ roomCode }}</text>
    <text role="status" aria-live="polite">{{ syncStatus === 'connected' ? (busy ? '正在同步操作，等待确认' : '已同步') : '正在同步，等待连接恢复' }}</text>
    <text v-if="message" role="alert">{{ message }}</text>
    <template v-if="view">
      <text>余牌 {{ view.wallCount }} · 决策剩余 {{ countdown }} 秒{{ view.phase === 'finished' ? ' · 本局已结束' : '' }}</text>
      <view v-for="(player, index) in view.players" :key="player.uid" class="seat">
        <text>{{ ['东', '南', '西', '北'][index] }} · {{ player.hand ? '我' : player.uid }}{{ player.won ? ' · 已胡' : '' }} · {{ view.scores?.[index] || '0' }} 分</text>
        <view v-if="player.hand" class="hand"><text v-for="(tile, i) in player.hand" :key="i">{{ tileLabel(tile) }} </text></view>
        <text v-else>暗牌 {{ player.handCount }} 张</text>
        <text>弃牌：{{ (player.discards || []).map(tileLabel).join('、') || '无' }}</text>
        <text>副露：{{ (player.melds || []).map(meld => meld.tiles.map(tileLabel).join(' ')).join('；') || '无' }}</text>
      </view>
      <view class="action-dock">
        <button v-for="(action, index) in view.legalActions" :key="index" :disabled="busy || syncStatus !== 'connected'" @click="onAction(action)">{{ actionLabel(action) }}</button>
      </view>
      <button v-if="pendingAction" :disabled="busy || syncStatus !== 'connected'" @click="onAction(pendingAction.action)">重试未确认操作</button>
      <text v-for="event in events" :key="event.sequence">#{{ event.sequence }} {{ event.actorUid }} {{ actionLabel(event) }}</text>
    </template>
    <button @click="backToRoom">返回房间</button>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { createRoomSession } from '../../features/rooms/room-session.js'
import { requireAuth } from '../../features/auth/require-auth.js'

const roomCode = ref(''), view = ref(null), events = ref([]), busy = ref(false), message = ref('')
const syncStatus = ref('stopped'), countdown = ref(0), pendingAction = ref(null)
let session, timer, active = false, generation = 0
function tileLabel(tile) { return tile ? `${tile[0]}${{ w: '万', t: '筒', s: '条' }[tile[1]] || ''}` : '' }
function actionLabel(action) {
  const name = ({ select_suit: '定缺', discard: '出牌', pung: '碰', kong: '杠', win: '胡', pass: '过', draw: '摸牌', finished: '结束' })[action.type] || '公开动作'
  return `${name}${action.suit ? { w: '万', t: '筒', s: '条' }[action.suit] : ''}${action.tile ? ` ${tileLabel(action.tile)}` : ''}`
}
function sync() {
  if (!active || !session) return
  view.value = session.state.snapshot
  events.value = [...session.events]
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
function stop() { active = false; generation++; busy.value = false; clearInterval(timer); timer = null; session?.stop() }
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
    session ||= createRoomSession()
    clearInterval(timer)
    timer = setInterval(sync, 250)
    await session.connect(roomCode.value)
  } catch { if (active && token === generation) message.value = '对局连接失败，请返回房间重试或重新登录' }
  finally { if (active && token === generation) sync() }
})
onHide(stop)
onUnload(stop)
</script>

<style scoped>
.match { box-sizing: border-box; min-height: 100vh; padding: 24rpx max(24rpx, env(safe-area-inset-right)) calc(24rpx + env(safe-area-inset-bottom)) max(24rpx, env(safe-area-inset-left)); background: #124B39; color: #F5EBD5; font-family: 'PingFang SC', 'Microsoft YaHei', sans-serif; }.heading { font-size: 30rpx; font-weight: 800; }text { display: block; margin: 10rpx 0; overflow-wrap: anywhere; }.seat { padding: 18rpx 0; border-bottom: 1rpx solid #8FB998; }.hand { display: flex; flex-wrap: wrap; gap: 12rpx; font-size: 30rpx; }.action-dock { display: flex; flex-wrap: wrap; gap: 12rpx; }button { margin: 12rpx 0; background: #F5EBD5; color: #124B39; }button:focus-visible { outline: 3px solid #E7B86B; outline-offset: 3px; }
</style>
