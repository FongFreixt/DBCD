<template>
  <view class="page lobby">
    <text class="heading">四人联机</text>
    <text class="hint">各人用自己的手机入座，准备后由房主开局。</text>
    <view v-if="!view" class="entry">
      <label>每番底分<input v-model.number="baseScore" type="number" /></label>
      <button :disabled="busy" @click="create">创建房间</button>
      <label>房间码<input v-model="roomCode" maxlength="8" placeholder="输入 8 位房间码" /></label>
      <button :disabled="busy" @click="join">加入房间</button>
    </view>
    <template v-else>
      <text class="room-code">房间码 {{ view.code }}</text>
      <text class="hint">底分 {{ view.baseScore }} · 血战到底</text>
      <view class="seats">
        <view v-for="(seat, index) in seats" :key="index" class="seat">
          <text class="seat-title">{{ ['东', '南', '西', '北'][index] }}</text>
          <text>{{ seat ? seatName(seat) : '等待入座' }}</text>
          <text>{{ seat ? (seat.ready ? '已准备' : '未准备') : '空位' }}{{ seat?.uid === view.hostUid ? ' · 房主' : '' }}</text>
        </view>
      </view>
      <button v-if="view.status !== 'lobby'" :disabled="syncStatus !== 'connected'" @click="enterMatch">返回对局</button>
      <button v-if="view.status === 'lobby'" :disabled="busy || syncStatus !== 'connected'" @click="ready">{{ ownSeat?.ready ? '取消准备' : '准备' }}</button>
      <button v-if="view.hostUid === uid" :disabled="!canStart || busy" @click="start">开始对局</button>
      <text class="hint">四人全部准备后才能开始</text>
    </template>
    <text role="status" aria-live="polite">{{ syncStatus === 'connected' ? '已同步' : syncStatus === 'offline' ? '连接中断，正在重试同步' : '正在同步' }}</text>
    <text v-if="message" class="message" role="alert">{{ message }}</text>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { getRoomApi } from '../../features/rooms/room-api.js'
import { createRoomSession } from '../../features/rooms/room-session.js'
import { requireAuth } from '../../features/auth/require-auth.js'
import { getAuthSession } from '../../features/auth/session.js'

const roomCode = ref(''), baseScore = ref(6), busy = ref(false), message = ref('')
const view = ref(null), syncStatus = ref('stopped'), uid = ref('')
const seats = computed(() => Array.from({ length: 4 }, (_, index) => view.value?.seats?.[index] || null))
const ownSeat = computed(() => view.value?.seats?.find(seat => seat.uid === uid.value))
const canStart = computed(() => syncStatus.value === 'connected' && view.value?.status === 'lobby' && view.value?.hostUid === uid.value &&
  view.value?.seats?.length === 4 && view.value.seats.every(seat => seat.ready))
let api, session, timer, active = false, moving = false, generation = 0, stayInRoom = false
function seatName(seat) {
  return seat.nickname || (seat.uid === uid.value ? (getAuthSession().userInfo?.nickname || '我') : seat.uid)
}
function explain(error) {
  return ({ ROOM_NOT_FOUND: '房间不存在，请核对房间码', INVALID_ROOM_CODE: '请输入 8 位有效房间码（大写字母或 2–9）',
    ROOM_FULL: '房间已满，请联系房主确认', ROOM_ALREADY_STARTED: '房间已开局，请确认是否为原来的房间',
    ROOM_NOT_READY: '请等待四位玩家全部准备', HOST_REQUIRED: '只有房主可以开始对局',
    RATE_LIMITED: '操作太频繁，请稍后重试', AUTH_REQUIRED: '请先登录', UNAUTHORIZED: '登录已失效，请重新登录' })[error?.code] || '连接失败，请检查网络后重试'
}
function sync() {
  if (!active || !session) return
  view.value = session.state.snapshot ? { ...session.state.snapshot } : null
  syncStatus.value = session.state.status
  if (view.value && ['playing', 'finished'].includes(view.value.status) && !stayInRoom) enterMatch()
}
function enterMatch() {
  if (moving || syncStatus.value !== 'connected') return
  moving = true
  uni.redirectTo({ url: `/pages/rooms/match?roomCode=${encodeURIComponent(roomCode.value)}`, fail: () => { moving = false } })
}
async function run(operation) {
  if (busy.value || !active) return
  const token = generation
  busy.value = true; message.value = ''
  try {
    requireAuth()
    const account = getAuthSession()
    if (!account.userInfo?.nickname?.trim()) {
      uni.navigateTo({ url: '/pages/account/setup-name' }); return
    }
    uid.value = account.uid
    api ||= getRoomApi()
    session ||= createRoomSession({ api })
    await operation(token)
  } catch (error) {
    if (active && token === generation) {
      message.value = explain(error)
      if (['UNAUTHORIZED', 'AUTH_REQUIRED'].includes(error?.code)) uni.navigateTo({ url: '/pages/account/login' })
    }
  }
  finally { if (token === generation) { busy.value = false; sync() } }
}
async function connect(code, token) {
  if (!active || token !== generation) return
  roomCode.value = code
  await session.connect(code)
  sync()
}
function create() {
  if (!Number.isSafeInteger(baseScore.value) || baseScore.value <= 0) { message.value = '底分必须为正整数'; return }
  return run(async token => { const room = await api.createRoom({ baseScore: baseScore.value }); await connect(room.code, token) })
}
function join() {
  roomCode.value = roomCode.value.trim().toUpperCase()
  if (!/^[A-Z2-9]{8}$/.test(roomCode.value)) { message.value = explain({ code: 'INVALID_ROOM_CODE' }); return }
  return run(async token => { await api.joinRoom({ roomCode: roomCode.value }); await connect(roomCode.value, token) })
}
function ready() {
  if (!ownSeat.value || syncStatus.value !== 'connected') return
  return run(async token => {
    await api.setReady({ roomCode: roomCode.value, ready: !ownSeat.value.ready })
    await connect(roomCode.value, token)
  })
}
function start() {
  if (!canStart.value) return
  return run(async token => { await api.startRoom({ roomCode: roomCode.value }); await connect(roomCode.value, token) })
}
function stop() { active = false; generation++; busy.value = false; clearInterval(timer); timer = null; session?.stop() }
onLoad(options => { roomCode.value = String(options.roomCode || ''); stayInRoom = options.stayInRoom === '1' })
onShow(async () => {
  active = true; moving = false
  clearInterval(timer)
  // The session is framework-independent: copy its confirmed state into Vue refs.
  timer = setInterval(sync, 250)
  if (roomCode.value) await join()
})
onHide(stop)
onUnload(stop)
</script>

<style scoped>
.lobby { min-height: 100vh; box-sizing: border-box; padding: 36rpx 28rpx calc(40rpx + env(safe-area-inset-bottom)); color: #F5EBD5; background: #124B39; font-family: 'PingFang SC', 'Microsoft YaHei', sans-serif; }
.heading { display: block; font-size: 42rpx; font-weight: 800; }.hint { display: block; margin: 16rpx 0 28rpx; color: #C9DEC9; line-height: 1.6; }.room-code { display: block; margin-top: 32rpx; font-size: 38rpx; font-weight: 800; color: #E7B86B; letter-spacing: 3rpx; }
.entry { margin: 30rpx 0; }.entry label { display: block; margin: 24rpx 0; }.entry input { margin-top: 12rpx; padding: 20rpx; background: #F5EBD5; color: #124B39; border-radius: 8rpx; }.seats { display: grid; grid-template-columns: 1fr 1fr; gap: 16rpx; margin: 30rpx 0; }.seat { display: flex; flex-direction: column; gap: 12rpx; padding: 22rpx; border: 2rpx solid #8FB998; overflow-wrap: anywhere; }.seat-title { color: #E7B86B; font-weight: 800; }
button { margin: 18rpx 0; color: #124B39; background: #F5EBD5; }button[disabled] { color: #C9DEC9; background: #287A55; }button:focus-visible, input:focus-visible { outline: 3px solid #E7B86B; outline-offset: 3px; }.message { display: block; margin-top: 20rpx; color: #FFE0A5; }
</style>
