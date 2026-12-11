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
  --mahjong-gold: #E7B86B;
  --mahjong-bg: var(--mahjong-mist);
  --mahjong-primary: var(--mahjong-felt);
  --mahjong-primary-dark: #124632;
  --mahjong-surface: var(--mahjong-ivory);
  --mahjong-text: var(--mahjong-ink);
  --mahjong-muted: #5C6F63;
  --mahjong-line: #D8E2D7;
  --mahjong-soft: #E5EEE2;
  --mahjong-danger: var(--mahjong-cinnabar);
  --mahjong-shadow: 0 10rpx 26rpx rgba(27, 62, 45, 0.08);
  --mahjong-ease: cubic-bezier(0.16, 1, 0.3, 1);
}

::selection {
  background: rgba(25, 93, 67, 0.18);
  color: var(--mahjong-ink);
}

page {
  min-height: 100%;
  background: var(--mahjong-bg);
  color: var(--mahjong-text);
  caret-color: var(--mahjong-felt);
  font-family: 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', -apple-system, BlinkMacSystemFont, sans-serif;
  -webkit-font-smoothing: antialiased;
}

.app-shell {
  min-height: 100vh;
}

button {
  position: relative;
  overflow: hidden;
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
  transition: transform 0.14s var(--mahjong-ease), background 0.18s ease, border-color 0.18s ease, box-shadow 0.2s ease, opacity 0.18s ease;
}

button::after { border: 0; }
button:active:not([disabled]) { transform: scale(0.975); }
button[type="primary"] {
  color: #fff;
  background: linear-gradient(155deg, #217353, var(--mahjong-primary));
  border-color: var(--mahjong-primary);
  box-shadow: 0 8rpx 20rpx rgba(25, 93, 67, 0.22);
}
button[type="primary"]::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(115deg, transparent 28%, rgba(255, 250, 232, 0.28) 50%, transparent 72%);
  transform: translateX(-135%);
  transition: transform 0.55s var(--mahjong-ease);
  pointer-events: none;
}
button[type="primary"]:hover:not([disabled])::before,
button[type="primary"]:active:not([disabled])::before {
  transform: translateX(135%);
}
button[disabled] { color: #96A39B; background: #E7ECE7; border-color: #E7ECE7; box-shadow: none; }
input {
  color: var(--mahjong-text);
  caret-color: var(--mahjong-felt);
  transition: border-color 0.18s ease, box-shadow 0.2s ease, background 0.18s ease;
}
input:focus {
  border-color: var(--mahjong-felt);
  background: #FFFFFF;
  box-shadow: 0 0 0 4rpx rgba(25, 93, 67, 0.12);
}

button[type="primary"]:active:not([disabled]) {
  background: var(--mahjong-primary-dark);
  box-shadow: 0 4rpx 12rpx rgba(18, 70, 50, 0.24);
}

@media (prefers-reduced-motion: reduce) {
  button, button[type="primary"]::before, input { transition: none; }
  button:active:not([disabled]) { transform: none; }
}
</style>
