<template>
  <view class="app-shell">
    <slot />
  </view>
</template>

<script>
import uniIdPageInit from './uni_modules/uni-id-pages/init.js'
import { mutations } from './uni_modules/uni-id-pages/common/store.js'
import { clearAuthSession, getAuthSession } from './features/auth/session.js'
import { configureInviteSession, getInviteSession, INVITE_CREDENTIAL_KEY, INVITE_DEVICE_UID_KEY } from './features/auth/invite-session.js'
import { clearAiKey } from './features/settings/ai-provider.js'

let lastSessionUid = ''

export default {
  async onLaunch() {
    const inviteSession = configureInviteSession({
      setUserInfo: (userInfo, options) => mutations.setUserInfo(userInfo, options),
      logoutUniId: () => mutations.logout(),
    })
    uni.$on('uni-id-pages-logout', async () => {
      clearAiKey()
      if (inviteSession.hasCredential()) await inviteSession.logout()
      clearAuthSession({ emit: (...args) => uni.$emit(...args) })
    })
    uni.$on('uni-id-pages-login-success', () => {
      const uid = uniCloud.getCurrentUserInfo().uid
      const inviteUid = uni.getStorageSync(INVITE_DEVICE_UID_KEY)
      if (uni.getStorageSync(INVITE_CREDENTIAL_KEY) && inviteUid !== uid) {
        uni.removeStorageSync(INVITE_CREDENTIAL_KEY)
        uni.removeStorageSync(INVITE_DEVICE_UID_KEY)
      }
      const saved = uni.getStorageSync('mahjong-current-game')
      if (saved && saved.ownerId !== uid) uni.removeStorageSync('mahjong-current-game')
      if (lastSessionUid && lastSessionUid !== uid) {
        uni.removeStorageSync('mahjong-current-room')
        clearAiKey()
      }
      lastSessionUid = uid || ''
      uni.$emit('auth:changed')
    })
    let restoreResult
    if (inviteSession.hasCredential()) {
      mutations.setUserInfo({}, { cover: true })
      restoreResult = await inviteSession.restore()
    } else if (!getAuthSession().authenticated) {
      mutations.setUserInfo({}, { cover: true })
      clearAuthSession()
    }
    try { await uniIdPageInit() }
    catch (error) { console.error('登录服务初始化失败，请检查云空间部署。', error?.errCode || error?.code || '') }
    if (restoreResult?.status === 'authenticated' && restoreResult.profileInitialized === false) {
      uni.reLaunch({ url: '/pages/account/setup-name' })
    }
  },
  async onShow() {
    const inviteSession = getInviteSession()
    if (!inviteSession.hasCredential() || getAuthSession().authenticated) return
    const result = await inviteSession.restore()
    if (result.status === 'authenticated' && result.profileInitialized === false) {
      uni.reLaunch({ url: '/pages/account/setup-name' })
    }
  },
}
</script>

<style>
:root {
  --mahjong-mist: #EDF3EC;
  --mahjong-felt: #195D43;
  --mahjong-bamboo: #91A96E;
  --mahjong-ivory: #FFFCF5;
  --mahjong-ink: #23372D;
  --mahjong-cinnabar: #B94D42;
  --mahjong-bg: var(--mahjong-mist);
  --mahjong-primary: var(--mahjong-felt);
  --mahjong-primary-dark: #124632;
  --mahjong-surface: var(--mahjong-ivory);
  --mahjong-text: var(--mahjong-ink);
  --mahjong-muted: #66786C;
  --mahjong-line: #D8E2D7;
  --mahjong-soft: #E5EEE2;
  --mahjong-danger: var(--mahjong-cinnabar);
  --mahjong-shadow: 0 10rpx 26rpx rgba(27, 62, 45, 0.07);
}

page {
  min-height: 100%;
  background: var(--mahjong-bg);
  color: var(--mahjong-text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

.app-shell {
  min-height: 100vh;
}

button {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 84rpx;
  padding: 0 28rpx;
  color: var(--mahjong-text);
  background: var(--mahjong-surface);
  border: 1rpx solid var(--mahjong-line);
  border-radius: 18rpx;
  font-size: 28rpx;
  line-height: 1.35;
  text-align: center;
}

button::after { border: 0; }
button[type="primary"] { color: #fff; background: var(--mahjong-primary); border-color: var(--mahjong-primary); }
button[disabled] { color: #9aa69e; background: #e7ece7; border-color: #e7ece7; }
input { color: var(--mahjong-text); }

button[type="primary"]:active { background: var(--mahjong-primary-dark); }
</style>
