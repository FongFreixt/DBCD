<template>
  <view class="page">
    <view class="intro">
      <text class="eyebrow">山城牌局 · 血战到底</text>
      <text class="heading">今晚，开一桌川麻</text>
      <text class="subheading">四个人，四部手机，打一场血战到底。</text>
    </view>
    <view class="hero">
      <image class="hero-image" src="/static/brand/mahjong-table-chongqing.png" mode="aspectFill" alt="重庆夜景中的川麻牌桌" />
      <view class="hero-shade"><text class="hero-caption">山城牌桌</text><text class="hero-title">一桌好牌，等你入座</text></view>
    </view>
    <view v-if="currentRoom" class="resume" role="button" tabindex="0" :aria-label="`返回房间 ${currentRoom}`" @click="resumeRoom" @keydown.enter="resumeRoom" @keydown.space.prevent="resumeRoom">
      <view><view class="resume-title-row"><view class="live-dot" aria-hidden="true" /><text class="resume-label">正在进行的房间</text></view><text class="resume-code">{{ currentRoom }}</text></view>
      <text class="resume-action">返回房间 ›</text>
    </view>
    <view v-if="pendingInvites.length" class="invites-box">
      <view class="invites-head"><text class="invites-title">好友对局邀请</text><text class="invites-count">{{ pendingInvites.length }} 条</text></view>
      <view v-for="invite in pendingInvites" :key="invite.roomCode" class="invite-item">
        <view class="invite-copy">
          <text class="invite-from">{{ invite.fromNickname }} 邀请你入桌</text>
          <text class="invite-meta">房间 {{ invite.roomCode }} · 底分 {{ invite.baseScore }} · {{ invite.roomStatus === 'playing' ? (invite.hasBotSeat ? '对局中 · 可接管人机' : '对局中') : '大厅等待中' }}</text>
        </view>
        <view class="invite-actions">
          <button class="invite-accept" size="mini" :disabled="!invite.canJoinNow" @click="acceptInvite(invite)">{{ invite.canJoinNow ? '立即入桌' : '已满' }}</button>
          <button class="invite-decline" size="mini" @click="declineInvite(invite)">忽略</button>
        </view>
      </view>
    </view>
    <view class="actions"><button type="primary" @click="openRoom('create')">创建房间</button><button class="join-button" @click="openRoom('join')">凭房间码加入</button></view>
    <view class="table-note"><text class="note-mark">四</text><text>四人分别登录，入座并准备后由房主开局。</text></view>
    <text v-if="message" class="message" role="alert">{{ message }}</text>
    <FloatingPillNav active="pages/table/index" />
    <LaunchSplash />
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow, onHide } from '@dcloudio/uni-app'
import { requireAuth } from '../../features/auth/require-auth.js'
import { getAuthSession } from '../../features/auth/session.js'
import { getFriendsApi } from '../../features/social/friends-api.js'
import FloatingPillNav from '../../components/FloatingPillNav.vue'
import LaunchSplash from '../../components/LaunchSplash.vue'

const currentRoom = ref(''), message = ref(''), pendingInvites = ref([])
const ROOM_HINT_TTL_MS = 5 * 60_000
let roomHintTimer = null
function clearRoomHintTimer() {
  if (roomHintTimer !== null) clearTimeout(roomHintTimer)
  roomHintTimer = null
}
function refreshRoomHint() {
  clearRoomHintTimer()
  const saved = uni.getStorageSync('mahjong-current-room')
  const age = Date.now() - saved?.updatedAt
  if (!saved || typeof saved.roomCode !== 'string' || !/^[A-Z2-9]{8}$/.test(saved.roomCode) ||
    !Number.isFinite(saved.updatedAt) || age < 0 || age >= ROOM_HINT_TTL_MS) {
    currentRoom.value = ''
    if (saved) uni.removeStorageSync('mahjong-current-room')
    return
  }
  currentRoom.value = saved.roomCode
  roomHintTimer = setTimeout(refreshRoomHint, ROOM_HINT_TTL_MS - age)
}
async function refreshInvites() {
  if (typeof getAuthSession !== 'function' || typeof getFriendsApi !== 'function') return
  const session = getAuthSession()
  if (!session?.authenticated || !session.uid) { pendingInvites.value = []; return }
  try {
    const res = await getFriendsApi().listRoomInvites()
    pendingInvites.value = res?.invites || []
  } catch { /* Invites load silently without blocking table entry. */ }
}
function acceptInvite(invite) {
  if (!invite?.roomCode) return
  navigate(`/pages/rooms/lobby?roomCode=${encodeURIComponent(invite.roomCode)}`)
}
async function declineInvite(invite) {
  if (!invite?.roomCode) return
  pendingInvites.value = pendingInvites.value.filter(item => item.roomCode !== invite.roomCode)
  if (typeof getFriendsApi === 'function') {
    getFriendsApi().declineRoomInvite({ roomCode: invite.roomCode }).catch(() => {})
  }
}
onShow(() => { uni.hideTabBar({ animation: false }); refreshRoomHint(); void refreshInvites() })
onHide(clearRoomHintTimer)
function navigate(url) {
  try { requireAuth(); uni.navigateTo({ url }) }
  catch { message.value = '请先登录后加入联机房间' }
}
function openRoom(mode = '') { navigate(mode ? `/pages/rooms/lobby?mode=${encodeURIComponent(mode)}` : '/pages/rooms/lobby') }
function resumeRoom() { if (currentRoom.value) navigate(`/pages/rooms/lobby?roomCode=${encodeURIComponent(currentRoom.value)}`) }
</script>

<style scoped>
.page { box-sizing: border-box; min-height: 100vh; max-width: 960rpx; margin: 0 auto; padding: 42rpx 28rpx 176rpx; background: var(--mahjong-bg); }
.intro { margin-bottom: 28rpx; }
.eyebrow { display: block; margin-bottom: 10rpx; color: var(--jade-brand); font-size: 22rpx; font-weight: 800; letter-spacing: 3rpx; }
.heading { display: block; color: var(--mahjong-ink); font-family: var(--mahjong-serif); font-size: 50rpx; font-weight: 800; line-height: 1.22; letter-spacing: -0.02em; }
.subheading { display: block; margin-top: 10rpx; color: var(--mahjong-muted); font-size: 27rpx; line-height: 1.5; }
.hero { position: relative; height: 520rpx; overflow: hidden; border-radius: 28rpx; background: var(--jade-house); box-shadow: var(--mahjong-shadow-hero); }
.hero-image { width: 100%; height: 100%; animation: hero-settle .72s cubic-bezier(.16, 1, .3, 1) both; }
.hero-shade { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: flex-end; padding: 34rpx; border-radius: 28rpx; box-shadow: inset 0 0 0 1rpx rgba(242, 205, 137, .24); background: linear-gradient(0deg, rgba(11, 37, 27, .92) 0%, rgba(11, 37, 27, .28) 46%, rgba(11, 37, 27, .04) 72%); }
.hero-caption { color: #F2CD89; font-size: 23rpx; font-weight: 800; letter-spacing: 2.5rpx; }
.hero-title { margin-top: 8rpx; color: #FFFDF9; font-family: var(--mahjong-serif); font-size: 40rpx; font-weight: 800; letter-spacing: -0.01em; }
.resume { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; min-height: 98rpx; margin-top: 24rpx; padding: 20rpx 26rpx; border: 1.5rpx solid #BFD3C6; border-radius: 24rpx; background: var(--mahjong-surface); box-shadow: var(--mahjong-shadow); transition: transform .16s cubic-bezier(.16, 1, .3, 1), background .18s ease, border-color .18s ease, box-shadow .18s ease; }
.resume:active { transform: scale(.985); background: var(--mahjong-ceramic); }
.resume-title-row { display: flex; align-items: center; gap: 10rpx; }
.live-dot { width: 14rpx; height: 14rpx; border-radius: 50%; background: var(--jade-action); box-shadow: 0 0 0 0 rgba(29, 110, 80, .48); animation: beacon-pulse 2s ease-out infinite; }
.resume-label, .resume-code { display: block; }
.resume-label { color: var(--mahjong-muted); font-size: 23rpx; font-weight: 600; }
.resume-code { margin-top: 4rpx; color: var(--jade-brand); font-size: 32rpx; font-weight: 900; letter-spacing: 2.5rpx; font-variant-numeric: tabular-nums; }
.resume-action { padding: 8rpx 18rpx; border-radius: 999rpx; background: var(--jade-wash); color: var(--jade-brand); font-size: 24rpx; font-weight: 800; transition: transform .18s cubic-bezier(.16, 1, .3, 1); }
.resume:hover .resume-action, .resume:active .resume-action { transform: translateX(4rpx); }
.actions { display: flex; gap: 16rpx; margin-top: 28rpx; }
.actions button { flex: 1; min-width: 0; min-height: 96rpx; margin: 0; font-size: 29rpx; font-weight: 800; }
.join-button { color: var(--jade-brand); border-color: #C4CBBF; background: var(--mahjong-surface); box-shadow: var(--mahjong-shadow); }
.join-button:active { background: var(--mahjong-ceramic); }
.table-note { display: flex; align-items: center; gap: 16rpx; margin-top: 26rpx; padding: 18rpx 22rpx; border-radius: 20rpx; background: var(--mahjong-ceramic); color: var(--mahjong-muted); font-size: 25rpx; line-height: 1.5; }
.note-mark { display: flex; flex: none; align-items: center; justify-content: center; width: 48rpx; height: 48rpx; border-radius: 50%; color: var(--jade-brand); background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); font-weight: 800; font-family: var(--mahjong-serif); }
.message { display: block; margin-top: 22rpx; padding: 14rpx 20rpx; border-radius: 16rpx; background: var(--mahjong-danger-wash); border: 1rpx solid rgba(184, 66, 55, .28); color: var(--mahjong-danger); font-size: 25rpx; }
.invites-box { margin-top: 24rpx; padding: 22rpx 24rpx; border-radius: 24rpx; border: 1.5rpx solid var(--mahjong-gold-line); background: var(--mahjong-gold-soft); box-shadow: 0 8rpx 22rpx rgba(138, 98, 30, .09); }
.invites-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12rpx; }
.invites-title { color: var(--jade-house); font-size: 27rpx; font-weight: 800; }
.invites-count { padding: 4rpx 14rpx; border-radius: 999rpx; background: #EFE0BE; color: #63410B; font-size: 22rpx; font-weight: 800; font-variant-numeric: tabular-nums; }
.invite-item { display: flex; align-items: center; justify-content: space-between; gap: 14rpx; padding: 14rpx 0; border-top: 1rpx solid rgba(180, 152, 96, .24); }
.invite-copy { flex: 1; min-width: 0; }
.invite-from, .invite-meta { display: block; }
.invite-from { color: var(--mahjong-ink); font-size: 26rpx; font-weight: 800; }
.invite-meta { margin-top: 4rpx; color: var(--mahjong-muted); font-size: 22rpx; font-variant-numeric: tabular-nums; }
.invite-actions { display: flex; gap: 10rpx; flex: none; }
.invite-accept { margin: 0; padding: 0 20rpx; min-height: 62rpx; line-height: 62rpx; border-radius: 999rpx; background: var(--jade-action); border-color: var(--jade-action); color: #FFFDF9; font-size: 23rpx; font-weight: 800; }
.invite-decline { margin: 0; padding: 0 18rpx; min-height: 62rpx; line-height: 62rpx; border-radius: 999rpx; background: var(--mahjong-surface); border: 1rpx solid #D5CEBE; color: var(--mahjong-muted); font-size: 23rpx; }
button:focus-visible, .resume:focus-visible { outline: 3px solid var(--mahjong-gold); outline-offset: 3px; }
@keyframes hero-settle { from { transform: scale(1.04); opacity: .92; } to { transform: scale(1); opacity: 1; } }
@keyframes beacon-pulse { 0% { box-shadow: 0 0 0 0 rgba(29, 110, 80, .5); } 70% { box-shadow: 0 0 0 12rpx rgba(29, 110, 80, 0); } 100% { box-shadow: 0 0 0 0 rgba(29, 110, 80, 0); } }
@media (prefers-reduced-motion: reduce) { .resume, .resume-action { transition: none; } .hero-image, .live-dot { animation: none; } }
</style>
