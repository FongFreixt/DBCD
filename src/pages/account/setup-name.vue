<template>
  <view class="page">
    <view class="mark">川</view>
    <text class="eyebrow">ONE MORE STEP · 川麻档案</text>
    <text class="title">给自己起个名字</text>
    <text class="subtitle">设置上桌时显示的名称。</text>
    <view class="card">
      <text class="label">玩家名称</text>
      <input v-model="nickname" maxlength="20" placeholder="输入 2–20 个字符" :disabled="loading" />
      <text class="hint">这个名称会显示在你的人机席位，也可以在我的页面查看。</text>
      <text v-if="message" class="error">{{ message }}</text>
      <button type="primary" :loading="loading" :disabled="loading || nickname.trim().length < 2" @click="save">保存并开始</button>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getAuthSession } from '../../features/auth/session.js'
import { mutations } from '../../uni_modules/uni-id-pages/common/store.js'

const nickname = ref('')
const loading = ref(false)
const message = ref('')
const redirectUrl = ref('')
const safeRedirect = url => typeof url === 'string' && /^\/pages\/[A-Za-z0-9/_-]*(\?[^\s]*)?$/.test(url) ? url : ''
onLoad(options => {
  const value = options?.uniIdRedirectUrl || ''
  try { redirectUrl.value = safeRedirect(decodeURIComponent(value)) } catch { redirectUrl.value = safeRedirect(value) }
  if (!getAuthSession().uid) uni.redirectTo({ url: '/pages/account/login' })
})
async function save() {
  const name = nickname.value.trim().replace(/\s+/g, ' ')
  if (name.length < 2 || name.length > 20) { message.value = '名称需为 2–20 个字符'; return }
  loading.value = true
  message.value = ''
  const uid = getAuthSession().uid
  try {
    const result = await uniCloud.importObject('mahjong-auth').completeProfile({ nickname: name })
    if (result?.errCode !== 0 || result.userInfo?._id !== uid || getAuthSession().uid !== uid) {
      throw new Error(result?.errMsg || '保存失败，请重试')
    }
    mutations.setUserInfo(result.userInfo)
    const url = redirectUrl.value || '/pages/games/index'
    uni.redirectTo({ url, fail: () => uni.switchTab({ url }) })
  } catch (error) { message.value = error?.message || '保存失败，请重试' }
  finally { loading.value = false }
}
</script>

<style scoped>
.page { min-height: 100vh; max-width: 820rpx; margin: 0 auto; box-sizing: border-box; padding: 80rpx 38rpx; background: radial-gradient(ellipse at 50% 0%, #DCEBDC, transparent 52%), var(--mahjong-bg); }
.mark { display: grid; place-items: center; width: 76rpx; height: 76rpx; color: #F5D898; background: linear-gradient(155deg, #217353, var(--mahjong-felt)); border-radius: 24rpx 24rpx 24rpx 8rpx; font-size: 36rpx; font-weight: 900; box-shadow: 0 10rpx 22rpx rgba(25, 93, 67, .22); }
.eyebrow { display: block; margin-top: 25rpx; color: var(--mahjong-primary); font-size: 19rpx; font-weight: 800; letter-spacing: 2rpx; }
.title { display: block; margin-top: 64rpx; color: var(--mahjong-ink); font-size: 50rpx; font-weight: 900; letter-spacing: -0.02em; }
.subtitle { display: block; margin-top: 14rpx; color: var(--mahjong-muted); font-size: 26rpx; }
.card { display: flex; flex-direction: column; gap: 18rpx; margin-top: 38rpx; padding: 32rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 26rpx; box-shadow: 0 14rpx 34rpx rgba(22, 62, 44, .09); animation: card-rise .38s cubic-bezier(.16, 1, .3, 1) both; }
.label { color: var(--mahjong-ink); font-size: 23rpx; font-weight: 800; }
input { height: 92rpx; padding: 0 22rpx; background: #F6F8F3; border: 1rpx solid var(--mahjong-line); border-radius: 14rpx; font-size: 29rpx; }
.hint { color: var(--mahjong-muted); font-size: 22rpx; line-height: 1.5; }
.error { padding: 12rpx 16rpx; border-radius: 12rpx; background: #FDEEEC; border: 1rpx solid rgba(185, 77, 66, .28); color: var(--mahjong-danger); font-size: 23rpx; animation: error-shake .3s ease-out; }
button { width: 100%; min-height: 92rpx; margin-top: 10rpx; font-weight: 800; }
@keyframes card-rise { from { opacity: .6; transform: translateY(14rpx); } to { opacity: 1; transform: translateY(0); } }
@keyframes error-shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-6rpx); } 75% { transform: translateX(6rpx); } }
@media (prefers-reduced-motion: reduce) { .card, .error { animation: none; } }
</style>
