<template>
  <view class="card">
    <view class="player-head"><view class="avatar">{{ (item.nickname || '牌').slice(0, 1) }}</view><view class="name-copy"><text class="name">{{ item.nickname }}</text><text class="rounds">累计 {{ item.rounds }} 局</text></view><view class="win-rate"><text class="rate-number">{{ item.winRate }}%</text><text class="rate-label">胜率</text></view></view>
    <view class="metric-grid"><view class="metric primary-metric"><text class="metric-value">{{ item.scoreTotal }}</text><text class="metric-label">总得分</text></view><view class="metric"><text class="metric-value">{{ item.wins }}</text><text class="metric-label">胜局</text></view><view class="metric"><text class="metric-value">{{ item.firstPlaces }}</text><text class="metric-label">第一名</text></view><view class="metric"><text class="metric-value">{{ item.bestStreak }}</text><text class="metric-label">最佳连胜</text></view></view>
    <view class="extra-stats"><text>场均 {{ item.averageScore }}</text><text>自摸 {{ item.selfDraws }}</text><text>点炮 {{ item.discards }}</text></view>
  </view>
</template>

<script setup>
defineProps({ item: { type: Object, required: true } })
</script>

<style scoped>
.card { display: flex; flex-direction: column; gap: 16rpx; margin: 16rpx 0; padding: 22rpx; color: var(--mahjong-ink); background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 22rpx; box-shadow: var(--mahjong-shadow); line-height: 1.45; }
.player-head { display: flex; align-items: center; gap: 12rpx; }
.avatar { display: flex; align-items: center; justify-content: center; width: 64rpx; height: 64rpx; color: #fff; background: var(--mahjong-felt); border-radius: 21rpx; font-size: 28rpx; font-weight: 800; }
.name-copy { flex: 1; }
.name { display: block; color: var(--mahjong-ink); font-size: 27rpx; font-weight: 800; }
.rounds, .rate-label { display: block; margin-top: 4rpx; color: var(--mahjong-muted); font-size: 18rpx; }
.win-rate { min-width: 88rpx; text-align: right; }
.rate-number { color: var(--mahjong-cinnabar); font-size: 32rpx; font-weight: 850; font-variant-numeric: tabular-nums; }
.metric-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7rpx; padding: 14rpx 8rpx; background: #EFF5EC; border-radius: 16rpx; }
.metric { display: flex; flex-direction: column; align-items: center; gap: 5rpx; }
.metric-value { color: var(--mahjong-ink); font-size: 24rpx; font-weight: 800; font-variant-numeric: tabular-nums; }
.primary-metric .metric-value { color: var(--mahjong-felt); }
.metric-label { color: var(--mahjong-muted); font-size: 18rpx; }
.extra-stats { display: flex; justify-content: space-between; gap: 5rpx; color: var(--mahjong-muted); font-size: 20rpx; font-variant-numeric: tabular-nums; }
</style>
