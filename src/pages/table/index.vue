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
      <view><text class="resume-label">正在进行的房间</text><text class="resume-code">{{ currentRoom }}</text></view>
      <text class="resume-action">返回房间 ›</text>
    </view>
    <view class="actions"><button type="primary" @click="openRoom('create')">创建房间</button><button class="join-button" @click="openRoom('join')">凭房间码加入</button></view>
    <view class="table-note"><text class="note-mark">四</text><text>四人分别登录，入座并准备后由房主开局。</text></view>
    <text v-if="message" class="message" role="alert">{{ message }}</text>
    <FloatingPillNav active="pages/table/index" />
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow, onHide } from '@dcloudio/uni-app'
import { requireAuth } from '../../features/auth/require-auth.js'
import FloatingPillNav from '../../components/FloatingPillNav.vue'

const currentRoom = ref(''), message = ref('')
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
onShow(() => { uni.hideTabBar({ animation: false }); refreshRoomHint() })
onHide(clearRoomHintTimer)
function navigate(url) {
  try { requireAuth(); uni.navigateTo({ url }) }
  catch { message.value = '请先登录后加入联机房间' }
}
function openRoom(mode = '') { navigate(mode ? `/pages/rooms/lobby?mode=${encodeURIComponent(mode)}` : '/pages/rooms/lobby') }
function resumeRoom() { if (currentRoom.value) navigate(`/pages/rooms/lobby?roomCode=${encodeURIComponent(currentRoom.value)}`) }
</script>

<style scoped>
.page { box-sizing: border-box; min-height: 100vh; padding: 42rpx 28rpx 170rpx; background: linear-gradient(180deg, #F5F8EF 0, var(--mahjong-mist) 540rpx); }
.intro { margin-bottom: 28rpx; }
.eyebrow { display: block; margin-bottom: 12rpx; color: #39775B; font-size: 24rpx; font-weight: 800; letter-spacing: 2rpx; }
.heading { display: block; color: var(--mahjong-felt); font-size: 48rpx; font-weight: 800; line-height: 1.25; }
.subheading { display: block; margin-top: 12rpx; color: var(--mahjong-muted); font-size: 28rpx; line-height: 1.5; }
.hero { position: relative; height: 530rpx; overflow: hidden; border: 1rpx solid rgba(255,255,255,.75); border-radius: 28rpx; background: var(--mahjong-felt); box-shadow: 0 20rpx 45rpx rgba(17, 67, 46, .16); }
.hero-image { width: 100%; height: 100%; }
.hero-shade { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: flex-end; padding: 34rpx; background: linear-gradient(0deg, rgba(7, 38, 28, .9), rgba(7, 38, 28, .04) 68%); }
.hero-caption { color: #F2CD89; font-size: 25rpx; font-weight: 700; }
.hero-title { margin-top: 9rpx; color: #fff; font-size: 40rpx; font-weight: 800; }
.resume { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; min-height: 96rpx; margin-top: 22rpx; padding: 18rpx 24rpx; border: 1rpx solid #C6D9C8; border-radius: 19rpx; background: #E2EEE1; transition: background .18s ease; }
.resume:active { background: #CEE3D0; }
.resume-label, .resume-code { display: block; }.resume-label { color: var(--mahjong-muted); font-size: 24rpx; }.resume-code { margin-top: 4rpx; color: var(--mahjong-felt); font-size: 30rpx; font-weight: 800; letter-spacing: 2rpx; }.resume-action { color: var(--mahjong-felt); font-size: 25rpx; font-weight: 800; }
.actions { display: flex; gap: 16rpx; margin-top: 28rpx; }.actions button { flex: 1; min-width: 0; min-height: 96rpx; margin: 0; font-size: 29rpx; font-weight: 800; }.join-button { color: var(--mahjong-felt); border-color: #B5CFC0; background: var(--mahjong-ivory); }.join-button:active { background: var(--mahjong-soft); }
.table-note { display: flex; align-items: center; gap: 14rpx; margin-top: 28rpx; color: var(--mahjong-muted); font-size: 26rpx; line-height: 1.5; }.note-mark { display: flex; flex: none; align-items: center; justify-content: center; width: 48rpx; height: 48rpx; border-radius: 50%; color: var(--mahjong-felt); background: #DDE9D9; font-weight: 800; }.message { display: block; margin-top: 22rpx; color: var(--mahjong-danger); font-size: 26rpx; }
button:focus-visible, .resume:focus-visible { outline: 3px solid #E7B86B; outline-offset: 3px; }
@media (prefers-reduced-motion: reduce) { .resume { transition: none; } }
</style>
