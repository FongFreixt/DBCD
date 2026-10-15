<template>
  <view class="page">
    <text class="heading">联机对战</text>
    <image class="table-hero" src="/static/brand/mahjong-table-chongqing.png" mode="widthFix" alt="重庆夜景中的川麻牌桌" />
    <text class="hint">四部手机，一桌血战到底。各人只操控自己的牌。</text>
    <button type="primary" @click="openRoom">创建房间</button>
    <button @click="openRoom">加入房间</button>
    <button v-if="currentRoom" @click="resumeRoom">返回房间 {{ currentRoom }}</button>
    <text v-if="message" role="alert">{{ message }}</text>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { requireAuth } from '../../features/auth/require-auth.js'

const currentRoom = ref(''), message = ref('')
onShow(() => { currentRoom.value = uni.getStorageSync('mahjong-current-room')?.roomCode || '' })
function navigate(url) {
  try { requireAuth(); uni.navigateTo({ url }) }
  catch { message.value = '请先登录后加入联机房间' }
}
function openRoom() { navigate('/pages/rooms/lobby') }
function resumeRoom() { navigate(`/pages/rooms/lobby?roomCode=${encodeURIComponent(currentRoom.value)}`) }
</script>

<style scoped>
.page { padding: 34rpx 28rpx 160rpx; }.heading { display: block; color: var(--mahjong-felt); font-size: 44rpx; font-weight: 800; }.table-hero { width: 100%; margin: 24rpx 0; border-radius: 24rpx; }.hint { display: block; margin: 18rpx 0 28rpx; color: var(--mahjong-muted); line-height: 1.6; }button { margin: 18rpx 0; }button:focus-visible { outline: 3px solid #E7B86B; outline-offset: 3px; }
</style>
