<template>
  <view class="page">
    <view class="mark">川</view><text class="eyebrow">ONE INVITE · ONE ACCOUNT</text>
    <text class="title">创建账号</text><text class="subtitle">一个邀请码可供多位牌友注册，每人使用自己的账号。</text>
    <view class="card">
      <text class="label">邀请码</text><input v-model="inviteCode" maxlength="64" :disabled="loading" placeholder="输入管理员提供的邀请码" />
      <text class="label">用户名</text><input v-model="username" maxlength="24" :disabled="loading" placeholder="3–24 位字母、数字、_ 或 -" />
      <text class="label">密码</text><input v-model="password" type="password" maxlength="16" :disabled="loading" placeholder="8–16 位，至少两类字符" />
      <text class="label">确认密码</text><input v-model="confirmPassword" type="password" maxlength="16" :disabled="loading" placeholder="再次输入密码" />
      <text v-if="errorMessage" class="error">{{ errorMessage }}</text>
      <button type="primary" :loading="loading" :disabled="loading || !inviteCode.trim() || !username.trim() || !password || !confirmPassword" @click="submit">注册并继续</button>
    </view>
    <text class="back" @click="goBack">已有账号？返回登录</text>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { passwordAuth } from '../../features/auth/password-auth.js'
const inviteCode = ref(''), username = ref(''), password = ref(''), confirmPassword = ref(''), loading = ref(false), errorMessage = ref(''), redirectUrl = ref('')
const safeRedirect = url => typeof url === 'string' && /^\/pages\/[A-Za-z0-9/_-]*(\?[^\s]*)?$/.test(url) ? url : ''
onLoad(options => { try { redirectUrl.value = safeRedirect(decodeURIComponent(options?.uniIdRedirectUrl || '')) } catch { redirectUrl.value = safeRedirect(options?.uniIdRedirectUrl || '') } })
async function submit() {
  if (loading.value) return
  const name = username.value.trim()
  if (!/^(?!\d+$)[A-Za-z0-9_-]{3,24}$/.test(name)) { errorMessage.value = '用户名需为 3–24 位字母、数字、_ 或 -，不能全是数字'; return }
  if (password.value !== confirmPassword.value) { errorMessage.value = '两次输入的密码不一致'; return }
  loading.value = true; errorMessage.value = ''
  try {
    const result = await passwordAuth().register({ inviteCode: inviteCode.value.trim(), username: name, password: password.value })
    const url = result.profileInitialized ? (redirectUrl.value || '/pages/table/index') : `/pages/account/setup-name?uniIdRedirectUrl=${encodeURIComponent(redirectUrl.value)}`
    uni.redirectTo({ url, fail: () => uni.switchTab({ url }) })
  } catch (error) { errorMessage.value = error?.errMsg || error?.message || '注册失败，请稍后重试' }
  finally { loading.value = false }
}
function goBack() { uni.navigateBack({ delta: 1 }) }
</script>
<style scoped>
.page { min-height: 100vh; max-width: 820rpx; margin: 0 auto; box-sizing: border-box; padding: 52rpx 38rpx 60rpx; background: radial-gradient(ellipse at 50% 0%, #EAE3D4, transparent 58%), var(--mahjong-bg); }
.mark { display: flex; align-items: center; justify-content: center; width: 66rpx; height: 66rpx; color: #F5D898; background: linear-gradient(155deg, #1E6A4D, var(--jade-house)); border-radius: 20rpx 20rpx 20rpx 7rpx; font-size: 32rpx; font-weight: 900; box-shadow: 0 10rpx 20rpx rgba(18, 59, 43, .20); }
.eyebrow { display: block; margin-top: 22rpx; color: var(--jade-brand); font-size: 21rpx; letter-spacing: 2.5rpx; font-weight: 800; }
.title { display: block; margin-top: 24rpx; color: var(--mahjong-ink); font-family: var(--mahjong-serif); font-size: 48rpx; font-weight: 800; letter-spacing: -0.02em; }
.subtitle { display: block; margin-top: 10rpx; color: var(--mahjong-muted); font-size: 25rpx; line-height: 1.5; }
.card { display: flex; flex-direction: column; gap: 16rpx; margin-top: 26rpx; padding: 30rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 26rpx; box-shadow: var(--mahjong-shadow); animation: card-rise .38s cubic-bezier(.16, 1, .3, 1) both; }
.label { color: var(--mahjong-ink); font-size: 24rpx; font-weight: 700; }
input { height: 86rpx; padding: 0 20rpx; background: var(--mahjong-input-bg); border: 1rpx solid #DDD6C8; border-radius: 16rpx; font-size: 26rpx; }
.error { padding: 14rpx 18rpx; border-radius: 14rpx; background: var(--mahjong-danger-wash); border: 1rpx solid rgba(184, 66, 55, .28); color: var(--mahjong-danger); font-size: 23rpx; line-height: 1.45; animation: error-shake .3s ease-out; }
button { width: 100%; min-height: 92rpx; margin-top: 8rpx; font-weight: 800; }
.back { display: block; margin-top: 32rpx; color: var(--jade-brand); font-size: 25rpx; font-weight: 700; text-align: center; }
@keyframes card-rise { from { opacity: .6; transform: translateY(14rpx); } to { opacity: 1; transform: translateY(0); } }
@keyframes error-shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-6rpx); } 75% { transform: translateX(6rpx); } }
@media (prefers-reduced-motion: reduce) { .card, .error { animation: none; } }
</style>
