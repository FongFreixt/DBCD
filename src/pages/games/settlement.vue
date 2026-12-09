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
.page { padding: 34rpx 28rpx 150rpx; }
.heading { display: block; color: var(--mahjong-ink); font-size: 42rpx; font-weight: 800; }
.hint { display: block; margin: 16rpx 0 24rpx; color: var(--mahjong-muted); font-size: 24rpx; line-height: 1.55; }
.review-banner { display: flex; align-items: center; gap: 15rpx; margin: 18rpx 0 22rpx; padding: 20rpx; color: #fff; background: var(--mahjong-felt); border-radius: 20rpx; }
.banner-seal { display: flex; align-items: center; justify-content: center; flex: none; width: 58rpx; height: 58rpx; color: var(--mahjong-felt); background: var(--mahjong-ivory); border-radius: 19rpx; font-size: 28rpx; font-weight: 850; }
.banner-title, .banner-copy { display: block; }
.banner-title { font-size: 26rpx; font-weight: 800; }
.banner-copy { margin-top: 5rpx; color: rgba(255,255,255,.76); font-size: 19rpx; }
.score-card { margin: 14rpx 0; padding: 22rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 21rpx; box-shadow: var(--mahjong-shadow); }
.player-head { display: flex; align-items: center; gap: 11rpx; }
.seat-mark { display: flex; align-items: center; justify-content: center; width: 45rpx; height: 45rpx; color: var(--mahjong-felt); background: #E4EDE1; border-radius: 15rpx; font-size: 21rpx; font-weight: 850; }
.player-name { flex: 1; color: var(--mahjong-ink); font-size: 26rpx; font-weight: 800; }
.auto-tag { padding: 6rpx 10rpx; color: var(--mahjong-felt); background: #ECF2E9; border-radius: 20rpx; font-size: 18rpx; }
.win-details { margin-top: 17rpx; padding: 3rpx 14rpx; background: #F4F6EF; border-radius: 14rpx; }
.win-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8rpx; padding: 12rpx 0; border-bottom: 1rpx solid var(--mahjong-line); }
.win-row:last-child { border-bottom: 0; }
.pattern-name { color: var(--mahjong-ink); font-size: 21rpx; font-weight: 700; }
.fan-total { padding: 3rpx 8rpx; color: var(--mahjong-cinnabar); background: #F8E9E4; border-radius: 10rpx; font-size: 18rpx; font-weight: 700; }
.win-meta { flex-basis: 100%; color: var(--mahjong-muted); font-size: 18rpx; }
.score-values { display: flex; align-items: center; justify-content: space-between; margin-top: 18rpx; padding-top: 16rpx; border-top: 1rpx solid var(--mahjong-line); }
.score-values > view { display: flex; flex-direction: column; gap: 4rpx; }
.score-label { color: var(--mahjong-muted); font-size: 19rpx; }
.score-number { color: var(--mahjong-ink); font-size: 29rpx; font-weight: 850; }
.final-value { text-align: right; }
.final-value .score-number { color: var(--mahjong-felt); }
.equals { color: var(--mahjong-bamboo); font-size: 28rpx; }
.side-scores { display: flex; justify-content: space-between; margin-top: 13rpx; padding: 12rpx; color: var(--mahjong-muted); background: #F6F5EE; border-radius: 12rpx; font-size: 20rpx; }
.side-value { margin-left: 5rpx; color: var(--mahjong-ink); font-weight: 750; }
.record-list { margin-top: 16rpx; padding-top: 14rpx; border-top: 1rpx solid var(--mahjong-line); }.record-heading { display: block; margin-bottom: 6rpx; color: var(--mahjong-ink); font-size: 23rpx; font-weight: 800; }.record-row { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; padding: 10rpx 0; color: var(--mahjong-muted); font-size: 20rpx; line-height: 1.5; }.record-row text:last-child { flex: none; font-size: 23rpx; font-weight: 800; }.credit { color: var(--mahjong-felt); }.debit { color: var(--mahjong-cinnabar); }.record-empty { color: var(--mahjong-muted); font-size: 20rpx; }
.score-total { display: flex; flex-direction: column; align-items: center; gap: 3rpx; margin: 22rpx 0; padding: 20rpx; color: #fff; background: var(--mahjong-felt); border-radius: 20rpx; font-size: 21rpx; }
.total-number { font-size: 38rpx; font-weight: 850; }
.total-note { color: rgba(255,255,255,.75); font-size: 19rpx; }
.page > button { width: 100%; }
</style>
