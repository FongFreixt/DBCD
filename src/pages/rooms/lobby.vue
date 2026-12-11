<template>
  <view class="page lobby">
    <text class="heading">四人联机</text>
    <text class="hint">真人用房间码入座，空位也可以加入人机。</text>
    <view v-if="!view" class="entry">
      <view class="entry-block create-block" :class="{ highlighted: entryMode === 'create' }"><view class="block-head"><text class="block-number">01</text><view><text class="block-title">我来开桌</text><text class="block-hint">设置底分，生成房间码分享给朋友。</text></view></view><label>每番底分<input v-model.number="baseScore" type="number" /></label><button type="primary" :disabled="busy" @click="create">创建房间</button></view>
      <view class="entry-block" :class="{ highlighted: entryMode === 'join' }"><view class="block-head"><text class="block-number">02</text><view><text class="block-title">加入朋友的牌桌</text><text class="block-hint">输入房主发来的 8 位房间码。</text></view></view><label>房间码<input v-model="roomCode" maxlength="8" :focus="entryMode === 'join'" placeholder="输入房间码" /></label><button :disabled="busy" @click="join">加入房间</button></view>
    </view>
    <template v-else>
      <view class="room-ticket"><view class="ticket-row"><view><text class="ticket-label">分享房间码，邀请朋友入座</text><text class="room-code">{{ view.code }}</text></view><button class="copy-code" size="mini" @click="copyCode">复制房间码</button></view><text class="ticket-rule">底分 {{ view.baseScore }} · 血战到底</text></view>
      <view class="seats">
        <view v-for="(seat, index) in seats" :key="index" class="seat" :class="{ occupied: seat }">
          <text class="seat-title">{{ ['东', '南', '西', '北'][index] }}</text>
          <view v-if="seat" class="seat-person"><cloud-image v-if="seat.avatarUrl" :src="seat.avatarUrl" width="66rpx" height="66rpx" border-radius="50%" mode="aspectFill" /><view v-else class="seat-avatar-fallback">{{ seatName(seat).slice(0, 1) }}</view><text class="seat-name">{{ seatName(seat) }}</text></view>
          <text v-else class="seat-name">等待入座</text>
          <text class="seat-state">{{ seat ? (seat.isBot ? '人机 · 已准备' : seat.ready ? '已准备' : '未准备') : '空位' }}{{ seat?.uid === view.hostUid ? ' · 房主' : '' }}</text>
          <button v-if="seat?.isBot && view.hostUid === uid && view.status === 'lobby'" class="bot-remove" :disabled="busy" @click="removeBot(seat.uid)">移除人机</button>
        </view>
      </view>
      <view class="room-actions">
        <button v-if="view.status !== 'lobby'" type="primary" :disabled="syncStatus !== 'connected'" @click="enterMatch">{{ view.paused ? '返回对局（已暂停）' : '返回对局' }}</button>
        <button v-if="view.status === 'playing' && view.hostUid === uid" :disabled="busy || syncStatus !== 'connected'" @click="togglePause">{{ view.paused ? '继续对局' : '暂停对局' }}</button>
        <button v-if="view.status === 'playing' && view.hostUid === uid" class="leave-room" :disabled="busy || syncStatus !== 'connected'" @click="confirmEndMatch">结束对局</button>
        <button v-if="view.status === 'finished' && view.hostUid === uid" :disabled="busy || syncStatus !== 'connected'" @click="rematch">再来一局</button>
        <button v-if="view.status === 'lobby'" :type="ownSeat?.ready ? 'default' : 'primary'" :disabled="busy || syncStatus !== 'connected'" @click="ready">{{ ownSeat?.ready ? '取消准备' : '准备' }}</button>
        <button v-if="view.status === 'lobby' && view.hostUid === uid && view.seats.length < 4" :disabled="busy || syncStatus !== 'connected'" @click="addBot">加入人机</button>
        <button v-if="view.hostUid === uid" :type="canStart ? 'primary' : 'default'" :disabled="!canStart || busy" @click="start">开始对局</button>
        <button v-if="view.status === 'lobby' || view.status === 'finished'" class="leave-room" :disabled="busy || syncStatus !== 'connected'" @click="leave">退出房间</button>
      </view>
      <text class="hint">四个座位都准备好后，房主可以开始对局。真人入座时可替换人机。</text>
    </template>
    <text class="sync-status" :class="{ connected: syncStatus === 'connected', disconnected: syncStatus === 'offline' || syncStatus === 'auth-required' }" role="status" aria-live="polite">{{ syncStatus === 'connected' ? '已同步' : syncStatus === 'offline' ? explain(session?.state.error) : syncStatus === 'auth-required' ? '登录已失效，请重新登录' : '正在同步' }}</text>
    <button v-if="syncStatus === 'offline' && roomCode" :disabled="busy" @click="resumeOrJoin">立即重连</button>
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
import CloudImage from '../../uni_modules/uni-id-pages/components/cloud-image/cloud-image.vue'

const roomCode = ref(''), baseScore = ref(6), busy = ref(false), message = ref(''), entryMode = ref('')
const view = ref(null), syncStatus = ref('stopped'), uid = ref('')
const seats = computed(() => Array.from({ length: 4 }, (_, index) => view.value?.seats?.[index] || null))
const ownSeat = computed(() => view.value?.seats?.find(seat => seat.uid === uid.value))
const canStart = computed(() => syncStatus.value === 'connected' && view.value?.status === 'lobby' && view.value?.hostUid === uid.value &&
  view.value?.seats?.length === 4 && view.value.seats.every(seat => seat.ready))
let api, session, timer, active = false, moving = false, generation = 0, stayInRoom = false, lastViewKey = ''
function copyCode() {
  if (!view.value?.code) return
  uni.setClipboardData({ data: view.value.code, success: () => uni.showToast({ title: '房间码已复制', icon: 'none' }) })
}
function seatName(seat) {
  const name = seat.nickname || (seat.uid === uid.value ? getAuthSession().userInfo?.nickname : '')
  return name || '牌友'
}
function explain(error) {
  const code = error?.errCode || error?.code
  const known = ({ ROOM_NOT_FOUND: '房间不存在，请核对房间码', INVALID_ROOM_CODE: '请输入 8 位有效房间码（大写字母或 2–9）',
    ROOM_FULL: '房间已满，请联系房主确认', ROOM_ALREADY_STARTED: '房间已开局，请确认是否为原来的房间',
    ROOM_NOT_READY: '请等待四位玩家全部准备', HOST_REQUIRED: '只有房主可以执行此操作', NOT_IN_ROOM: '尚未加入这个房间',
    BOT_NOT_FOUND: '人机座位不存在，请刷新房间', ROUND_NOT_FINISHED: '当前对局尚未结束',
    ROOM_PAUSED: '对局已暂停', ROOM_ALREADY_PAUSED: '对局已处于暂停状态', ROOM_NOT_PAUSED: '当前对局未暂停',
    ROOM_ALREADY_FINISHED: '本局已经结束',
    RATE_LIMITED: '操作太频繁，请稍后重试', AUTH_REQUIRED: '请先登录', UNAUTHORIZED: '登录已失效，请重新登录',
    INTERNAL_ERROR: '云端房间服务异常，请检查 mahjong-room 上传与云函数日志' })[code]
  if (known) return known
  const detail = [code, error?.errMsg || error?.message].filter(Boolean).map(value => String(value).replace(/\s+/g, ' ').slice(0, 80))
  return detail.length ? `连接中断（${[...new Set(detail)].join('：')}），正在重试` : '连接中断，正在重试；请检查手机网络与云空间'
}
function snapshotKey(snap) {
  if (!snap) return ''
  const seatSummary = (snap.seats || []).map(s => `${s.uid}:${s.ready}:${s.nickname || ''}:${s.avatarUrl || ''}:${s.isBot || ''}`).join('|')
  return `${snap.code}|${snap.status}|${snap.hostUid}|${snap.version}|${Boolean(snap.paused)}|${snap.endedReason || ''}|${seatSummary}`
}
function sync() {
  if (!active || !session) return
  const snap = session.state.snapshot
  const nextKey = snapshotKey(snap)
  if (nextKey !== lastViewKey) {
    lastViewKey = nextKey
    view.value = snap ? { ...snap } : null
  }
  syncStatus.value = session.state.status
  if (syncStatus.value === 'connected' && message.value === '连接中断，正在重试；请检查手机网络与云空间') message.value = ''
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
      message.value = session?.state.status === 'offline' ? '' : explain(error)
      if (['UNAUTHORIZED', 'AUTH_REQUIRED'].includes(error?.code)) uni.navigateTo({ url: '/pages/account/login' })
    }
  }
  finally { if (token === generation) { busy.value = false; sync() } }
}
async function connect(code, token, snapshot) {
  if (!active || token !== generation) return
  roomCode.value = code
  await (snapshot ? session.connect(code, snapshot) : session.connect(code))
  sync()
}
function create() {
  if (!Number.isSafeInteger(baseScore.value) || baseScore.value <= 0) { message.value = '底分必须为正整数'; return }
  return run(async token => { const room = await api.createRoom({ baseScore: baseScore.value }); await connect(room.code, token, room) })
}
function join() {
  roomCode.value = roomCode.value.trim().toUpperCase()
  if (!/^[A-Z2-9]{8}$/.test(roomCode.value)) { message.value = explain({ code: 'INVALID_ROOM_CODE' }); return }
  return run(async token => { const room = await api.joinRoom({ roomCode: roomCode.value }); await connect(roomCode.value, token, room) })
}
function resumeOrJoin() {
  return run(async token => {
    try { await connect(roomCode.value, token) }
    catch (error) {
      if ((error?.code || error?.errCode) !== 'NOT_IN_ROOM') throw error
      const room = await api.joinRoom({ roomCode: roomCode.value })
      await connect(roomCode.value, token, room)
    }
  })
}
function ready() {
  if (!ownSeat.value || syncStatus.value !== 'connected') return
  return run(async token => {
    const room = await api.setReady({ roomCode: roomCode.value, ready: !ownSeat.value.ready })
    await connect(roomCode.value, token, room)
  })
}
function addBot() {
  if (view.value?.status !== 'lobby' || view.value.hostUid !== uid.value) return
  return run(async token => { const room = await api.addBot({ roomCode: roomCode.value }); await connect(roomCode.value, token, room) })
}
function removeBot(botUid) {
  if (view.value?.status !== 'lobby' || view.value.hostUid !== uid.value) return
  return run(async token => { const room = await api.removeBot({ roomCode: roomCode.value, botUid }); await connect(roomCode.value, token, room) })
}
function start() {
  if (!canStart.value) return
  return run(async token => {
    stayInRoom = false
    const room = await api.startRoom({ roomCode: roomCode.value })
    await connect(roomCode.value, token, room)
  })
}
function togglePause() {
  if (view.value?.status !== 'playing' || view.value.hostUid !== uid.value) return
  const paused = Boolean(view.value.paused)
  return run(async token => {
    const room = await (paused ? api.resumeMatch({ roomCode: roomCode.value }) : api.pauseMatch({ roomCode: roomCode.value }))
    await connect(roomCode.value, token, room)
  })
}
function endMatch() {
  if (view.value?.status !== 'playing' || view.value.hostUid !== uid.value) return
  return run(async token => {
    const room = await api.endMatch({ roomCode: roomCode.value })
    await connect(roomCode.value, token, room)
  })
}
function confirmEndMatch() {
  if (view.value?.status !== 'playing' || view.value.hostUid !== uid.value || busy.value) return
  uni.showModal({
    title: '结束对局',
    content: '确定立即结束当前对局并结算已发生的胡杠得分吗？',
    success: result => { if (result.confirm) endMatch() },
  })
}
function rematch() {
  if (view.value?.status !== 'finished' || view.value.hostUid !== uid.value) return
  return run(async token => {
    stayInRoom = false
    const room = await api.rematch({ roomCode: roomCode.value })
    await connect(roomCode.value, token, room)
  })
}
function leave() {
  if (!roomCode.value || !view.value) return
  return run(async () => {
    await api.leaveRoom({ roomCode: roomCode.value })
    session?.stop()
    try { uni.removeStorageSync('mahjong-current-room') } catch {}
    lastViewKey = ''
    view.value = null
    roomCode.value = ''
    syncStatus.value = 'stopped'
  })
}
function stop() { active = false; generation++; busy.value = false; clearInterval(timer); timer = null; session?.stop() }
onLoad(options => { roomCode.value = String(options.roomCode || ''); stayInRoom = options.stayInRoom === '1'; entryMode.value = String(options.mode || '') })
onShow(async () => {
  active = true; moving = false
  clearInterval(timer)
  // The session is framework-independent: copy its confirmed state into Vue refs.
  timer = setInterval(sync, 250)
  if (roomCode.value) await resumeOrJoin()
})
onHide(stop)
onUnload(stop)
</script>

<style scoped>
.lobby { box-sizing: border-box; min-height: 100vh; max-width: 960rpx; margin: 0 auto; padding: 42rpx 28rpx calc(56rpx + env(safe-area-inset-bottom)); color: var(--mahjong-ink); background: linear-gradient(180deg, #F5F8EF 0, var(--mahjong-mist) 460rpx); font-family: 'PingFang SC', 'Microsoft YaHei', sans-serif; }
.heading { display: block; color: var(--mahjong-felt); font-size: 48rpx; font-weight: 800; letter-spacing: -0.02em; }
.hint { display: block; margin: 12rpx 0 28rpx; color: var(--mahjong-muted); font-size: 27rpx; line-height: 1.55; }
.entry { display: flex; flex-direction: column; gap: 22rpx; margin: 28rpx 0; }
.entry-block { padding: 30rpx; border: 1rpx solid var(--mahjong-line); border-radius: 26rpx; background: var(--mahjong-surface); box-shadow: var(--mahjong-shadow); transition: border-color .22s ease, box-shadow .22s ease; }
.create-block { border-color: #ABC9B2; background: linear-gradient(155deg, #FFFFFF, #F3F8EF); }
.entry-block.highlighted { border-color: var(--mahjong-felt); box-shadow: 0 14rpx 32rpx rgba(25, 93, 67, .15); }
.ticket-row { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.copy-code { flex: none; min-height: 68rpx; padding: 0 22rpx; border: 1rpx solid rgba(246, 215, 147, .58); border-radius: 999rpx; color: #F6D793; background: rgba(255, 255, 255, .14); font-size: 24rpx; font-weight: 700; }
.copy-code:active { background: rgba(246, 215, 147, .24); }
.leave-room { color: var(--mahjong-danger); border-color: #E3C2BC; background: #FFF8F6; }
.block-head { display: flex; align-items: flex-start; gap: 18rpx; }
.block-number { display: flex; flex: none; align-items: center; justify-content: center; width: 64rpx; height: 64rpx; border-radius: 18rpx; color: #EECF8A; background: linear-gradient(155deg, #217353, var(--mahjong-felt)); font-size: 25rpx; font-weight: 900; }
.block-title, .block-hint { display: block; }
.block-title { color: var(--mahjong-felt); font-size: 31rpx; font-weight: 800; }
.block-hint { margin-top: 6rpx; color: var(--mahjong-muted); font-size: 25rpx; line-height: 1.5; }
.entry label { display: block; margin: 28rpx 0 18rpx; color: var(--mahjong-ink); font-size: 26rpx; font-weight: 700; }
.entry input { box-sizing: border-box; height: 96rpx; margin-top: 12rpx; padding: 18rpx 22rpx; border: 1rpx solid #C9D9CC; border-radius: 16rpx; background: #F8FAF6; color: var(--mahjong-felt); font-size: 30rpx; font-variant-numeric: tabular-nums; }
.entry button { width: 100%; min-height: 96rpx; margin: 0; font-size: 29rpx; font-weight: 800; }
.room-ticket { position: relative; overflow: hidden; padding: 34rpx; border: 1rpx solid rgba(231, 184, 107, .35); border-radius: 28rpx; color: #fff; background: linear-gradient(135deg, #124835, #1E6349 68%, #2E7854); box-shadow: 0 20rpx 40rpx rgba(16, 62, 42, .22); }
.room-ticket::after {
  content: '';
  position: absolute;
  inset: -40% -20%;
  background: linear-gradient(115deg, transparent 36%, rgba(246, 215, 147, .22) 50%, transparent 64%);
  transform: translateX(-85%);
  animation: ticket-sheen 1.1s cubic-bezier(.16, 1, .3, 1) .15s both;
  pointer-events: none;
}
.ticket-label, .ticket-rule, .room-code { display: block; position: relative; z-index: 1; }
.ticket-label { color: #DDEBDD; font-size: 25rpx; }
.room-code { margin: 14rpx 0; color: #F6D793; font-size: 54rpx; font-weight: 900; letter-spacing: 5rpx; font-variant-numeric: tabular-nums; text-shadow: 0 4rpx 12rpx rgba(0, 0, 0, .2); }
.ticket-rule { color: #E8F1E5; font-size: 25rpx; }
.seats { display: grid; grid-template-columns: 1fr 1fr; gap: 16rpx; margin: 28rpx 0; }
.seat { display: flex; flex-direction: column; align-items: flex-start; gap: 10rpx; min-height: 166rpx; padding: 24rpx; border: 1rpx dashed #B4C7B5; border-radius: 22rpx; background: rgba(255, 252, 245, .82); overflow-wrap: anywhere; transition: border-color .22s ease, background .22s ease, transform .22s cubic-bezier(.16, 1, .3, 1); }
.seat.occupied { border-style: solid; border-color: #A2C7AA; background: linear-gradient(160deg, #F5FAF3, #E6F2E4); box-shadow: 0 8rpx 20rpx rgba(24, 72, 49, .08); animation: seat-settle .32s cubic-bezier(.16, 1, .3, 1) both; }
.seat-title { display: inline-block; padding: 5rpx 13rpx; border-radius: 999rpx; color: var(--mahjong-felt); background: #DFEBDD; font-size: 24rpx; font-weight: 800; }
.seat-name { color: var(--mahjong-ink); font-size: 30rpx; font-weight: 800; line-height: 1.25; }
.seat-person { display: flex; align-items: center; gap: 12rpx; max-width: 100%; }
.seat-avatar-fallback { display: flex; flex: none; align-items: center; justify-content: center; width: 66rpx; height: 66rpx; border-radius: 50%; color: #fff; background: linear-gradient(155deg, #217353, var(--mahjong-felt)); font-size: 28rpx; font-weight: 800; }
.seat-state { color: var(--mahjong-muted); font-size: 25rpx; line-height: 1.4; }
.bot-remove { width: 100%; min-height: 76rpx; margin: 8rpx 0 0; font-size: 24rpx; }
.room-actions { display: flex; flex-direction: column; gap: 14rpx; margin: 26rpx 0 18rpx; }
.room-actions button { width: 100%; min-height: 96rpx; margin: 0; font-size: 29rpx; font-weight: 800; }
button:focus-visible, input:focus-visible { outline: 3px solid #E7B86B; outline-offset: 3px; }
.sync-status { display: block; width: fit-content; max-width: 100%; margin-top: 22rpx; padding: 9rpx 18rpx; border-radius: 999rpx; color: var(--mahjong-muted); background: #E3EAE0; font-size: 25rpx; line-height: 1.5; overflow-wrap: anywhere; }
.sync-status.connected { color: #15563D; background: #DCECDD; }
.sync-status.disconnected { width: auto; border-radius: 16rpx; color: #9A3931; background: #FBEAE5; }
.message { display: block; margin-top: 20rpx; padding: 14rpx 18rpx; border-radius: 14rpx; background: #FDEEEC; border: 1rpx solid rgba(185, 77, 66, .28); color: var(--mahjong-danger); font-size: 26rpx; line-height: 1.5; }
@keyframes ticket-sheen { from { transform: translateX(-85%); } to { transform: translateX(115%); } }
@keyframes seat-settle { from { opacity: .65; transform: translateY(6rpx) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
@media (max-width: 360px) { .room-code { font-size: 46rpx; letter-spacing: 3rpx; } }
@media (prefers-reduced-motion: reduce) { .room-ticket::after, .seat.occupied { animation: none; } .seat, .entry-block { transition: none; } }
</style>
