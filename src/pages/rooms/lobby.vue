<template>
  <view class="page lobby">
    <text class="heading">四人联机</text>
    <text class="hint">真人用房间码入座，空位也可以加入人机。</text>
    <view v-if="!view" class="entry">
      <view v-if="pendingInvites.length" class="invite-inbox">
        <view class="invite-inbox-head"><text class="block-title">收到好友邀请</text><text class="invite-badge">{{ pendingInvites.length }}</text></view>
        <view v-for="invite in pendingInvites" :key="invite.roomCode" class="invite-inbox-row">
          <view class="invite-inbox-copy">
            <text class="invite-inbox-name">{{ invite.fromNickname }} 邀请你入桌</text>
            <text class="invite-inbox-meta">房间 {{ invite.roomCode }} · 底分 {{ invite.baseScore }} · {{ invite.roomStatus === 'playing' ? (invite.hasBotSeat ? '对局中 · 接管人机' : '对局中') : '大厅等待中' }}</text>
          </view>
          <view class="invite-inbox-actions">
            <button size="mini" type="primary" :disabled="busy || !invite.canJoinNow" @click="joinInvitedRoom(invite)">{{ invite.canJoinNow ? '入桌' : '已满' }}</button>
            <button size="mini" @click="dismissInvite(invite)">忽略</button>
          </view>
        </view>
      </view>
      <view class="entry-block create-block" :class="{ highlighted: entryMode === 'create' }"><view class="block-head"><text class="block-number">01</text><view><text class="block-title">我来开桌</text><text class="block-hint">设置底分，生成房间码分享给朋友。</text></view></view><label>每番底分<input v-model.number="baseScore" type="number" /></label><button type="primary" :disabled="busy" @click="create">创建房间</button></view>
      <view class="entry-block" :class="{ highlighted: entryMode === 'join' }"><view class="block-head"><text class="block-number">02</text><view><text class="block-title">加入朋友的牌桌</text><text class="block-hint">输入房主发来的 8 位房间码。</text></view></view><label>房间码<input v-model="roomCode" maxlength="8" :focus="entryMode === 'join'" placeholder="输入房间码" /></label><button :disabled="busy" @click="join">加入房间</button></view>
    </view>
    <template v-else>
      <view class="room-ticket">
        <view class="ticket-row">
          <view><text class="ticket-label">分享房间码，邀请朋友入座</text><text class="room-code">{{ view.code }}</text></view>
          <view class="ticket-buttons">
            <button class="copy-code" size="mini" @click="copyCode">复制码</button>
            <button class="copy-code gold-invite" size="mini" @click="toggleFriendInvite">{{ showFriendInvite ? '收起' : '邀好友' }}</button>
          </view>
        </view>
        <text class="ticket-rule">底分 {{ view.baseScore }} · 血战到底</text>
      </view>
      <view v-if="showFriendInvite" class="friend-invite-panel">
        <text class="friend-panel-title">直接邀请好友入桌</text>
        <view v-for="friend in friends" :key="friend.uid" class="friend-invite-row">
          <view class="seat-person">
            <cloud-image v-if="friend.avatarUrl" :src="friend.avatarUrl" width="56rpx" height="56rpx" border-radius="50%" mode="aspectFill" />
            <view v-else class="seat-avatar-fallback sm">{{ (friend.nickname || '友').slice(0, 1) }}</view>
            <view><text class="friend-invite-name">{{ friend.nickname }}</text><text v-if="friend.username" class="friend-invite-sub">@{{ friend.username }}</text></view>
          </view>
          <text v-if="view.seats.some(seat => seat.uid === friend.uid)" class="friend-state-tag">已在房间</text>
          <text v-else-if="sentInviteUids[friend.uid]" class="friend-state-tag sent">已发送</text>
          <button v-else size="mini" type="primary" :disabled="invitingUid === friend.uid" @click="sendRoomInvite(friend)">{{ invitingUid === friend.uid ? '发送中' : '邀请' }}</button>
        </view>
        <text v-if="!friends.length" class="friend-empty">还没有好友，可前往「我的」页面通过用户名添加牌友。</text>
      </view>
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
import { getFriendsApi, explainSocialError } from '../../features/social/friends-api.js'
import CloudImage from '../../uni_modules/uni-id-pages/components/cloud-image/cloud-image.vue'

const roomCode = ref(''), baseScore = ref(6), busy = ref(false), message = ref(''), entryMode = ref('')
const view = ref(null), syncStatus = ref('stopped'), uid = ref('')
const friends = ref([]), pendingInvites = ref([]), showFriendInvite = ref(false), invitingUid = ref(''), sentInviteUids = ref({})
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
async function refreshSocial() {
  if (typeof getFriendsApi !== 'function') return
  const sessionInfo = getAuthSession()
  if (!sessionInfo?.uid) return
  try {
    const [friendRes, inviteRes] = await Promise.all([
      getFriendsApi().listFriends(),
      getFriendsApi().listRoomInvites(),
    ])
    if (!active) return
    friends.value = friendRes?.friends || []
    pendingInvites.value = inviteRes?.invites || []
  } catch { /* Social data loads non-blockingly. */ }
}
function toggleFriendInvite() {
  showFriendInvite.value = !showFriendInvite.value
  if (showFriendInvite.value) void refreshSocial()
}
async function sendRoomInvite(friend) {
  if (typeof getFriendsApi !== 'function' || !view.value?.code || !friend?.uid) return
  invitingUid.value = friend.uid
  try {
    await getFriendsApi().inviteFriend({ roomCode: view.value.code, targetUid: friend.uid })
    sentInviteUids.value = { ...sentInviteUids.value, [friend.uid]: true }
    try { uni.showToast({ title: `已邀请 ${friend.nickname}`, icon: 'none' }) } catch {}
  } catch (error) {
    message.value = typeof explainSocialError === 'function' ? explainSocialError(error) : explain(error)
  } finally { invitingUid.value = '' }
}
function joinInvitedRoom(invite) {
  if (!invite?.roomCode) return
  roomCode.value = invite.roomCode
  return join()
}
async function dismissInvite(invite) {
  if (!invite?.roomCode) return
  pendingInvites.value = pendingInvites.value.filter(item => item.roomCode !== invite.roomCode)
  if (typeof getFriendsApi === 'function') {
    getFriendsApi().declineRoomInvite({ roomCode: invite.roomCode }).catch(() => {})
  }
}
function stop() { active = false; generation++; busy.value = false; clearInterval(timer); timer = null; session?.stop() }
onLoad(options => { roomCode.value = String(options.roomCode || ''); stayInRoom = options.stayInRoom === '1'; entryMode.value = String(options.mode || '') })
onShow(async () => {
  active = true; moving = false
  clearInterval(timer)
  // The session is framework-independent: copy its confirmed state into Vue refs.
  timer = setInterval(sync, 250)
  void refreshSocial()
  if (roomCode.value) await resumeOrJoin()
})
onHide(stop)
onUnload(stop)
</script>

<style scoped>
.lobby { box-sizing: border-box; min-height: 100vh; max-width: 960rpx; margin: 0 auto; padding: 42rpx 28rpx calc(56rpx + env(safe-area-inset-bottom)); color: var(--mahjong-ink); background: var(--mahjong-bg); font-family: 'PingFang SC', 'Microsoft YaHei', sans-serif; }
.heading { display: block; color: var(--mahjong-ink); font-family: var(--mahjong-serif); font-size: 50rpx; font-weight: 800; letter-spacing: -0.02em; }
.hint { display: block; margin: 12rpx 0 28rpx; color: var(--mahjong-muted); font-size: 27rpx; line-height: 1.55; }
.entry { display: flex; flex-direction: column; gap: 22rpx; margin: 28rpx 0; }
.entry-block { padding: 32rpx; border: 1rpx solid var(--mahjong-line); border-radius: 26rpx; background: var(--mahjong-surface); box-shadow: var(--mahjong-shadow); transition: border-color .22s ease, box-shadow .22s ease; }
.create-block { border-color: #C7D7CC; background: var(--mahjong-surface); }
.entry-block.highlighted { border-color: var(--jade-action); box-shadow: 0 12rpx 30rpx rgba(18, 59, 43, .13); }
.ticket-row { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.ticket-buttons { display: flex; flex-direction: column; gap: 10rpx; flex: none; }
.copy-code { flex: none; min-height: 62rpx; padding: 0 22rpx; border: 1rpx solid rgba(245, 214, 142, .52); border-radius: 999rpx; color: #F5D68E; background: rgba(255, 255, 255, .12); font-size: 23rpx; font-weight: 700; }
.copy-code.gold-invite { background: linear-gradient(155deg, #F5D68E, #D59B42); color: var(--jade-house); border-color: transparent; font-weight: 800; }
.copy-code:active { background: rgba(245, 214, 142, .24); }
.invite-inbox { padding: 24rpx 26rpx; border-radius: 24rpx; border: 1.5rpx solid var(--mahjong-gold-line); background: var(--mahjong-gold-soft); box-shadow: 0 8rpx 22rpx rgba(138, 98, 30, .08); }
.invite-inbox-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12rpx; }
.invite-badge { padding: 3rpx 14rpx; border-radius: 999rpx; background: #EFE0BE; color: #63410B; font-size: 22rpx; font-weight: 800; font-variant-numeric: tabular-nums; }
.invite-inbox-row { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; padding: 14rpx 0; border-top: 1rpx solid rgba(180, 152, 96, .24); }
.invite-inbox-copy { flex: 1; min-width: 0; }
.invite-inbox-name, .invite-inbox-meta { display: block; }
.invite-inbox-name { color: var(--mahjong-ink); font-size: 26rpx; font-weight: 800; }
.invite-inbox-meta { margin-top: 4rpx; color: var(--mahjong-muted); font-size: 22rpx; font-variant-numeric: tabular-nums; }
.invite-inbox-actions { display: flex; gap: 8rpx; flex: none; }
.invite-inbox-actions button { width: auto; min-height: 60rpx; padding: 0 20rpx; font-size: 22rpx; }
.friend-invite-panel { margin-top: 20rpx; padding: 24rpx 26rpx; border-radius: 24rpx; border: 1rpx solid var(--mahjong-line); background: var(--mahjong-surface); box-shadow: var(--mahjong-shadow); }
.friend-panel-title { display: block; margin-bottom: 12rpx; color: var(--jade-brand); font-size: 27rpx; font-weight: 800; }
.friend-invite-row { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; padding: 12rpx 0; border-top: 1rpx solid var(--mahjong-line); }
.friend-invite-name, .friend-invite-sub { display: block; }
.friend-invite-name { color: var(--mahjong-ink); font-size: 26rpx; font-weight: 800; }
.friend-invite-sub { color: var(--mahjong-muted); font-size: 22rpx; }
.seat-avatar-fallback.sm { width: 56rpx; height: 56rpx; font-size: 24rpx; }
.friend-state-tag { padding: 6rpx 16rpx; border-radius: 999rpx; background: var(--mahjong-ceramic); color: var(--mahjong-muted); font-size: 22rpx; font-weight: 700; }
.friend-state-tag.sent { background: var(--jade-wash); color: var(--jade-brand); }
.friend-empty { display: block; padding: 10rpx 0; color: var(--mahjong-muted); font-size: 24rpx; line-height: 1.5; }
.leave-room { color: var(--mahjong-danger); border-color: #E5C1BC; background: var(--mahjong-danger-wash); }
.block-head { display: flex; align-items: flex-start; gap: 18rpx; }
.block-number { display: flex; flex: none; align-items: center; justify-content: center; width: 64rpx; height: 64rpx; border-radius: 18rpx; color: #F5D68E; background: linear-gradient(155deg, #1E6A4D, var(--jade-house)); font-size: 25rpx; font-weight: 900; font-variant-numeric: tabular-nums; }
.block-title, .block-hint { display: block; }
.block-title { color: var(--mahjong-ink); font-size: 31rpx; font-weight: 800; }
.block-hint { margin-top: 6rpx; color: var(--mahjong-muted); font-size: 25rpx; line-height: 1.5; }
.entry label { display: block; margin: 28rpx 0 18rpx; color: var(--mahjong-ink); font-size: 25rpx; font-weight: 700; }
.entry input { box-sizing: border-box; height: 90rpx; margin-top: 12rpx; padding: 16rpx 22rpx; border: 1rpx solid #DDD6C8; border-radius: 16rpx; background: var(--mahjong-input-bg); color: var(--mahjong-ink); font-size: 30rpx; font-variant-numeric: tabular-nums; }
.entry button { width: 100%; min-height: 96rpx; margin: 0; font-size: 29rpx; font-weight: 800; }
.room-ticket { position: relative; overflow: hidden; padding: 34rpx; border: 1rpx solid rgba(223, 200, 150, .38); border-radius: 28rpx; color: #FAF5E8; background: linear-gradient(145deg, #103526, #174E39 72%, #1D5E45); box-shadow: var(--mahjong-shadow-hero); }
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
.ticket-label { color: #CFE0D5; font-size: 24rpx; }
.room-code { margin: 14rpx 0; color: #F5D68E; font-size: 54rpx; font-weight: 900; letter-spacing: 5rpx; font-variant-numeric: tabular-nums; text-shadow: 0 4rpx 12rpx rgba(0, 0, 0, .2); }
.ticket-rule { color: #E4EFE7; font-size: 24rpx; }
.seats { display: grid; grid-template-columns: 1fr 1fr; gap: 16rpx; margin: 28rpx 0; }
.seat { display: flex; flex-direction: column; align-items: flex-start; gap: 10rpx; min-height: 168rpx; padding: 24rpx; border: 1.5rpx dashed #CFC8B8; border-radius: 24rpx; background: rgba(255, 253, 249, .62); overflow-wrap: anywhere; transition: border-color .22s ease, background .22s ease, transform .22s cubic-bezier(.16, 1, .3, 1); }
.seat.occupied { border-style: solid; border-color: #BCD3C5; background: var(--mahjong-surface); box-shadow: var(--mahjong-shadow); animation: seat-settle .32s cubic-bezier(.16, 1, .3, 1) both; }
.seat-title { display: inline-block; padding: 5rpx 14rpx; border-radius: 999rpx; color: var(--jade-brand); background: var(--jade-wash); font-size: 23rpx; font-weight: 800; }
.seat-name { color: var(--mahjong-ink); font-size: 30rpx; font-weight: 800; line-height: 1.25; }
.seat-person { display: flex; align-items: center; gap: 12rpx; max-width: 100%; }
.seat-avatar-fallback { display: flex; flex: none; align-items: center; justify-content: center; width: 66rpx; height: 66rpx; border-radius: 50%; color: #FFFDF9; background: linear-gradient(155deg, #217D5B, var(--jade-house)); font-size: 28rpx; font-weight: 800; }
.seat-state { color: var(--mahjong-muted); font-size: 24rpx; line-height: 1.4; }
.bot-remove { width: 100%; min-height: 74rpx; margin: 8rpx 0 0; font-size: 24rpx; }
.room-actions { display: flex; flex-direction: column; gap: 14rpx; margin: 26rpx 0 18rpx; }
.room-actions button { width: 100%; min-height: 96rpx; margin: 0; font-size: 29rpx; font-weight: 800; }
button:focus-visible, input:focus-visible { outline: 3px solid var(--mahjong-gold); outline-offset: 3px; }
.sync-status { display: block; width: fit-content; max-width: 100%; margin-top: 22rpx; padding: 9rpx 20rpx; border-radius: 999rpx; color: var(--mahjong-muted); background: var(--mahjong-ceramic); font-size: 24rpx; line-height: 1.5; overflow-wrap: anywhere; }
.sync-status.connected { color: var(--jade-action-dark); background: var(--jade-wash); }
.sync-status.disconnected { width: auto; border-radius: 16rpx; color: var(--mahjong-danger); background: var(--mahjong-danger-wash); }
.message { display: block; margin-top: 20rpx; padding: 14rpx 20rpx; border-radius: 16rpx; background: var(--mahjong-danger-wash); border: 1rpx solid rgba(184, 66, 55, .28); color: var(--mahjong-danger); font-size: 25rpx; line-height: 1.5; }
@keyframes ticket-sheen { from { transform: translateX(-85%); } to { transform: translateX(115%); } }
@keyframes seat-settle { from { opacity: .65; transform: translateY(6rpx) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
@media (max-width: 360px) { .room-code { font-size: 46rpx; letter-spacing: 3rpx; } }
@media (prefers-reduced-motion: reduce) { .room-ticket::after, .seat.occupied { animation: none; } .seat, .entry-block { transition: none; } }
</style>
