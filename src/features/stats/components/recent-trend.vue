<template>
  <view class="trend">
    <view class="trend-head"><text class="title">最近结算</text><text class="trend-caption">得分变化</text></view>
    <text v-if="!items.length" class="muted">暂无结算记录</text>
    <view v-if="items.length" class="trend-rail"><view v-for="(item, index) in items" :key="item._id || `${item.roundId}-${index}`" class="line" :class="Number(item.score) >= 0 ? 'positive' : 'negative'" :style="{ '--bar-delay': `${Math.min(index, 12) * 28}ms` }">
      <view class="trend-bar-wrap"><view class="trend-bar" :style="{ height: `${Math.max(18, Math.min(100, Math.abs(Number(item.score) || 0) / 10))}%` }"></view></view><text class="score">{{ Number(item.score) > 0 ? '+' : '' }}{{ item.score }}</text><text class="round-label">{{ index + 1 }}</text>
    </view></view>
  </view>
</template>

<script setup>
defineProps({ items: { type: Array, required: true } })
</script>

<style scoped>
.trend { margin: 16rpx 0 30rpx; padding: 24rpx 26rpx; color: var(--mahjong-ink); background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 24rpx; box-shadow: var(--mahjong-shadow); }
.trend-head { display: flex; align-items: baseline; justify-content: space-between; }
.title { color: var(--mahjong-ink); font-size: 27rpx; font-weight: 800; }
.trend-caption { color: var(--mahjong-muted); font-size: 22rpx; }
.trend-rail { display: flex; align-items: stretch; gap: 6rpx; height: 158rpx; margin-top: 16rpx; padding-top: 14rpx; border-top: 1rpx solid var(--mahjong-line); }
.line { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: flex-end; min-width: 0; gap: 5rpx; }
.trend-bar-wrap { display: flex; align-items: flex-end; justify-content: center; width: 100%; height: 92rpx; }
.trend-bar { width: 20rpx; max-height: 92rpx; min-height: 8rpx; border-radius: 10rpx 10rpx 3rpx 3rpx; transform-origin: bottom center; animation: bar-grow .45s cubic-bezier(.16, 1, .3, 1) var(--bar-delay, 0ms) both; }
.positive .trend-bar { background: linear-gradient(180deg, #217D5B, var(--jade-brand)); }
.negative .trend-bar { background: linear-gradient(180deg, #CF5B4F, var(--mahjong-cinnabar)); }
.score { max-width: 100%; overflow: hidden; color: var(--mahjong-ink); font-size: 21rpx; font-weight: 700; font-variant-numeric: tabular-nums; text-overflow: ellipsis; white-space: nowrap; }
.round-label { color: var(--mahjong-muted); font-size: 20rpx; font-variant-numeric: tabular-nums; }
.muted { display: block; margin-top: 12rpx; color: var(--mahjong-muted); font-size: 24rpx; }
@keyframes bar-grow { from { opacity: .25; transform: scaleY(.08); } to { opacity: 1; transform: scaleY(1); } }
@media (prefers-reduced-motion: reduce) { .trend-bar { animation: none; } }
</style>
