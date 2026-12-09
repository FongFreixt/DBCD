<template>
  <view class="page">
    <view class="page-intro"><text class="heading">战绩统计</text><text class="hint">每一局的得失，都算数。</text></view>
    <view class="stats-hero"><image src="/static/stats-hero.png" mode="aspectFill" /><view class="hero-overlay"><text>山城牌局档案</text><text>回看打法，找到下一局的手感。</text></view></view>
    <view class="bot-stats"><view class="bot-head"><text class="section-title">人机练习</text><text class="practice-tag">独立统计</text></view><view class="win-feature"><text class="win-value">{{ botSummary.winRate }}%</text><view><text class="win-label">胡牌胜率</text><text class="win-detail">{{ botSummary.wins }} 胡 / {{ botSummary.matches }} 局</text></view></view><view class="bot-metrics"><view><text class="metric-value">{{ botSummary.matches }}</text><text class="metric-label">已完成</text></view><view><text class="metric-value" :class="{ negative: botSummary.totalScore < 0 }">{{ botSummary.totalScore > 0 ? '+' : '' }}{{ botSummary.totalScore }}</text><text class="metric-label">累计分</text></view></view><text v-if="botResults.length" class="recent">最近一局 {{ botResults[0].won ? '胡牌' : '未胡' }} · {{ botResults[0].score > 0 ? '+' : '' }}{{ botResults[0].score }} 分</text><text v-else class="recent">还没有人机战绩，去牌局页开一桌试试。</text></view>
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
import PlayerSummary from '../../features/stats/components/player-summary.vue'
import RecentTrend from '../../features/stats/components/recent-trend.vue'
import ChuanYuBrandArt from '../../components/ChuanYuBrandArt.vue'
import FloatingPillNav from '../../components/FloatingPillNav.vue'
import { readBotResults, summarizeBotResults } from '../../features/games/bot-history.js'

const summaries = ref([])
const trends = ref({})
const loading = ref(false)
const error = ref('')
const botResults = ref([])
const botSummary = ref({ matches: 0, wins: 0, winRate: 0, totalScore: 0 })

async function load() {
  summaries.value = []
  trends.value = {}
  loading.value = true
  error.value = ''
  const ownerId = getAuthSession().uid
  botResults.value = readBotResults(ownerId)
  botSummary.value = summarizeBotResults(botResults.value)
  if (!ownerId) { loading.value = false; error.value = '请先登录后查看个人统计'; return }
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
.page { padding: 42rpx 28rpx 160rpx; }
.page-intro { margin: 6rpx 0 24rpx; }
.stats-hero { position: relative; height: 250rpx; overflow: hidden; border-radius: 24rpx; background: var(--mahjong-felt); box-shadow: var(--mahjong-shadow); }.stats-hero image { width: 100%; height: 100%; }.hero-overlay { position: absolute; inset: 0; display: flex; justify-content: flex-end; flex-direction: column; gap: 5rpx; padding: 22rpx; color: #fff; background: linear-gradient(0deg,rgba(5,39,27,.73),transparent 75%); }.hero-overlay text:first-child { font-size: 29rpx; font-weight: 900; }.hero-overlay text:last-child { font-size: 20rpx; }
.bot-stats { margin: 20rpx 0 25rpx; padding: 27rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 22rpx; box-shadow: var(--mahjong-shadow); }.bot-head,.bot-metrics,.win-feature { display: flex; align-items: center; justify-content: space-between; }.section-title { color: var(--mahjong-ink); font-size: 29rpx; font-weight: 800; }.practice-tag { padding: 6rpx 12rpx; color: var(--mahjong-primary); background: var(--mahjong-soft); border-radius: 20rpx; font-size: 19rpx; }.win-feature { justify-content: flex-start; gap: 22rpx; margin: 28rpx 0; padding: 20rpx 23rpx; border-radius: 18rpx; background: #E6EFE4; }.win-value { color: var(--mahjong-felt); font-size: 58rpx; line-height: 1; font-weight: 900; font-variant-numeric: tabular-nums; }.win-label,.win-detail { display: block; }.win-label { color: var(--mahjong-felt); font-size: 25rpx; font-weight: 800; }.win-detail { margin-top: 5rpx; color: var(--mahjong-muted); font-size: 20rpx; }.bot-metrics { margin: 0 0 19rpx; }.bot-metrics view { display: flex; flex: 1; flex-direction: column; align-items: center; gap: 7rpx; }.metric-value { color: var(--mahjong-felt); font-size: 34rpx; font-weight: 900; }.metric-value.negative { color: var(--mahjong-danger); }.metric-label,.recent { color: var(--mahjong-muted); font-size: 20rpx; }.recent { display: block; padding-top: 13rpx; border-top: 1rpx solid var(--mahjong-line); }
.heading { display: block; color: var(--mahjong-text); font-size: 48rpx; font-weight: 800; }
.hint { display: block; margin: 12rpx 0 20rpx; color: var(--mahjong-muted); font-size: 24rpx; }
.stats-note { display: flex; align-items: center; gap: 12rpx; margin: 22rpx 0; color: var(--mahjong-muted); font-size: 22rpx; }
.stats-dot { width: 12rpx; height: 12rpx; background: var(--mahjong-bamboo); border-radius: 50%; box-shadow: 0 0 0 6rpx #E3EEE2; }
.empty-stats { margin-top: 20rpx; padding: 20rpx; text-align: center; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 22rpx; }
.empty-stats :deep(.brand-art) { height: 250rpx; }
.empty-title { display: block; margin-top: 13rpx; color: var(--mahjong-ink); font-size: 28rpx; font-weight: 800; }
.empty-copy { display: block; margin: 8rpx 4rpx; color: var(--mahjong-muted); font-size: 22rpx; line-height: 1.55; }
.state { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; margin: 22rpx 0; padding: 22rpx; color: var(--mahjong-muted); background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 18rpx; box-shadow: var(--mahjong-shadow); }
.hint { font-size: 28rpx; line-height: 1.5; }
.hero-overlay text:last-child, .practice-tag, .win-detail, .metric-label, .recent { font-size: 25rpx; line-height: 1.5; }
.empty-copy, .stats-note, .state { font-size: 26rpx; }
.state button { min-width: 96rpx; min-height: 96rpx; font-size: 26rpx; }
</style>
