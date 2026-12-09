<template>
  <view class="page">
    <view class="top-mark">川</view>
    <text class="eyebrow">PRIVATE TABLE · 川麻记牌器</text>
    <text class="title">邀请码登录</text>
    <text class="subtitle">输入管理员单独发放的邀请码</text>
    <view class="form-card">
      <text class="label">专属邀请码</text>
      <input v-model="code" class="code-input" maxlength="64" :disabled="loading" placeholder="输入 32 位邀请码" placeholder-class="placeholder" confirm-type="done" @confirm="submit" />
      <text class="tip">邀请码长期有效，请妥善保管。每个邀请码对应独立账号。</text>
      <text v-if="errorMessage" class="error">{{ errorMessage }}</text>
      <button v-if="restoreOffline" :disabled="loading" @click="retryRestore">重试恢复登录</button>
      <button type="primary" :disabled="loading || !code.trim()" :loading="loading" @click="submit">{{ loading ? '正在验证…' : '验证并登录' }}</button>
    </view>
    <text class="back" @click="goBack">返回登录方式</text>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { loginWithInvite } from '../../features/auth/invite-auth.js'
import { getInviteSession } from '../../features/auth/invite-session.js'

const code = ref('')
const loading = ref(false)
const errorMessage = ref('')
const redirectUrl = ref('')
const restoreOffline = ref(false)
onShow(() => { restoreOffline.value = getInviteSession().state() === 'offline' })
onLoad(options => {
  const value = options?.uniIdRedirectUrl || ''
  try { redirectUrl.value = decodeURIComponent(value) } catch { redirectUrl.value = value }
})
async function submit() {
  if (loading.value) return
  if (!code.value.trim()) { errorMessage.value = '请输入邀请码'; return }
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await loginWithInvite(code.value.trim(), redirectUrl.value)
    if (!result.profileInitialized) {
      uni.redirectTo({ url: `/pages/account/setup-name?uniIdRedirectUrl=${encodeURIComponent(redirectUrl.value)}` })
    } else if (!redirectUrl.value) uni.switchTab({ url: '/pages/table/index' })
  } catch (error) {
    errorMessage.value = error?.code === 'INVITE_TRY_LATER'
      ? '尝试次数过多，请稍后再试'
      : error?.code === 'INVITE_INVALID'
        ? '邀请码无效，请核对后重试'
        : '暂时无法登录，请稍后重试'
  } finally {
    loading.value = false
  }
}
async function retryRestore() {
  if (loading.value) return
  loading.value = true
  errorMessage.value = ''
  const result = await getInviteSession().restore()
  restoreOffline.value = result.status === 'offline'
  loading.value = false
  if (result.status === 'authenticated') {
    const url = result.profileInitialized ? (redirectUrl.value || '/pages/table/index') : '/pages/account/setup-name'
    uni.redirectTo({ url, fail: () => uni.switchTab({ url }) })
  } else if (result.status === 'offline') errorMessage.value = '网络暂不可用，连接后可重试恢复登录'
}
function goBack() { uni.navigateBack({ delta: 1 }) }
</script>

<style scoped>
.page { min-height: 100vh; box-sizing: border-box; padding: 78rpx 38rpx 60rpx; background: radial-gradient(ellipse at 50% 0%, #dcebdc, transparent 52%), var(--mahjong-bg); }
.top-mark { display: grid; place-items: center; width: 76rpx; height: 76rpx; margin-bottom: 28rpx; color: #fff; background: var(--mahjong-felt); border-radius: 25rpx 25rpx 25rpx 8rpx; font-size: 36rpx; font-weight: 900; }
.eyebrow { display: block; color: var(--mahjong-primary); font-size: 19rpx; letter-spacing: 2rpx; font-weight: 800; }
.title { display: block; margin-top: 66rpx; color: var(--mahjong-ink); font-size: 50rpx; font-weight: 900; }
.subtitle { display: block; margin-top: 12rpx; color: var(--mahjong-muted); font-size: 25rpx; }
.form-card { display: flex; flex-direction: column; gap: 18rpx; margin-top: 38rpx; padding: 30rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 26rpx; box-shadow: var(--mahjong-shadow); }
.label { color: var(--mahjong-ink); font-size: 23rpx; font-weight: 800; }
.code-input { box-sizing: border-box; width: 100%; height: 94rpx; padding: 0 22rpx; color: var(--mahjong-ink); background: #f6f8f3; border: 1rpx solid var(--mahjong-line); border-radius: 14rpx; font-family: monospace; font-size: 28rpx; letter-spacing: 2rpx; }
.placeholder { color: #9aa79e; font-size: 25rpx; letter-spacing: 0; }
.tip { color: var(--mahjong-muted); font-size: 21rpx; line-height: 1.55; }
.error { color: var(--mahjong-danger); font-size: 22rpx; }
.form-card button { width: 100%; margin-top: 7rpx; }
.back { display: block; margin-top: 35rpx; color: var(--mahjong-primary); font-size: 23rpx; text-align: center; }
</style>
