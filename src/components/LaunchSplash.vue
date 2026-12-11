<template>
  <view v-if="visible" class="splash-overlay" :class="{ leaving }" role="dialog" aria-label="启动加载页" @click="dismiss">
    <image class="splash-poster" src="/static/brand/splash-poster-portrait.jpg" mode="aspectFill" />
    <view class="splash-veil" aria-hidden="true" />
    <view class="splash-top">
      <view class="splash-seal"><text>川</text></view>
      <text class="splash-title">川麻一战到底</text>
      <text class="splash-slogan">牌在手里，局在眼前 · 血战到底</text>
    </view>
    <view class="splash-bottom">
      <view class="splash-track" aria-hidden="true"><view class="splash-fill" /></view>
      <view class="splash-foot">
        <text class="splash-status">正在入桌…</text>
        <text class="splash-skip">轻触跳过 ›</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref, onMounted, onUnmounted } from 'vue'

let autoTimer = null
let hideTimer = null
const visible = ref(false)
const leaving = ref(false)

function dismiss() {
  if (!visible.value || leaving.value) return
  leaving.value = true
  clearTimeout(autoTimer)
  hideTimer = setTimeout(() => { visible.value = false }, 380)
}

onMounted(() => {
  if (globalThis.__mahjongSplashDone) return
  globalThis.__mahjongSplashDone = true
  visible.value = true
  autoTimer = setTimeout(dismiss, 1750)
})

onUnmounted(() => {
  clearTimeout(autoTimer)
  clearTimeout(hideTimer)
})
</script>

<style scoped>
.splash-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  overflow: hidden;
  background: #0A2E22;
  transition: opacity .38s cubic-bezier(.16, 1, .3, 1), transform .38s cubic-bezier(.16, 1, .3, 1);
}
.splash-overlay.leaving {
  opacity: 0;
  transform: scale(1.03);
  pointer-events: none;
}
.splash-poster {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  animation: splash-zoom 2.2s cubic-bezier(.16, 1, .3, 1) both;
}
.splash-veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(7, 32, 23, .76) 0%, rgba(7, 32, 23, .12) 34%, rgba(7, 32, 23, .16) 62%, rgba(7, 30, 21, .94) 100%);
  pointer-events: none;
}
.splash-top {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: calc(110rpx + env(safe-area-inset-top));
  text-align: center;
  animation: splash-enter .55s cubic-bezier(.16, 1, .3, 1) both;
}
.splash-seal {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 84rpx;
  height: 84rpx;
  border-radius: 26rpx 26rpx 26rpx 8rpx;
  border: 1rpx solid rgba(244, 213, 145, .55);
  background: rgba(16, 68, 49, .86);
  color: #F6D896;
  font-size: 40rpx;
  font-weight: 900;
  box-shadow: 0 14rpx 30rpx rgba(4, 20, 14, .45);
}
.splash-title {
  margin-top: 24rpx;
  color: #FFF9EB;
  font-size: 56rpx;
  font-weight: 900;
  letter-spacing: 6rpx;
  text-shadow: 0 6rpx 22rpx rgba(4, 20, 14, .65);
}
.splash-slogan {
  margin-top: 12rpx;
  color: #F2CE84;
  font-size: 25rpx;
  font-weight: 700;
  letter-spacing: 3rpx;
  text-shadow: 0 2rpx 10rpx rgba(4, 20, 14, .6);
}
.splash-bottom {
  position: relative;
  z-index: 2;
  padding: 0 48rpx calc(64rpx + env(safe-area-inset-bottom));
}
.splash-track {
  width: 100%;
  height: 8rpx;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(255, 248, 232, .18);
}
.splash-fill {
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #91A96E, #F3CE80, #FFF3D1);
  transform-origin: left center;
  animation: splash-load 1.65s cubic-bezier(.22, 1, .36, 1) both;
}
.splash-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 18rpx;
}
.splash-status { color: rgba(245, 235, 213, .88); font-size: 23rpx; font-weight: 600; letter-spacing: 1rpx; }
.splash-skip { padding: 8rpx 20rpx; border-radius: 999px; border: 1rpx solid rgba(244, 213, 145, .42); background: rgba(11, 46, 34, .65); color: #F5D692; font-size: 22rpx; font-weight: 700; }

@keyframes splash-zoom { from { transform: scale(1.07); } to { transform: scale(1); } }
@keyframes splash-enter { from { opacity: 0; transform: translateY(-14rpx); } to { opacity: 1; transform: translateY(0); } }
@keyframes splash-load { from { transform: scaleX(.06); } to { transform: scaleX(1); } }
@media (prefers-reduced-motion: reduce) {
  .splash-poster, .splash-top, .splash-fill { animation: none; }
  .splash-overlay { transition: opacity .15s ease; }
}
</style>
