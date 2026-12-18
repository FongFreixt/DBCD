<template>
  <view class="page">
    <view class="page-intro"><text class="heading">战绩统计</text><text class="hint">每一局的得失，都算数。</text></view>
    <view class="stats-hero"><image src="/static/stats-hero.png" mode="aspectFill" /><view class="hero-overlay"><text>山城牌局档案</text><text>回看打法，找到下一局的手感。</text></view></view>
    <view class="bot-stats"><view class="bot-head"><text class="section-title">人机练习</text><text class="practice-tag">独立统计</text></view><view class="win-feature"><text class="win-value">{{ botSummary.winRate }}%</text><view><text class="win-label">胡牌胜率</text><text class="win-detail">{{ botSummary.wins }} 胡 / {{ botSummary.matches }} 局</text></view></view><view class="bot-metrics"><view><text class="metric-value">{{ botSummary.matches }}</text><text class="metric-label">已完成</text></view><view><text class="metric-value" :class="{ negative: botSummary.totalScore < 0 }">{{ botSummary.totalScore > 0 ? '+' : '' }}{{ botSummary.totalScore }}</text><text class="metric-label">累计分</text></view></view><text v-if="botResults.length" class="recent">最近一局 {{ botResults[0].won ? '胡牌' : '未胡' }} · {{ botResults[0].score > 0 ? '+' : '' }}{{ botResults[0].score }} 分</text><text v-else class="recent">还没有人机战绩，去牌局页开一桌试试。</text></view>
    <view v-if="friends.length" class="friend-strip">
      <view class="bot-head"><text class="section-title">好友历史战绩</text><text class="practice-tag">{{ friends.length }} 位牌友</text></view>
      <view class="friend-chips">
        <view v-for="friend in friends" :key="friend.uid" class="friend-chip" role="button" tabindex="0" @click="openFriendStats(friend)">
          <cloud-image v-if="friend.avatarUrl" :src="friend.avatarUrl" width="52rpx" height="52rpx" border-radius="50%" mode="aspectFill" />
          <view v-else class="friend-chip-avatar">{{ (friend.nickname || '友').slice(0, 1) }}</view>
          <text class="friend-chip-name">{{ friend.nickname }}</text>
          <text class="friend-chip-arrow">›</text>
        </view>
      </view>
    </view>
    <view v-if="summaries.length" class="stats-note"><view class="stats-dot"></view><text>你的战绩快照 · 最近 30 次结算</text></view>
    <text v-if="loading" class="hint">正在加载统计…</text>
    <view v-else-if="error" class="state"><text>{{ error }}</text><button size="mini" @click="load">重试</button></view>
    <view v-else-if="!summaries.length" class="empty-stats"><ChuanYuBrandArt /><text class="empty-title">战绩正在等你开张</text><text class="empty-copy">完成一局结算后，胜率、得分趋势都会出现在这里。</text></view>
    <view v-else v-for="item in summaries" :key="item.playerId">
      <PlayerSummary :item="item" />
      <RecentTrend :items="trends[item.playerId] || []" />
    </view>
    <FloatingPillNav active="pages/stats/index" />
  </view>
</template>

<script setup>
import { onShow } from '@dcloudio/uni-app'
import { ref } from 'vue'
import { getAuthSession } from '../../features/auth/session.js'
import { makeStatsRepository } from '../../features/stats/stats-repository.js'
import { getFriendsApi } from '../../features/social/friends-api.js'
import PlayerSummary from '../../features/stats/components/player-summary.vue'
import RecentTrend from '../../features/stats/components/recent-trend.vue'
import ChuanYuBrandArt from '../../components/ChuanYuBrandArt.vue'
import FloatingPillNav from '../../components/FloatingPillNav.vue'
import CloudImage from '../../uni_modules/uni-id-pages/components/cloud-image/cloud-image.vue'
import { readBotResults, summarizeBotResults } from '../../features/games/bot-history.js'

const summaries = ref([])
const trends = ref({})
const friends = ref([])
const loading = ref(false)
const error = ref('')
const botResults = ref([])
const botSummary = ref({ matches: 0, wins: 0, winRate: 0, totalScore: 0 })

async function loadFriends(ownerId) {
  if (!ownerId || typeof getFriendsApi !== 'function') { friends.value = []; return }
  try {
    const res = await getFriendsApi().listFriends()
    if (getAuthSession().uid !== ownerId) return
    friends.value = res?.friends || []
  } catch { /* Friend strip is optional. */ }
}
function openFriendStats(friend) {
  if (!friend?.uid) return
  uni.navigateTo({ url: `/pages/social/friend-stats?uid=${encodeURIComponent(friend.uid)}&name=${encodeURIComponent(friend.nickname || '')}` })
}
async function load() {
  summaries.value = []
  trends.value = {}
  loading.value = true
  error.value = ''
  const ownerId = getAuthSession().uid
  botResults.value = readBotResults(ownerId)
  botSummary.value = summarizeBotResults(botResults.value)
  if (!ownerId) { friends.value = []; loading.value = false; error.value = '请先登录后查看个人统计'; return }
  void loadFriends(ownerId)
  try {
    const repository = makeStatsRepository({
      db: uniCloud.database(),
      getUserId: () => getAuthSession().uid,
    })
    const result = await repository.forCurrentUser()
    const trendEntries = await Promise.all(result.map(async item =>
      [item.playerId, await repository.trend(item.playerId)]))
    if (getAuthSession().uid !== ownerId) return
    summaries.value = result
    trends.value = Object.fromEntries(trendEntries)
  } catch {
    summaries.value = []
    trends.value = {}
    error.value = '统计加载失败，请检查云端数据库配置后重试'
  } finally { loading.value = false }
}

onShow(() => { uni.hideTabBar({ animation: false }); load() })
</script>

<style scoped>
.page { max-width: 960rpx; margin: 0 auto; padding: 42rpx 28rpx 176rpx; }
.page-intro { margin: 6rpx 0 24rpx; }
.stats-hero { position: relative; height: 248rpx; overflow: hidden; border-radius: 26rpx; background: var(--jade-house); box-shadow: var(--mahjong-shadow-hero); }
.stats-hero image { width: 100%; height: 100%; animation: hero-settle .7s cubic-bezier(.16, 1, .3, 1) both; }
.hero-overlay { position: absolute; inset: 0; display: flex; justify-content: flex-end; flex-direction: column; gap: 6rpx; padding: 26rpx 28rpx; color: #FFFDF9; box-shadow: inset 0 0 0 1rpx rgba(242, 205, 137, .24); border-radius: 26rpx; background: linear-gradient(0deg, rgba(11, 37, 27, .88), rgba(11, 37, 27, .12) 72%); }
.hero-overlay text:first-child { font-family: var(--mahjong-serif); font-size: 34rpx; font-weight: 800; }
.hero-overlay text:last-child { font-size: 24rpx; color: #DFECE4; }
.bot-stats { margin: 22rpx 0 24rpx; padding: 28rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 26rpx; box-shadow: var(--mahjong-shadow); }
.bot-head, .bot-metrics, .win-feature { display: flex; align-items: center; justify-content: space-between; }
.section-title { color: var(--mahjong-ink); font-size: 30rpx; font-weight: 800; }
.practice-tag { padding: 6rpx 16rpx; color: var(--jade-brand); background: var(--jade-wash); border-radius: 999rpx; font-size: 22rpx; font-weight: 700; font-variant-numeric: tabular-nums; }
.win-feature { justify-content: flex-start; gap: 24rpx; margin: 24rpx 0; padding: 24rpx 26rpx; border-radius: 20rpx; background: var(--mahjong-ceramic); border: 1rpx solid var(--mahjong-line); }
.win-value { color: var(--jade-brand); font-size: 58rpx; line-height: 1; font-weight: 900; font-variant-numeric: tabular-nums; }
.win-label, .win-detail { display: block; }
.win-label { color: var(--mahjong-ink); font-size: 25rpx; font-weight: 800; }
.win-detail { margin-top: 6rpx; color: var(--mahjong-muted); font-size: 23rpx; font-variant-numeric: tabular-nums; }
.bot-metrics { margin: 0 0 20rpx; }
.bot-metrics view { display: flex; flex: 1; flex-direction: column; align-items: center; gap: 6rpx; }
.metric-value { color: var(--jade-brand); font-size: 36rpx; font-weight: 900; font-variant-numeric: tabular-nums; }
.metric-value.negative { color: var(--mahjong-danger); }
.metric-label, .recent { color: var(--mahjong-muted); font-size: 23rpx; }
.recent { display: block; padding-top: 14rpx; border-top: 1rpx solid var(--mahjong-line); font-variant-numeric: tabular-nums; }
.heading { display: block; color: var(--mahjong-ink); font-family: var(--mahjong-serif); font-size: 50rpx; font-weight: 800; letter-spacing: -0.02em; }
.hint { display: block; margin: 10rpx 0 20rpx; color: var(--mahjong-muted); font-size: 27rpx; line-height: 1.5; }
.stats-note { display: flex; align-items: center; gap: 12rpx; margin: 22rpx 0; color: var(--mahjong-muted); font-size: 24rpx; }
.stats-dot { width: 12rpx; height: 12rpx; background: var(--jade-action); border-radius: 50%; box-shadow: 0 0 0 6rpx var(--jade-wash); }
.empty-stats { margin-top: 20rpx; padding: 24rpx; text-align: center; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 24rpx; box-shadow: var(--mahjong-shadow); }
.empty-stats :deep(.brand-art) { height: 250rpx; }
.empty-title { display: block; margin-top: 14rpx; color: var(--mahjong-ink); font-size: 29rpx; font-weight: 800; }
.empty-copy { display: block; margin: 8rpx 4rpx; color: var(--mahjong-muted); font-size: 25rpx; line-height: 1.55; }
.state { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; margin: 22rpx 0; padding: 24rpx; color: var(--mahjong-muted); background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 22rpx; box-shadow: var(--mahjong-shadow); font-size: 26rpx; }
.state button { min-width: 112rpx; min-height: 76rpx; font-size: 25rpx; }
.friend-strip { margin: 20rpx 0 24rpx; padding: 26rpx 28rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 26rpx; box-shadow: var(--mahjong-shadow); }
.friend-chips { display: flex; flex-wrap: wrap; gap: 12rpx; margin-top: 16rpx; }
.friend-chip { display: inline-flex; align-items: center; gap: 10rpx; padding: 8rpx 18rpx 8rpx 10rpx; border-radius: 999rpx; border: 1rpx solid var(--mahjong-line); background: var(--mahjong-ceramic); color: var(--mahjong-ink); font-size: 24rpx; font-weight: 800; transition: transform .15s var(--mahjong-ease), background .18s ease, border-color .18s ease; }
.friend-chip:active { transform: scale(.96); background: var(--jade-wash); border-color: #BCD3C5; color: var(--jade-brand); }
.friend-chip-avatar { display: flex; align-items: center; justify-content: center; width: 52rpx; height: 52rpx; border-radius: 50%; background: var(--jade-brand); color: #FFFDF9; font-size: 22rpx; font-weight: 800; }
.friend-chip-name { max-width: 180rpx; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.friend-chip-arrow { color: var(--jade-brand); font-size: 28rpx; line-height: 1; }
@keyframes hero-settle { from { transform: scale(1.04); opacity: .92; } to { transform: scale(1); opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .stats-hero image { animation: none; } .friend-chip { transition: none; } }
</style>
