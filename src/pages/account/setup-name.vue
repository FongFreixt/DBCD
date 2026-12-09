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
.page { min-height: 100vh; box-sizing: border-box; padding: 80rpx 38rpx; background: radial-gradient(ellipse at 50% 0%,#dcebdc,transparent 52%),var(--mahjong-bg); }
.mark { display: grid; place-items: center; width: 76rpx; height: 76rpx; color: #fff; background: var(--mahjong-felt); border-radius: 24rpx 24rpx 24rpx 8rpx; font-size: 36rpx; font-weight: 900; }
.eyebrow { display: block; margin-top: 25rpx; color: var(--mahjong-primary); font-size: 19rpx; font-weight: 800; letter-spacing: 2rpx; }
.title { display: block; margin-top: 70rpx; color: var(--mahjong-ink); font-size: 50rpx; font-weight: 900; }
.subtitle { display: block; margin-top: 14rpx; color: var(--mahjong-muted); font-size: 25rpx; }
.card { display: flex; flex-direction: column; gap: 18rpx; margin-top: 40rpx; padding: 30rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 26rpx; box-shadow: var(--mahjong-shadow); }
.label { color: var(--mahjong-ink); font-size: 23rpx; font-weight: 800; }
input { height: 92rpx; padding: 0 22rpx; background: #f6f8f3; border: 1rpx solid var(--mahjong-line); border-radius: 14rpx; font-size: 29rpx; }
.hint { color: var(--mahjong-muted); font-size: 21rpx; }
.error { color: var(--mahjong-danger); font-size: 22rpx; }
button { width: 100%; margin-top: 10rpx; }
</style>
