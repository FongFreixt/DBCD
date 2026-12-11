<template>
  <view class="page">
    <view class="mark">川</view><text class="eyebrow">CHUAN MA · PRIVATE TABLE</text>
    <text class="title">欢迎入桌</text><text class="subtitle">账号密码登录</text>
    <view class="card">
      <text class="label">用户名</text><input v-model="username" maxlength="24" :disabled="loading" placeholder="输入你的用户名" />
      <text class="label">密码</text><input v-model="password" type="password" maxlength="16" :disabled="loading" placeholder="输入密码" confirm-type="done" @confirm="submit" />
      <text v-if="errorMessage" class="error">{{ errorMessage }}</text>
      <button v-if="restoreOffline" :disabled="loading" @click="retryRestore">重试恢复登录</button>
      <button type="primary" :loading="loading" :disabled="loading || !username.trim() || !password" @click="submit">登录</button>
    </view>
    <view class="footer"><text>还没有账号？</text><text class="link" @click="openRegister">创建账号</text></view>
    <LaunchSplash />
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { passwordAuth } from '../../features/auth/password-auth.js'
import { getInviteSession } from '../../features/auth/invite-session.js'
import LaunchSplash from '../../components/LaunchSplash.vue'
const username = ref(''), password = ref(''), loading = ref(false), errorMessage = ref(''), restoreOffline = ref(false), redirectUrl = ref('')
const safeRedirect = url => typeof url === 'string' && /^\/pages\/[A-Za-z0-9/_-]*(\?[^\s]*)?$/.test(url) ? url : ''
onLoad(options => { try { redirectUrl.value = safeRedirect(decodeURIComponent(options?.uniIdRedirectUrl || '')) } catch { redirectUrl.value = safeRedirect(options?.uniIdRedirectUrl || '') } })
onShow(() => { restoreOffline.value = getInviteSession().state() === 'offline' })
function finish(result) {
  const url = result.profileInitialized ? (redirectUrl.value || '/pages/table/index') : `/pages/account/setup-name?uniIdRedirectUrl=${encodeURIComponent(redirectUrl.value)}`
  uni.redirectTo({ url, fail: () => uni.switchTab({ url }) })
}
async function submit() {
  if (loading.value) return
  loading.value = true; errorMessage.value = ''
  try { finish(await passwordAuth().login({ username: username.value.trim(), password: password.value })) }
  catch (error) { errorMessage.value = error?.errMsg || error?.message || '登录失败，请检查账号和密码' }
  finally { loading.value = false }
}
async function retryRestore() {
  if (loading.value) return
  loading.value = true
  const result = await getInviteSession().restore()
  restoreOffline.value = result.status === 'offline'; loading.value = false
  if (result.status === 'authenticated') finish(result)
  else errorMessage.value = '网络暂不可用，连接后可重试'
}
function openRegister() {
  const next = redirectUrl.value ? `?uniIdRedirectUrl=${encodeURIComponent(redirectUrl.value)}` : ''
  uni.navigateTo({ url: `/pages/account/register${next}` })
}
</script>
<style scoped>
.page { min-height: 100vh; max-width: 820rpx; margin: 0 auto; box-sizing: border-box; padding: 80rpx 38rpx 60rpx; background: radial-gradient(ellipse at 50% 0%, #DCEBDC, transparent 55%), var(--mahjong-bg); }
.mark { display: flex; align-items: center; justify-content: center; width: 76rpx; height: 76rpx; color: #F5D898; background: linear-gradient(155deg, #217353, var(--mahjong-felt)); border-radius: 24rpx 24rpx 24rpx 8rpx; font-size: 36rpx; font-weight: 900; box-shadow: 0 10rpx 22rpx rgba(25, 93, 67, .22); }
.eyebrow { display: block; margin-top: 25rpx; color: var(--mahjong-primary); font-size: 19rpx; letter-spacing: 2rpx; font-weight: 800; }
.title { display: block; margin-top: 56rpx; color: var(--mahjong-ink); font-size: 50rpx; font-weight: 900; letter-spacing: -0.02em; }
.subtitle { display: block; margin-top: 12rpx; color: var(--mahjong-muted); font-size: 26rpx; }
.card { display: flex; flex-direction: column; gap: 16rpx; margin-top: 36rpx; padding: 32rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 26rpx; box-shadow: 0 14rpx 34rpx rgba(22, 62, 44, .09); animation: card-rise .38s cubic-bezier(.16, 1, .3, 1) both; }
.label { color: var(--mahjong-ink); font-size: 23rpx; font-weight: 800; }
input { height: 92rpx; padding: 0 22rpx; background: #F6F8F3; border: 1rpx solid var(--mahjong-line); border-radius: 14rpx; font-size: 27rpx; }
.error { padding: 12rpx 16rpx; border-radius: 12rpx; background: #FDEEEC; border: 1rpx solid rgba(185, 77, 66, .28); color: var(--mahjong-danger); font-size: 23rpx; line-height: 1.45; animation: error-shake .3s ease-out; }
button { width: 100%; min-height: 92rpx; margin-top: 8rpx; font-weight: 800; }
.footer { display: flex; gap: 10rpx; justify-content: center; margin-top: 35rpx; color: var(--mahjong-muted); font-size: 24rpx; }
.link { color: var(--mahjong-primary); font-weight: 800; }
@keyframes card-rise { from { opacity: .6; transform: translateY(14rpx); } to { opacity: 1; transform: translateY(0); } }
@keyframes error-shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-6rpx); } 75% { transform: translateX(6rpx); } }
@media (prefers-reduced-motion: reduce) { .card, .error { animation: none; } }
</style>
