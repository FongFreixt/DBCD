<template>
  <view class="page">
    <text class="heading">结算审核</text>
    <view class="review-banner"><view class="banner-seal">算</view><view><text class="banner-title">自动计分已锁定</text><text class="banner-copy">云端按公认番型规则计算，不能手动改分</text></view></view>
    <view v-for="(line, playerIndex) in lines" :key="line.playerId" class="score-card">
      <view class="player-head"><view class="seat-mark">{{ ['东','南','西','北'][playerIndex] }}</view><text class="player-name">{{ line.nickname || line.playerId }}</text><text class="auto-tag">自动计算</text></view>
      <view v-if="(line.winDetails || []).length" class="win-details"><view v-for="(win, index) in line.winDetails || []" :key="index" class="win-row"><text class="pattern-name">{{ win.basePattern || '牌型' }}</text><text class="fan-total">{{ win.totalFan }} 番</text><text class="win-meta">根 {{ win.rootCount }}　附加 {{ win.addOnFan }}　×{{ win.multiplier }}</text></view></view>
      <view class="score-values"><view><text class="score-label">自动分</text><text class="score-number">{{ line.autoScore }}</text></view><text class="equals">＝</text><view class="final-value"><text class="score-label">最终分</text><text class="score-number">{{ line.finalScore }}</text></view></view>
      <view class="side-scores"><text>杠分 <text class="side-value">{{ line.kongScore ?? '0' }}</text></text><text>流局分 <text class="side-value">{{ line.drawScore ?? '0' }}</text></text></view>
      <view class="record-list"><text class="record-heading">得分与扣分记录</text><view v-for="(record, index) in line.scoreRecords || []" :key="index" class="record-row"><text>{{ record.type === 'credit' ? '得分' : '扣分' }} · {{ scoreCategory(record.category) }} · {{ record.type === 'credit' ? '来自' : '支付给' }} {{ playerName(record.playerId) }}</text><text :class="record.type === 'credit' ? 'credit' : 'debit'">{{ record.type === 'credit' ? '+' : '−' }}{{ record.amount }}</text></view><text v-if="!line.scoreRecords?.length" class="record-empty">暂无得分或扣分</text></view>
    </view>
    <view class="score-total"><text>四人总分校验</text><text class="total-number">{{ totalScore }}</text><text class="total-note">{{ isBalanced ? '总分平衡，可以确认' : '四人分数尚未平衡' }}</text></view>
    <text v-if="message" class="hint">{{ message }}</text>
    <button :disabled="busy || !lines.length || !isBalanced || settled" type="primary" @click="confirm">{{ settled ? '已确认' : '确认结算' }}</button>
  </view>
</template>

<script setup>
import { onLoad } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { getGameApi } from '../../features/games/game-api.js'
import { createSettlementStore } from '../../features/games/settlement-store.js'

const lines = ref([])
const message = ref('正在加载云端结算预览…')
const busy = ref(false)
const settled = ref(false)
const totalScore = computed(() => lines.value.reduce((sum, line) => sum + BigInt(line.finalScore || '0'), 0n).toString())
const isBalanced = computed(() => lines.value.length === 4 && totalScore.value === '0')
let store
const scoreCategory = category => ({ win: '胡牌', kong: '杠牌', draw: '流局' })[category] || '计分'
const playerName = playerId => lines.value.find(line => line.playerId === playerId)?.nickname || '牌友'
onLoad(async query => {
  try {
    store = createSettlementStore(getGameApi())
    const preview = await store.preview(query.roundId)
    lines.value = preview.lines || []
    message.value = lines.value.length ? '' : '暂无结算数据'
  } catch (error) { message.value = error?.message || '加载失败，请返回重试' }
})
async function confirm() {
  busy.value = true
  try { await store.confirm(); settled.value = true; message.value = '结算已确认并锁定' }
  catch (error) { message.value = error?.message || '确认失败，请重试' }
  finally { busy.value = false }
}
</script>

<style scoped>
.page { max-width: 960rpx; margin: 0 auto; padding: 36rpx 28rpx 120rpx; }
.heading { display: block; color: var(--mahjong-ink); font-family: var(--mahjong-serif); font-size: 46rpx; font-weight: 800; letter-spacing: -0.02em; }
.hint { display: block; margin: 16rpx 0 24rpx; color: var(--mahjong-muted); font-size: 25rpx; line-height: 1.55; }
.review-banner { display: flex; align-items: center; gap: 16rpx; margin: 20rpx 0 24rpx; padding: 24rpx 26rpx; color: #FAF5E8; background: linear-gradient(145deg, #103526, #174E39 72%, #1D5E45); border: 1rpx solid rgba(223, 200, 150, .34); border-radius: 26rpx; box-shadow: var(--mahjong-shadow-hero); }
.banner-seal { display: flex; align-items: center; justify-content: center; flex: none; width: 62rpx; height: 62rpx; color: var(--jade-house); background: linear-gradient(155deg, #F7EBD2, #E2CE9F); border-radius: 20rpx; font-family: var(--mahjong-serif); font-size: 30rpx; font-weight: 900; }
.banner-title, .banner-copy { display: block; }
.banner-title { font-size: 28rpx; font-weight: 800; color: #FFFDF9; }
.banner-copy { margin-top: 6rpx; color: #CFE0D5; font-size: 22rpx; }
.score-card { margin: 16rpx 0; padding: 26rpx 28rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 26rpx; box-shadow: var(--mahjong-shadow); }
.player-head { display: flex; align-items: center; gap: 12rpx; }
.seat-mark { display: flex; align-items: center; justify-content: center; width: 48rpx; height: 48rpx; color: var(--mahjong-felt); background: var(--jade-wash); border-radius: 50%; font-size: 23rpx; font-weight: 800; }
.player-name { flex: 1; color: var(--mahjong-ink); font-size: 28rpx; font-weight: 800; }
.auto-tag { padding: 6rpx 14rpx; color: var(--mahjong-felt); background: var(--jade-wash); border-radius: 999rpx; font-size: 21rpx; font-weight: 700; }
.win-details { margin-top: 18rpx; padding: 4rpx 18rpx; background: var(--mahjong-ceramic); border-radius: 16rpx; }
.win-row { display: flex; align-items: center; flex-wrap: wrap; gap: 10rpx; padding: 12rpx 0; border-bottom: 1rpx solid var(--mahjong-line); }
.win-row:last-child { border-bottom: 0; }
.pattern-name { color: var(--mahjong-ink); font-size: 24rpx; font-weight: 800; }
.fan-total { padding: 3rpx 12rpx; color: #63410B; background: #EFE0BE; border-radius: 999rpx; font-size: 21rpx; font-weight: 800; font-variant-numeric: tabular-nums; }
.win-meta { flex-basis: 100%; color: var(--mahjong-muted); font-size: 22rpx; font-variant-numeric: tabular-nums; }
.score-values { display: flex; align-items: center; justify-content: space-between; margin-top: 18rpx; padding-top: 16rpx; border-top: 1rpx solid var(--mahjong-line); }
.score-values > view { display: flex; flex-direction: column; gap: 4rpx; }
.score-label { color: var(--mahjong-muted); font-size: 22rpx; }
.score-number { color: var(--mahjong-ink); font-size: 32rpx; font-weight: 900; font-variant-numeric: tabular-nums; }
.final-value { text-align: right; }
.final-value .score-number { color: var(--mahjong-felt); }
.equals { color: var(--mahjong-bamboo); font-size: 28rpx; }
.side-scores { display: flex; justify-content: space-between; margin-top: 14rpx; padding: 14rpx 18rpx; color: var(--mahjong-muted); background: var(--mahjong-ceramic); border-radius: 14rpx; font-size: 23rpx; font-variant-numeric: tabular-nums; }
.side-value { margin-left: 6rpx; color: var(--mahjong-ink); font-weight: 800; }
.record-list { margin-top: 16rpx; padding-top: 14rpx; border-top: 1rpx solid var(--mahjong-line); }
.record-heading { display: block; margin-bottom: 8rpx; color: var(--mahjong-ink); font-size: 25rpx; font-weight: 800; }
.record-row { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; padding: 10rpx 0; color: var(--mahjong-muted); font-size: 23rpx; line-height: 1.5; }
.record-row text:last-child { flex: none; font-size: 25rpx; font-weight: 800; font-variant-numeric: tabular-nums; }
.credit { color: var(--mahjong-felt); }
.debit { color: var(--mahjong-cinnabar); }
.record-empty { color: var(--mahjong-muted); font-size: 23rpx; }
.score-total { display: flex; flex-direction: column; align-items: center; gap: 6rpx; margin: 24rpx 0; padding: 26rpx; color: #FAF5E8; background: linear-gradient(145deg, #103526, #174E39 72%, #1D5E45); border: 1rpx solid rgba(223, 200, 150, .34); border-radius: 26rpx; box-shadow: var(--mahjong-shadow-hero); font-size: 23rpx; }
.total-number { font-size: 44rpx; font-weight: 900; color: #F5D68E; font-variant-numeric: tabular-nums; }
.total-note { color: #CFE0D5; font-size: 22rpx; }
.page > button { width: 100%; min-height: 96rpx; font-size: 29rpx; font-weight: 800; }
</style>
