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
  /* Four-tier Jade Brand Ladder (Starbucks-inspired) */
  --jade-house: #123B2B;
  --mahjong-felt: #175940;
  --jade-brand: var(--mahjong-felt);
  --jade-action: #1D6E50;
  --jade-action-dark: #124834;
  --jade-wash: #E3EFE8;

  /* Warm Tea-House Parchment Surfaces (Oura & Claude-inspired) */
  --mahjong-mist: #F4F1EA;
  --mahjong-ceramic: #ECE7DC;
  --mahjong-ivory: #FFFDF9;
  --mahjong-input-bg: #F7F4EE;
  --mahjong-bamboo: #8EA86C;
  --mahjong-ink: #1E2B24;
  --mahjong-cinnabar: #B84237;
  --mahjong-gold: #C8963E;
  --mahjong-gold-soft: #FBF5E8;
  --mahjong-gold-line: #DFC896;

  /* Semantic Aliases */
  --mahjong-bg: var(--mahjong-mist);
  --mahjong-primary: var(--jade-action);
  --mahjong-primary-dark: var(--jade-action-dark);
  --mahjong-surface: var(--mahjong-ivory);
  --mahjong-text: var(--mahjong-ink);
  --mahjong-muted: #5F6E65;
  --mahjong-line: #E2DCCF;
  --mahjong-soft: var(--jade-wash);
  --mahjong-danger: var(--mahjong-cinnabar);
  --mahjong-danger-wash: #FDF0EE;
  --mahjong-shadow: 0 1rpx 2rpx rgba(24, 39, 30, 0.06), 0 8rpx 24rpx rgba(24, 39, 30, 0.06);
  --mahjong-shadow-hero: 0 18rpx 40rpx rgba(16, 53, 38, 0.18);
  --mahjong-serif: 'Songti SC', 'Noto Serif SC', 'STSong', Georgia, serif;
  --mahjong-ease: cubic-bezier(0.16, 1, 0.3, 1);
}

::selection {
  background: rgba(29, 110, 80, 0.16);
  color: var(--mahjong-ink);
}

page {
  min-height: 100%;
  background: var(--mahjong-bg);
  color: var(--mahjong-text);
  caret-color: var(--jade-action);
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
  min-height: 86rpx;
  padding: 0 32rpx;
  color: var(--mahjong-text);
  background: var(--mahjong-surface);
  border: 1.5rpx solid #D4CEC0;
  border-radius: 999rpx;
  font-size: 28rpx;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.01em;
  text-align: center;
  transition: transform 0.15s var(--mahjong-ease), background 0.18s ease, border-color 0.18s ease, box-shadow 0.2s ease, opacity 0.18s ease;
}

button::after { border: 0; }
button:active:not([disabled]) { transform: scale(0.965); }
button[type="primary"] {
  color: #FFFDF9;
  background: linear-gradient(160deg, #217D5B, var(--jade-action));
  border-color: var(--jade-action);
  box-shadow: 0 8rpx 20rpx rgba(18, 59, 43, 0.20), inset 0 1rpx 0 rgba(255, 252, 240, 0.22);
}
button[type="primary"]::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(115deg, transparent 28%, rgba(255, 250, 232, 0.24) 50%, transparent 72%);
  transform: translateX(-135%);
  transition: transform 0.55s var(--mahjong-ease);
  pointer-events: none;
}
button[type="primary"]:hover:not([disabled])::before,
button[type="primary"]:active:not([disabled])::before {
  transform: translateX(135%);
}
button[disabled] { color: #9A988E; background: #EAE6DC; border-color: #E3DED2; box-shadow: none; }
input {
  color: var(--mahjong-text);
  caret-color: var(--jade-action);
  transition: border-color 0.18s ease, box-shadow 0.2s ease, background 0.18s ease;
}
input:focus {
  border-color: var(--jade-action);
  background: #FFFFFF;
  box-shadow: 0 0 0 5rpx rgba(29, 110, 80, 0.13);
}

button[type="primary"]:active:not([disabled]) {
  background: var(--jade-action-dark);
  border-color: var(--jade-action-dark);
  box-shadow: 0 3rpx 10rpx rgba(18, 59, 43, 0.22);
}

@media (prefers-reduced-motion: reduce) {
  button, button[type="primary"]::before, input { transition: none; }
  button:active:not([disabled]) { transform: none; }
}
</style>
