<template>
  <view class="page">
    <view class="page-intro"><text class="eyebrow">MATCH CENTER · 川麻</text><text class="heading">牌局</text><text class="hint">开一桌，记录每一番的起落。</text></view>
    <view class="bot-card"><view class="bot-copy"><text class="bot-kicker">SOLO PRACTICE</text><text class="bot-title">人机练习桌</text><text class="bot-hint">你坐东位，竹豆、火锅、山城自动入座。定缺后即可摸打、碰杠胡。</text></view><button @click="openBotMatch">{{ botActive ? '继续人机对局' : '开始人机对局' }}　›</button></view>
    <view class="create-card">
      <view class="section-head"><view><text class="section-title">新建牌局</text><text class="form-note">血战到底 · 不封顶计分</text></view><text class="section-tag">四人桌</text></view>
      <text class="hint">四人分别登录，用房间码在各自手机入座。</text>
      <button type="primary" @click="openRoom">创建房间</button>
      <button @click="openRoom">加入房间</button>
      <text v-if="message" class="hint message">{{ message }}</text>
    </view>
    <view class="history-head"><view><text class="section-title">历史牌局</text><text class="history-caption">一桌一桌的川麻记忆</text></view><text class="history-count">{{ games.length }} 桌</text></view>
    <view v-if="historyLoading" class="state"><text>正在整理牌局记录…</text></view>
    <view v-else-if="historyError" class="state"><text>{{ historyError }}</text><button size="mini" @click="loadHistory">重试</button></view>
    <view v-else-if="!games.length" class="empty-history"><ChuanYuBrandArt /><text class="empty-title">牌桌还空着</text><text class="empty-copy">从一桌新牌局开始，把战绩慢慢攒起来。</text></view>
    <view v-else v-for="game in games" :key="game._id" class="game" @click="openDetail(game._id)">
      <view class="game-top"><text class="game-name">血战到底</text><text class="game-status" :class="game.status === 'finished' ? 'finished' : ''">{{ game.status === 'finished' ? '已结束' : '进行中' }}</text></view>
      <text class="game-meta">底分 {{ game.base_score }} 分 <text class="meta-dot">·</text> {{ formatTime(game.created_at) }}</text>
      <view class="game-bottom"><text class="game-id">牌局 {{ game._id.slice(-6) }}</text><text class="link">查看详情　›</text></view>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { requireAuth } from '../../features/auth/require-auth.js'
import { getAuthSession } from '../../features/auth/session.js'
import { makeStatsRepository } from '../../features/stats/stats-repository.js'
import ChuanYuBrandArt from '../../components/ChuanYuBrandArt.vue'

const message = ref('')
const games = ref([])
const historyLoading = ref(false)
const historyError = ref('')
const botActive = ref(false)

function historyRepository() {
  return makeStatsRepository({ db: uniCloud.database(),
    getUserId: () => getAuthSession().uid })
}
function formatTime(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '时间未知' : date.toLocaleString()
}
function openDetail(id) { uni.navigateTo({ url: `/pages/games/detail?id=${encodeURIComponent(id)}` }) }
async function loadHistory() {
  games.value = []
  historyLoading.value = true
  historyError.value = ''
  const ownerId = getAuthSession().uid
  if (!ownerId) {
    historyLoading.value = false
    historyError.value = '请先登录后查看历史牌局'
    return
  }
  try {
    const result = await historyRepository().listGames()
    if (getAuthSession().uid === ownerId) games.value = result
  }
  catch (cause) { games.value = []; historyError.value = cause?.message || '牌局加载失败，请重试' }
  finally { historyLoading.value = false }
}
onShow(() => {
  const uid = getAuthSession().uid
  const saved = uid ? uni.getStorageSync(`mahjong-bot-active:${uid}`) : null
  botActive.value = Boolean(saved && saved.phase !== 'finished')
  loadHistory()
})
function openBotMatch() {
  try { requireAuth() } catch { message.value = '请先登录后开始人机对局'; return }
  uni.navigateTo({ url: '/pages/games/bot-match' })
}

function openRoom() {
  try { requireAuth(); uni.navigateTo({ url: '/pages/rooms/lobby' }) }
  catch { message.value = '请先登录后加入联机房间' }
}
</script>

<style scoped>
.page { padding: 34rpx 28rpx 160rpx; }
.page-intro { margin: 6rpx 0 26rpx; }
.bot-card { display: flex; align-items: stretch; flex-direction: column; gap: 20rpx; margin: 0 0 30rpx; padding: 28rpx; color: #fff; background: linear-gradient(135deg,#0d5139,#287353 74%,#5b8b5b); border-radius: 24rpx; box-shadow: 0 14rpx 28rpx rgba(20,75,49,.18); }
.bot-kicker { display: block; color: #bfe2b9; font-size: 18rpx; font-weight: 800; letter-spacing: 2rpx; }.bot-title { display: block; margin-top: 8rpx; font-size: 34rpx; font-weight: 900; }.bot-hint { display: block; margin-top: 9rpx; color: #e0eee0; font-size: 22rpx; line-height: 1.55; }.bot-card button { width: 100%; margin: 0; color: #195a41; background: #f6f3dc; font-size: 24rpx; font-weight: 800; }
.eyebrow { display: block; margin-bottom: 8rpx; color: var(--mahjong-primary); font-size: 19rpx; font-weight: 800; letter-spacing: 3rpx; }
.heading { display: block; color: var(--mahjong-text); font-size: 48rpx; font-weight: 800; letter-spacing: 1rpx; }
.hint { display: block; margin: 12rpx 0 22rpx; color: var(--mahjong-muted); font-size: 24rpx; line-height: 1.55; }
.create-card { margin: 20rpx 0 46rpx; padding: 26rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 24rpx; box-shadow: var(--mahjong-shadow); }
.section-head, .history-head { display: flex; align-items: center; justify-content: space-between; }
.section-head { margin-bottom: 20rpx; }
.section-title { display: block; color: var(--mahjong-text); font-size: 32rpx; font-weight: 800; }
.section-tag, .history-count { padding: 8rpx 14rpx; color: var(--mahjong-primary-dark); background: var(--mahjong-soft); border-radius: 30rpx; font-size: 21rpx; }
.form-note, .history-caption { display: block; margin-top: 8rpx; color: var(--mahjong-muted); font-size: 22rpx; }
.player-inputs { display: grid; grid-template-columns: 1fr 1fr; gap: 10rpx; }
.row { display: flex; align-items: center; gap: 12rpx; margin: 8rpx 0; padding: 18rpx 16rpx; color: var(--mahjong-ink); background: #F4F6EF; border: 1rpx solid var(--mahjong-line); border-radius: 16rpx; font-size: 23rpx; }
.row input { flex: 1; min-width: 0; }
.seat-mark { display: flex; flex: none; align-items: center; justify-content: center; width: 40rpx; height: 40rpx; color: var(--mahjong-felt); background: #E1EBDD; border-radius: 13rpx; font-size: 21rpx; font-weight: 800; }
.base-row { margin-top: 15rpx; }
.base-row input { max-width: 100rpx; text-align: right; font-weight: 800; }
.score-unit { color: var(--mahjong-muted); }
.create-card > button { width: 100%; margin-top: 18rpx; }
.message { margin: 14rpx 0 0; }
.history-head { margin: 0 2rpx 18rpx; }
.game { position: relative; display: flex; flex-direction: column; gap: 12rpx; margin: 14rpx 0; padding: 24rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 20rpx; box-shadow: var(--mahjong-shadow); line-height: 1.5; }
.game-top, .game-bottom { display: flex; align-items: center; justify-content: space-between; gap: 14rpx; }
.game-name { color: var(--mahjong-ink); font-size: 28rpx; font-weight: 800; }
.game-status { padding: 7rpx 13rpx; color: var(--mahjong-felt); background: #E3EEE2; border-radius: 30rpx; font-size: 20rpx; }
.game-status.finished { color: #69766C; background: #EFF1EA; }
.game-meta, .game-id { color: var(--mahjong-muted); font-size: 21rpx; }
.meta-dot { margin: 0 7rpx; color: #A8B5A7; }
.link { color: var(--mahjong-felt); font-size: 22rpx; font-weight: 700; }
.empty-history { margin-top: 12rpx; padding: 20rpx; text-align: center; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 22rpx; }
.empty-history :deep(.brand-art) { height: 230rpx; }
.empty-title { display: block; margin-top: 12rpx; color: var(--mahjong-ink); font-size: 28rpx; font-weight: 800; }
.empty-copy { display: block; margin: 8rpx 0; color: var(--mahjong-muted); font-size: 22rpx; }
.state { display: flex; align-items: center; justify-content: space-between; margin: 24rpx 0; padding: 22rpx; color: var(--mahjong-muted); background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 18rpx; }
</style>
