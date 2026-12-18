<template>
  <view class="page">
    <view class="profile-banner">
      <cloud-image v-if="profile?.avatarUrl" :src="profile.avatarUrl" width="96rpx" height="96rpx" border-radius="50%" mode="aspectFill" />
      <view v-else class="banner-avatar">{{ (displayName || '友').slice(0, 1) }}</view>
      <view class="banner-copy">
        <text class="banner-name">{{ displayName }}</text>
        <text class="banner-sub">{{ profile?.username ? `@${profile.username} · ` : '' }}好友历史战绩档案</text>
      </view>
    </view>

    <text v-if="loading" class="hint">正在加载好友历史战绩…</text>
    <view v-else-if="error" class="state-card">
      <text class="state-text">{{ error }}</text>
      <button size="mini" @click="load">重试</button>
    </view>
    <template v-else-if="data">
      <PlayerSummary :item="data.summary" />
      <RecentTrend :items="data.trend || []" />
      <view class="history-card">
        <view class="history-head">
          <text class="history-title">最近联机对局</text>
          <text class="history-count">近 {{ data.recentGames.length }} 局</text>
        </view>
        <text v-if="!data.recentGames.length" class="empty-copy">对方还没有已归档的联机历史对局，快邀 TA 来开一桌吧。</text>
        <view v-for="game in data.recentGames" :key="game.gameId" class="game-item">
          <view class="game-top">
            <text class="game-meta">底分 {{ game.baseScore }} · {{ formatTime(game.createdAt) }}</text>
            <text class="game-score" :class="{ negative: String(game.myScore).startsWith('-') }">{{ signedScore(game.myScore) }} 分</text>
          </view>
          <view class="game-seats">
            <text v-for="seat in game.players" :key="seat.seat" class="seat-pill" :class="{ highlight: seat.isTarget }">
              {{ seat.nickname }} {{ signedScore(seat.score) }}
            </text>
          </view>
        </view>
      </view>
    </template>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { requireAuth } from '../../features/auth/require-auth.js'
import { getFriendsApi, explainSocialError } from '../../features/social/friends-api.js'
import PlayerSummary from '../../features/stats/components/player-summary.vue'
import RecentTrend from '../../features/stats/components/recent-trend.vue'
import CloudImage from '../../uni_modules/uni-id-pages/components/cloud-image/cloud-image.vue'

const targetUid = ref('')
const fallbackName = ref('')
const loading = ref(false)
const error = ref('')
const data = ref(null)

const profile = computed(() => data.value?.profile || null)
const displayName = computed(() => profile.value?.nickname || fallbackName.value || '好友')
const signedScore = value => String(value ?? '0').replace(/^(?=\d*[1-9])/, '+')

function formatTime(ts) {
  if (!Number.isFinite(Number(ts)) || Number(ts) <= 0) return '历史对局'
  const date = new Date(Number(ts))
  const pad = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

async function load() {
  if (!targetUid.value) { error.value = '缺少好友标识'; return }
  loading.value = true
  error.value = ''
  try {
    requireAuth()
    data.value = await getFriendsApi().getFriendStats({ targetUid: targetUid.value })
  } catch (err) {
    data.value = null
    error.value = explainSocialError(err)
  } finally {
    loading.value = false
  }
}

onLoad(options => {
  targetUid.value = String(options?.uid || '')
  fallbackName.value = options?.name ? decodeURIComponent(String(options.name)) : ''
})
onShow(() => { void load() })
</script>

<style scoped>
.page { max-width: 960rpx; margin: 0 auto; padding: 34rpx 28rpx 88rpx; }
.profile-banner { display: flex; align-items: center; gap: 22rpx; padding: 30rpx; border-radius: 28rpx; border: 1rpx solid rgba(223, 200, 150, .34); color: #FAF5E8; background: linear-gradient(145deg, #103526, #174E39 72%, #1D5E45); box-shadow: var(--mahjong-shadow-hero); margin-bottom: 24rpx; }
.banner-avatar { display: flex; flex: none; align-items: center; justify-content: center; width: 96rpx; height: 96rpx; border-radius: 50%; background: linear-gradient(155deg, #F7EBD2, #E2CE9F); color: var(--jade-house); font-family: var(--mahjong-serif); font-size: 40rpx; font-weight: 900; border: 2rpx solid rgba(245, 214, 142, .45); }
.banner-copy { flex: 1; min-width: 0; }
.banner-name, .banner-sub { display: block; }
.banner-name { font-family: var(--mahjong-serif); font-size: 38rpx; font-weight: 800; color: #FFFDF9; }
.banner-sub { margin-top: 6rpx; font-size: 24rpx; color: #CFE0D5; }
.hint { display: block; margin: 24rpx 0; color: var(--mahjong-muted); font-size: 26rpx; text-align: center; }
.state-card { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; padding: 24rpx; border-radius: 22rpx; border: 1rpx solid var(--mahjong-line); background: var(--mahjong-surface); box-shadow: var(--mahjong-shadow); }
.state-text { color: var(--mahjong-danger); font-size: 25rpx; line-height: 1.5; }
.history-card { padding: 28rpx; border-radius: 26rpx; border: 1rpx solid var(--mahjong-line); background: var(--mahjong-surface); box-shadow: var(--mahjong-shadow); }
.history-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14rpx; }
.history-title { color: var(--mahjong-ink); font-size: 29rpx; font-weight: 800; }
.history-count { padding: 5rpx 16rpx; border-radius: 999rpx; background: var(--jade-wash); color: var(--jade-brand); font-size: 22rpx; font-weight: 700; font-variant-numeric: tabular-nums; }
.empty-copy { display: block; padding: 14rpx 0; color: var(--mahjong-muted); font-size: 25rpx; line-height: 1.55; }
.game-item { padding: 18rpx 0; border-top: 1rpx solid var(--mahjong-line); }
.game-top { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; margin-bottom: 10rpx; }
.game-meta { color: var(--mahjong-muted); font-size: 23rpx; font-variant-numeric: tabular-nums; }
.game-score { color: var(--jade-brand); font-size: 32rpx; font-weight: 900; font-variant-numeric: tabular-nums; }
.game-score.negative { color: var(--mahjong-danger); }
.game-seats { display: flex; flex-wrap: wrap; gap: 8rpx; }
.seat-pill { padding: 6rpx 14rpx; border-radius: 999rpx; background: var(--mahjong-ceramic); color: var(--mahjong-muted); font-size: 22rpx; font-variant-numeric: tabular-nums; }
.seat-pill.highlight { background: var(--jade-wash); color: var(--jade-brand); font-weight: 800; }
</style>
