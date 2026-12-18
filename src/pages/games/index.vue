<template>
  <view class="page">
    <view class="page-intro"><text class="heading">牌局</text><text class="hint">练一手牌，回看每一场对局。</text></view>
    <view class="bot-card"><image class="bot-art" src="/static/brand/chuan-yu-empty-v2.png" mode="aspectFill" alt="熊猫、竹叶和川味火锅摆在山城牌桌旁" /><view class="bot-content"><view class="bot-copy"><text class="bot-title">人机练习</text><text class="bot-hint">竹豆、火锅、山城已就位。定缺后开始摸打、碰杠胡。</text></view><button type="primary" @click="openBotMatch">{{ botActive ? '继续练习' : '开始练习' }}</button></view></view>
    <text v-if="message" class="message" role="alert">{{ message }}</text>
    <view class="history-head"><view><text class="section-title">历史牌局</text><text class="history-caption">联机对局记录</text></view><text class="history-count">{{ games.length }} 桌</text></view>
    <view v-if="historyLoading" class="state"><text>正在整理牌局记录…</text></view>
    <view v-else-if="historyError" class="state"><text>{{ historyError }}</text><button size="mini" @click="loadHistory">重试</button></view>
    <view v-else-if="!games.length" class="empty-history"><ChuanYuBrandArt /><text class="empty-title">还没有联机牌局</text><text class="empty-copy">去牌桌页开一桌，结束对局后可在这里回看。</text></view>
    <view v-else v-for="game in games" :key="game._id" class="game" role="button" tabindex="0" :aria-label="`查看${game.status === 'finished' ? '已结束' : '进行中'}的血战到底牌局详情`" @click="openDetail(game._id)" @keydown.enter="openDetail(game._id)" @keydown.space.prevent="openDetail(game._id)">
      <view class="game-top"><text class="game-name">血战到底</text><text class="game-status" :class="game.status === 'finished' ? 'finished' : ''">{{ game.status === 'finished' ? '已结束' : '进行中' }}</text></view>
      <text class="game-meta">底分 {{ game.base_score }} 分 <text class="meta-dot">·</text> {{ formatTime(game.created_at) }}</text>
      <view class="game-bottom"><text class="game-id">牌局 {{ game._id.slice(-6) }}</text><text class="link">查看详情　›</text></view>
    </view>
    <FloatingPillNav active="pages/games/index" />
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { requireAuth } from '../../features/auth/require-auth.js'
import { getAuthSession } from '../../features/auth/session.js'
import { makeStatsRepository } from '../../features/stats/stats-repository.js'
import ChuanYuBrandArt from '../../components/ChuanYuBrandArt.vue'
import FloatingPillNav from '../../components/FloatingPillNav.vue'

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
  catch { games.value = []; historyError.value = '牌局加载失败，请检查云端数据库配置后重试' }
  finally { historyLoading.value = false }
}
onShow(() => {
  uni.hideTabBar({ animation: false })
  const uid = getAuthSession().uid
  const saved = uid ? uni.getStorageSync(`mahjong-bot-active:${uid}`) : null
  botActive.value = Boolean(saved && saved.phase !== 'finished')
  loadHistory()
})
function openBotMatch() {
  try { requireAuth() } catch { message.value = '请先登录后开始人机对局'; return }
  uni.navigateTo({ url: '/pages/games/bot-match' })
}

</script>

<style scoped>
.page { max-width: 960rpx; margin: 0 auto; padding: 42rpx 28rpx 176rpx; }
.page-intro { margin: 6rpx 0 26rpx; }
.bot-card { overflow: hidden; margin: 0 0 40rpx; border: 1rpx solid var(--mahjong-line); border-radius: 26rpx; background: var(--mahjong-surface); box-shadow: var(--mahjong-shadow); }
.bot-art { display: block; width: 100%; height: 184rpx; background: var(--jade-house); }
.bot-content { display: flex; flex-direction: column; gap: 22rpx; padding: 28rpx 30rpx 30rpx; }
.bot-title { display: block; color: var(--mahjong-ink); font-family: var(--mahjong-serif); font-size: 36rpx; font-weight: 800; }
.bot-hint { display: block; margin-top: 8rpx; color: var(--mahjong-muted); font-size: 26rpx; line-height: 1.55; }
.bot-card button { width: 100%; min-height: 96rpx; margin: 0; font-size: 29rpx; font-weight: 800; }
.heading { display: block; color: var(--mahjong-ink); font-family: var(--mahjong-serif); font-size: 50rpx; font-weight: 800; letter-spacing: -0.02em; }
.hint { display: block; margin: 10rpx 0 22rpx; color: var(--mahjong-muted); font-size: 27rpx; line-height: 1.55; }
.history-head { display: flex; align-items: center; justify-content: space-between; margin: 0 2rpx 18rpx; }
.section-title { display: block; color: var(--mahjong-ink); font-size: 32rpx; font-weight: 800; }
.history-count { padding: 7rpx 18rpx; color: var(--jade-action-dark); background: var(--jade-wash); border-radius: 999rpx; font-size: 23rpx; font-weight: 700; font-variant-numeric: tabular-nums; }
.history-caption { display: block; margin-top: 6rpx; color: var(--mahjong-muted); font-size: 24rpx; }
.message { display: block; margin: -20rpx 0 22rpx; padding: 14rpx 20rpx; border-radius: 16rpx; background: var(--mahjong-danger-wash); border: 1rpx solid rgba(184, 66, 55, .28); color: var(--mahjong-danger); font-size: 25rpx; }
.game { position: relative; display: flex; flex-direction: column; gap: 12rpx; margin: 16rpx 0; padding: 26rpx 28rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 24rpx; box-shadow: var(--mahjong-shadow); line-height: 1.5; transition: transform .16s cubic-bezier(.16, 1, .3, 1), background .18s ease, border-color .18s ease, box-shadow .18s ease; }
.game:active { transform: scale(.985); background: var(--mahjong-ceramic); border-color: #C7D7CC; }
.game:focus-visible { outline: 3px solid var(--mahjong-gold); outline-offset: 2px; }
.game-top, .game-bottom { display: flex; align-items: center; justify-content: space-between; gap: 14rpx; }
.game-name { color: var(--mahjong-ink); font-size: 29rpx; font-weight: 800; }
.game-status { padding: 6rpx 16rpx; color: var(--jade-brand); background: var(--jade-wash); border-radius: 999rpx; font-size: 22rpx; font-weight: 700; }
.game-status.finished { color: var(--mahjong-muted); background: var(--mahjong-ceramic); }
.game-meta, .game-id { color: var(--mahjong-muted); font-size: 24rpx; font-variant-numeric: tabular-nums; }
.meta-dot { margin: 0 7rpx; color: #B4B0A4; }
.link { color: var(--jade-brand); font-size: 25rpx; font-weight: 700; transition: transform .18s cubic-bezier(.16, 1, .3, 1); }
.game:hover .link, .game:active .link { transform: translateX(4rpx); }
.empty-history { margin-top: 12rpx; padding: 24rpx; text-align: center; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 24rpx; box-shadow: var(--mahjong-shadow); }
.empty-history :deep(.brand-art) { height: 230rpx; }
.empty-title { display: block; margin-top: 14rpx; color: var(--mahjong-ink); font-size: 29rpx; font-weight: 800; }
.empty-copy { display: block; margin: 8rpx 0; color: var(--mahjong-muted); font-size: 25rpx; line-height: 1.55; }
.state { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; margin: 24rpx 0; padding: 24rpx; color: var(--mahjong-muted); background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 22rpx; box-shadow: var(--mahjong-shadow); font-size: 26rpx; }
.state button { min-width: 112rpx; min-height: 76rpx; font-size: 25rpx; }
@media (prefers-reduced-motion: reduce) { .game, .link { transition: none; } }
</style>
