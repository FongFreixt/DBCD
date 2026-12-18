<template>
  <view class="page">
    <view class="page-intro"><text class="heading">我的</text><text class="hint intro-hint">账号和牌桌辅助</text></view>
    <view class="card account-card">
      <view class="card-heading" :class="{ signed: authenticated }">
        <view class="avatar-mark"><cloud-image v-if="avatarUrl" :src="avatarUrl" width="84rpx" height="84rpx" /><text v-else>{{ authenticated ? (userInfo.nickname || '牌').slice(0, 1) : '牌' }}</text><view v-if="!avatarUrl" class="avatar-leaf"></view></view>
        <view class="account-copy">
          <text class="name">{{ authenticated ? (userInfo.nickname || '已登录用户') : '欢迎回来' }}</text>
          <text class="account-subtitle">{{ authenticated ? `@${userInfo.username || '旧账号'} · 牌桌档案` : '登录后开始记录牌局' }}</text>
        </view>
        <view v-if="authenticated" class="status-tag">已登录</view>
      </view>
      <template v-if="authenticated">
        <view class="account-body">
          <text class="field-label">牌桌昵称</text>
          <view class="nickname-editor">
            <input v-model="nicknameInput" class="field" maxlength="20" :disabled="savingNickname" placeholder="修改牌桌昵称（2–20 个字符）" />
            <button size="mini" type="primary" :loading="savingNickname" :disabled="savingNickname || nicknameInput.trim().length < 2" @click="saveNickname">保存昵称</button>
          </view>
          <text v-if="nicknameMessage" class="ai-message" role="status">{{ nicknameMessage }}</text>
          <view class="account-action-row">
            <button size="mini" class="utility-btn" :loading="uploadingAvatar" :disabled="uploadingAvatar" @click="chooseAvatar">{{ avatarUrl ? '更换头像' : '上传头像' }}</button>
            <button size="mini" class="utility-btn logout-btn" :disabled="loggingOut" :loading="loggingOut" @click="logout">退出登录</button>
          </view>
          <text v-if="avatarMessage" class="ai-message" role="status">{{ avatarMessage }}</text>
        </view>
      </template>
      <template v-else>
        <view class="account-body">
          <text class="hint">登录后可创建牌局、添加好友并查看个人统计。</text>
          <button type="primary" @click="login">账号密码登录</button>
        </view>
      </template>
    </view>
    <view v-if="authenticated" class="card friends-card">
      <view class="friends-head">
        <view class="friends-mark"><text>友</text></view>
        <view class="account-copy"><text class="name">牌友与好友</text><text class="card-caption">加好友后可查看对方历史战绩、对局一键邀请</text></view>
        <text class="status-tag">{{ friends.length }} 位</text>
      </view>
      <view class="friend-add-row">
        <input v-model="friendUsernameInput" class="field" maxlength="40" placeholder="输入对方用户名添加好友" />
        <button size="mini" type="primary" :loading="friendBusy" :disabled="friendBusy || !friendUsernameInput.trim()" @click="addFriendByUsername">加好友</button>
      </view>
      <text v-if="friendMessage" class="ai-message" role="status">{{ friendMessage }}</text>
      <view v-if="incomingRequests.length" class="friend-group">
        <text class="field-label">待处理好友申请（{{ incomingRequests.length }}）</text>
        <view v-for="req in incomingRequests" :key="req.uid" class="friend-item">
          <view class="friend-identity">
            <cloud-image v-if="req.avatarUrl" :src="req.avatarUrl" width="60rpx" height="60rpx" border-radius="50%" mode="aspectFill" />
            <view v-else class="friend-avatar">{{ (req.nickname || '友').slice(0, 1) }}</view>
            <view class="friend-copy"><text class="friend-name">{{ req.nickname }}</text><text v-if="req.username" class="friend-sub">@{{ req.username }}</text></view>
          </view>
          <view class="friend-actions">
            <button size="mini" type="primary" :disabled="friendBusy" @click="respondRequest(req, true)">同意</button>
            <button size="mini" :disabled="friendBusy" @click="respondRequest(req, false)">拒绝</button>
          </view>
        </view>
      </view>
      <view class="friend-group">
        <text class="field-label">我的好友</text>
        <text v-if="friendsLoading && !friends.length" class="hint">正在加载好友列表…</text>
        <text v-else-if="!friends.length" class="hint">还没有好友，可输入用户名或在对局中点击牌友头像添加。</text>
        <view v-for="friend in friends" :key="friend.uid" class="friend-item">
          <view class="friend-identity">
            <cloud-image v-if="friend.avatarUrl" :src="friend.avatarUrl" width="60rpx" height="60rpx" border-radius="50%" mode="aspectFill" />
            <view v-else class="friend-avatar">{{ (friend.nickname || '友').slice(0, 1) }}</view>
            <view class="friend-copy"><text class="friend-name">{{ friend.nickname }}</text><text v-if="friend.username" class="friend-sub">@{{ friend.username }}</text></view>
          </view>
          <view class="friend-actions">
            <button size="mini" type="primary" @click="openFriendStats(friend)">查战绩</button>
            <button size="mini" class="friend-remove-btn" :disabled="friendBusy" @click="confirmRemoveFriend(friend)">删除</button>
          </view>
        </view>
      </view>
      <view v-if="outgoingRequests.length" class="friend-group">
        <text class="field-label">已发出的申请（{{ outgoingRequests.length }}）</text>
        <view v-for="item in outgoingRequests" :key="item.uid" class="friend-item">
          <view class="friend-copy"><text class="friend-name">{{ item.nickname }}</text><text v-if="item.username" class="friend-sub">@{{ item.username }} · 等待对方通过</text></view>
          <button size="mini" :disabled="friendBusy" @click="cancelOutgoing(item)">撤回</button>
        </view>
      </view>
    </view>
    <view class="card ai-card">
      <view class="ai-heading"><view class="ai-mark"><text>AI</text><view class="ai-spark"></view></view><view><text class="name">AI 舍牌建议</text><text class="card-caption">对局中按需请求</text></view></view>
      <text class="hint">API Key 仅在本次 App 运行期间保留，关闭后需重新输入。</text>
      <text class="field-label">服务商</text>
      <picker :range="AI_PROVIDERS" range-key="name" :value="providerIndex" @change="changeProvider"><view class="field picker-field">{{ AI_PROVIDERS[providerIndex].name }}　⌄</view></picker>
      <text class="field-label">模型名称</text><input v-model="aiModel" class="field" placeholder="输入模型名称" />
      <template v-if="AI_PROVIDERS[providerIndex].id === 'custom'"><text class="field-label">接口地址</text><input v-model="aiEndpoint" class="field" placeholder="https://.../chat/completions" /></template>
      <text class="field-label">API Key</text><input v-model="aiKeyInput" class="field" type="password" placeholder="仅本次运行使用" />
      <button type="primary" @click="saveAi">保存 AI 设置</button>
      <button v-if="aiKeyPresent" @click="removeAiKey">清除本次密钥</button>
      <text v-if="aiMessage" class="ai-message" role="status">{{ aiMessage }}</text>
    </view>
    <FloatingPillNav active="pages/profile/index" />
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { UNI_ID_LOGIN_PATH } from '../../features/auth/require-auth.js'
import { AI_PROVIDERS, aiKeyPresent, clearAiKey, getAiConfig, saveAiConfig, setAiKey } from '../../features/settings/ai-provider.js'
import { getAuthSession, clearAuthSession } from '../../features/auth/session.js'
import { getInviteSession } from '../../features/auth/invite-session.js'
import { getFriendsApi, explainSocialError } from '../../features/social/friends-api.js'
import FloatingPillNav from '../../components/FloatingPillNav.vue'
import CloudImage from '../../uni_modules/uni-id-pages/components/cloud-image/cloud-image.vue'
import { store, mutations } from '../../uni_modules/uni-id-pages/common/store.js'

const authenticated = ref(false)
const sessionUser = ref({})
const loggingOut = ref(false)
const uploadingAvatar = ref(false), avatarMessage = ref('')
const nicknameInput = ref(''), savingNickname = ref(false), nicknameMessage = ref('')
const friends = ref([]), incomingRequests = ref([]), outgoingRequests = ref([])
const friendUsernameInput = ref(''), friendBusy = ref(false), friendsLoading = ref(false), friendMessage = ref('')
const userInfo = computed(() => {
  if (!authenticated.value) return {}
  return store.userInfo._id === sessionUser.value._id ? store.userInfo : sessionUser.value
})
const avatarUrl = computed(() => userInfo.value.avatar_file?.url || '')
async function saveNickname() {
  const name = nicknameInput.value.trim().replace(/\s+/g, ' ')
  if (name.length < 2 || name.length > 20) { nicknameMessage.value = '名称需为 2–20 个字符'; return }
  const account = getAuthSession()
  if (!account.authenticated || !account.uid || savingNickname.value) return
  savingNickname.value = true; nicknameMessage.value = ''
  try {
    const response = await uniCloud.importObject('mahjong-auth').completeProfile({ nickname: name })
    if (response?.errCode !== 0 || response.userInfo?._id !== account.uid) {
      throw new Error(response?.errMsg || '保存昵称失败')
    }
    const updatedUser = { ...account.userInfo, _id: account.uid, nickname: response.userInfo.nickname }
    mutations.setUserInfo(updatedUser, { cover: true })
    sessionUser.value = updatedUser
    nicknameMessage.value = '昵称已更新，进入房间后会自动同步'
  } catch (error) { nicknameMessage.value = error?.message || '保存昵称失败，请稍后重试' }
  finally { savingNickname.value = false }
}
function chooseAvatar() {
  if (!authenticated.value || uploadingAvatar.value) return
  uni.chooseImage({ count: 1, sizeType: ['compressed'], sourceType: ['album', 'camera'],
    success: result => uploadAvatar(result),
  })
}
async function uploadAvatar(selection) {
  const account = getAuthSession()
  const path = selection?.tempFilePaths?.[0]
  const file = selection?.tempFiles?.[0]
  if (!account.authenticated || !account.uid || !path) return
  if (Number(file?.size) > 3 * 1024 * 1024) { avatarMessage.value = '请选择小于 3 MB 的图片'; return }
  const previousFileId = avatarUrl.value
  const extname = /\.(jpe?g|png|webp)(?:\?|$)/i.exec(file?.name || path)?.[1]?.toLowerCase() || 'jpg'
  const cloudPath = `mahjong-avatars/${account.uid}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extname}`
  uploadingAvatar.value = true; avatarMessage.value = '正在上传头像'
  try {
    const uploaded = await uniCloud.uploadFile({ filePath: path, cloudPath, fileType: 'image' })
    if (!uploaded?.fileID) throw new Error('云存储未返回文件 ID')
    const response = await uniCloud.importObject('mahjong-auth').updateAvatar({
      avatarFile: { url: uploaded.fileID, name: cloudPath, extname },
    })
    if (response?.errCode) throw new Error(response.errMsg || '保存头像失败')
    const updatedUser = { ...account.userInfo, _id: account.uid, avatar_file: response.avatarFile }
    mutations.setUserInfo(updatedUser, { cover: true })
    sessionUser.value = updatedUser
    if (previousFileId && previousFileId !== uploaded.fileID && typeof uniCloud.deleteFile === 'function') {
      uniCloud.deleteFile({ fileList: [previousFileId] }).catch(() => {})
    }
    avatarMessage.value = '头像已保存，房间内会同步显示'
  } catch (error) { avatarMessage.value = error?.message || '上传失败，请稍后重试' }
  finally { uploadingAvatar.value = false }
}
const providerIndex = ref(0), aiModel = ref(''), aiEndpoint = ref(''), aiKeyInput = ref(''), aiMessage = ref(''), aiLoaded = ref(false)
function loadAi(force = false) {
  if (aiLoaded.value && !force) return
  const config = getAiConfig()
  providerIndex.value = Math.max(0, AI_PROVIDERS.findIndex(item => item.id === config.provider))
  aiModel.value = config.model
  aiEndpoint.value = config.endpoint
  aiLoaded.value = true
}
function changeProvider(event) {
  providerIndex.value = Number(event.detail.value)
  aiModel.value = AI_PROVIDERS[providerIndex.value].model
  aiEndpoint.value = AI_PROVIDERS[providerIndex.value].endpoint
  aiMessage.value = ''
}
function saveAi() {
  try {
    const selected = AI_PROVIDERS[providerIndex.value]
    const saved = saveAiConfig({
      provider: selected.id,
      model: aiModel.value,
      endpoint: selected.id === 'custom' ? aiEndpoint.value : selected.endpoint,
    })
    aiEndpoint.value = saved.endpoint
    aiModel.value = saved.model
    if (aiKeyInput.value.trim()) { setAiKey(aiKeyInput.value); aiKeyInput.value = '' }
    aiMessage.value = aiKeyPresent.value ? '已就绪，可在对局中请求建议' : '设置已保存，请输入 API Key'
  } catch (error) { aiMessage.value = error.message }
}
function removeAiKey() { clearAiKey(); aiKeyInput.value = ''; aiMessage.value = '本次密钥已清除' }
async function loadFriends() {
  if (!authenticated.value || typeof getFriendsApi !== 'function') {
    friends.value = []; incomingRequests.value = []; outgoingRequests.value = []
    return
  }
  friendsLoading.value = true
  try {
    const res = await getFriendsApi().listFriends()
    friends.value = res?.friends || []
    incomingRequests.value = res?.incoming || []
    outgoingRequests.value = res?.outgoing || []
  } catch { /* Keep existing list if offline. */ }
  finally { friendsLoading.value = false }
}
async function addFriendByUsername() {
  const targetUsername = friendUsernameInput.value.trim()
  if (!targetUsername || friendBusy.value || typeof getFriendsApi !== 'function') return
  friendBusy.value = true; friendMessage.value = ''
  try {
    const res = await getFriendsApi().sendFriendRequest({ targetUsername })
    friendUsernameInput.value = ''
    friendMessage.value = res?.alreadyFriends
      ? `你和 ${res.friend?.nickname || targetUsername} 已经是好友了`
      : res?.autoAccepted
        ? `已与 ${res.friend?.nickname || targetUsername} 互加好友，现在可查看历史战绩`
        : res?.alreadyPending
          ? '好友申请已发送，请等待对方确认'
          : `已向 ${res.friend?.nickname || targetUsername} 发送好友申请`
    await loadFriends()
  } catch (error) {
    friendMessage.value = typeof explainSocialError === 'function' ? explainSocialError(error) : (error?.message || '添加好友失败')
  } finally { friendBusy.value = false }
}
async function respondRequest(req, accept) {
  if (friendBusy.value || typeof getFriendsApi !== 'function') return
  friendBusy.value = true; friendMessage.value = ''
  try {
    await getFriendsApi().respondFriendRequest({ requesterUid: req.uid, accept })
    friendMessage.value = accept ? `已同意 ${req.nickname} 的好友申请` : `已忽略 ${req.nickname} 的申请`
    await loadFriends()
  } catch (error) {
    friendMessage.value = typeof explainSocialError === 'function' ? explainSocialError(error) : '处理申请失败'
  } finally { friendBusy.value = false }
}
async function cancelOutgoing(item) {
  if (friendBusy.value || typeof getFriendsApi !== 'function') return
  friendBusy.value = true; friendMessage.value = ''
  try {
    await getFriendsApi().removeFriend({ targetUid: item.uid })
    friendMessage.value = `已撤回对 ${item.nickname} 的申请`
    await loadFriends()
  } catch (error) {
    friendMessage.value = typeof explainSocialError === 'function' ? explainSocialError(error) : '撤回失败'
  } finally { friendBusy.value = false }
}
function confirmRemoveFriend(friend) {
  uni.showModal({
    title: '删除好友',
    content: `确定删除好友「${friend.nickname}」吗？删除后将无法查看对方历史战绩。`,
    success: async result => {
      if (!result.confirm || typeof getFriendsApi !== 'function') return
      friendBusy.value = true; friendMessage.value = ''
      try {
        await getFriendsApi().removeFriend({ targetUid: friend.uid })
        friendMessage.value = `已删除好友 ${friend.nickname}`
        await loadFriends()
      } catch (error) {
        friendMessage.value = typeof explainSocialError === 'function' ? explainSocialError(error) : '删除失败'
      } finally { friendBusy.value = false }
    },
  })
}
function openFriendStats(friend) {
  if (!friend?.uid) return
  uni.navigateTo({ url: `/pages/social/friend-stats?uid=${encodeURIComponent(friend.uid)}&name=${encodeURIComponent(friend.nickname || '')}` })
}
function refresh() {
  const session = getAuthSession()
  authenticated.value = session.authenticated
  sessionUser.value = { ...session.userInfo, _id: session.uid }
  nicknameInput.value = session.userInfo?.nickname || ''
  void loadFriends()
}
function login() { uni.navigateTo({ url: `${UNI_ID_LOGIN_PATH}?uniIdRedirectUrl=${encodeURIComponent('/pages/profile/index')}` }) }
function logout() {
  uni.showModal({ title: '退出登录', content: '确认退出当前账号？', success: async result => {
    if (!result.confirm) return
    loggingOut.value = true
    try {
      clearAiKey()
      if (getInviteSession().hasCredential()) await getInviteSession().logout()
      else await mutations.logout()
    }
    finally {
      clearAuthSession({ emit: (...args) => uni.$emit(...args) })
      refresh()
      loggingOut.value = false
    }
  } })
}
onShow(() => { uni.hideTabBar({ animation: false }); refresh(); loadAi() })
</script>

<style scoped>
.page { max-width: 960rpx; margin: 0 auto; padding: 42rpx 28rpx 176rpx; }
.page-intro { margin: 6rpx 0 26rpx; }
.heading { display: block; color: var(--mahjong-ink); font-family: var(--mahjong-serif); font-size: 50rpx; font-weight: 800; letter-spacing: -0.02em; }
.intro-hint { margin: 8rpx 0 0; }
.card { display: flex; flex-direction: column; gap: 18rpx; margin: 20rpx 0; padding: 28rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 26rpx; box-shadow: var(--mahjong-shadow); }
.account-card { padding: 0; overflow: hidden; gap: 0; }
.card-heading { display: flex; align-items: center; gap: 16rpx; padding: 28rpx; }
.card-heading.signed { background: linear-gradient(145deg, #103526, #174E39 72%, #1D5E45); border-bottom: 1rpx solid rgba(223, 200, 150, .28); }
.card-heading.signed .name { color: #FFFDF9; font-family: var(--mahjong-serif); font-size: 34rpx; }
.card-heading.signed .account-subtitle { color: #CDE0D4; }
.card-heading.signed .status-tag { background: rgba(245, 214, 142, .18); color: #F5D68E; border: 1rpx solid rgba(245, 214, 142, .35); }
.account-body { display: flex; flex-direction: column; gap: 16rpx; padding: 26rpx 28rpx 28rpx; }
.ai-heading { display: flex; align-items: center; gap: 16rpx; margin-bottom: 2rpx; }
.avatar-mark, .ai-mark { position: relative; display: flex; align-items: center; justify-content: center; flex: none; width: 84rpx; height: 84rpx; overflow: hidden; color: #FFFDF9; background: linear-gradient(155deg, #217D5B, var(--jade-house)); border: 1.5rpx solid rgba(245, 214, 142, .45); border-radius: 50%; font-size: 34rpx; font-weight: 800; box-shadow: 0 6rpx 16rpx rgba(10, 34, 24, .22); }
.avatar-leaf, .ai-spark { position: absolute; top: 8rpx; right: 8rpx; width: 16rpx; height: 8rpx; background: var(--mahjong-bamboo); border-radius: 100% 0 100% 0; transform: rotate(-25deg); }
.account-copy { flex: 1; min-width: 0; }
.account-subtitle { display: block; margin-top: 5rpx; color: var(--mahjong-muted); font-size: 22rpx; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.name { display: block; color: var(--mahjong-ink); font-size: 30rpx; font-weight: 800; }
.status-tag { flex: none; padding: 7rpx 16rpx; color: var(--jade-action-dark); background: var(--jade-wash); border-radius: 999rpx; font-size: 22rpx; font-weight: 700; font-variant-numeric: tabular-nums; }
.hint { color: var(--mahjong-muted); font-size: 24rpx; line-height: 1.6; }
.card button { width: 100%; margin-top: 2rpx; }
.nickname-editor { display: flex; align-items: center; gap: 12rpx; }
.nickname-editor .field { flex: 1; min-width: 0; }
.nickname-editor button { width: auto; flex: none; min-height: 82rpx; padding: 0 26rpx; margin: 0; font-size: 24rpx; font-weight: 800; }
.account-action-row { display: grid; grid-template-columns: 1fr 1fr; gap: 14rpx; margin-top: 2rpx; }
.utility-btn { width: 100%; min-height: 78rpx; margin: 0; font-size: 24rpx; font-weight: 700; color: var(--jade-brand); border-color: #CBD5CC; background: var(--mahjong-surface); }
.logout-btn { color: var(--mahjong-danger); border-color: #E5C1BC; background: var(--mahjong-danger-wash); }
.ai-card { background: var(--mahjong-surface); }
.ai-mark { width: 68rpx; height: 68rpx; color: #FFFDF9; background: linear-gradient(155deg, #217D5B, var(--jade-house)); border-radius: 20rpx; font-size: 22rpx; letter-spacing: 1rpx; border-color: transparent; }
.ai-spark { top: 7rpx; right: 7rpx; width: 14rpx; height: 7rpx; }
.card-caption { display: block; margin-top: 5rpx; color: var(--mahjong-muted); font-size: 23rpx; }
.field-label { color: var(--mahjong-ink); font-size: 24rpx; font-weight: 700; }
.field { box-sizing: border-box; width: 100%; min-height: 84rpx; padding: 18rpx 22rpx; border: 1rpx solid #DDD6C8; border-radius: 16rpx; background: var(--mahjong-input-bg); font-size: 26rpx; transition: border-color .18s ease, box-shadow .18s ease, background .18s ease; }
.picker-field { color: var(--mahjong-felt); font-weight: 700; }
.picker-field:active { background: var(--mahjong-ceramic); }
.ai-message { padding: 14rpx 18rpx; border-radius: 14rpx; background: var(--jade-wash); color: var(--mahjong-felt); font-size: 24rpx; font-weight: 700; line-height: 1.5; animation: status-pop .24s cubic-bezier(.16, 1, .3, 1) both; }
.friends-card { background: var(--mahjong-surface); }
.friends-head { display: flex; align-items: center; gap: 16rpx; }
.friends-mark { display: flex; flex: none; align-items: center; justify-content: center; width: 68rpx; height: 68rpx; border-radius: 20rpx; background: linear-gradient(155deg, #EBC06F, #C8963E); color: var(--jade-house); font-family: var(--mahjong-serif); font-size: 30rpx; font-weight: 900; }
.friend-add-row { display: flex; align-items: center; gap: 12rpx; }
.friend-add-row .field { flex: 1; min-width: 0; }
.friend-add-row button { width: auto; flex: none; min-height: 82rpx; padding: 0 26rpx; margin: 0; font-size: 24rpx; font-weight: 800; }
.friend-group { display: flex; flex-direction: column; gap: 10rpx; padding-top: 12rpx; border-top: 1rpx solid var(--mahjong-line); }
.friend-item { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; padding: 10rpx 0; }
.friend-identity { display: flex; align-items: center; gap: 12rpx; flex: 1; min-width: 0; }
.friend-avatar { display: flex; flex: none; align-items: center; justify-content: center; width: 62rpx; height: 62rpx; border-radius: 50%; background: var(--jade-brand); color: #FFFDF9; font-size: 25rpx; font-weight: 800; }
.friend-copy { flex: 1; min-width: 0; }
.friend-name, .friend-sub { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.friend-name { color: var(--mahjong-ink); font-size: 27rpx; font-weight: 800; }
.friend-sub { color: var(--mahjong-muted); font-size: 22rpx; margin-top: 2rpx; }
.friend-actions { display: flex; align-items: center; gap: 8rpx; flex: none; }
.friend-actions button { width: auto; min-height: 60rpx; padding: 0 20rpx; margin: 0; font-size: 22rpx; font-weight: 700; }
.friend-remove-btn { color: var(--mahjong-danger); border-color: #E5C1BC; background: var(--mahjong-danger-wash); }
@keyframes status-pop { from { opacity: 0; transform: translateY(4rpx); } to { opacity: 1; transform: translateY(0); } }
@media (prefers-reduced-motion: reduce) { .ai-message { animation: none; } .field { transition: none; } }
</style>
