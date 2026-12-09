<template>
  <view class="page">
    <text class="heading">牌局详情</text>
    <text v-if="loading" class="hint">正在加载牌局…</text>
    <view v-else-if="error" class="state"><text>{{ error }}</text><button size="mini" @click="load">重试</button></view>
    <template v-else-if="detail">
      <view class="scoreboard">
        <view class="scoreboard-top"><view><text class="scoreboard-kicker">川麻 · 血战到底</text><text class="scoreboard-title">本桌记分</text></view><text class="game-status" :class="detail.game.status === 'finished' ? 'finished' : ''">{{ detail.game.status === 'finished' ? '已结束' : '进行中' }}</text></view>
        <text class="base-caption">底分 {{ detail.game.base_score }} 分</text>
        <view class="score-grid"><view v-for="player in detail.players" :key="player.player_id" class="score-player"><text class="seat">{{ player.seat }} 位</text><text class="player-name">{{ player.nickname }}</text><text class="player-score">{{ player.final_score }}</text><text class="score-caption">累计得分</text></view></view>
      </view>
      <text v-if="!detail.rounds.length" class="hint">暂无回合记录。</text>
      <view v-for="(round, index) in detail.rounds" :key="round._id" class="round-card">
        <view class="round-head"><view><text class="round-kicker">ROUND {{ String(index + 1).padStart(2, '0') }}</text><text class="section">第 {{ index + 1 }} 回合</text></view><text class="round-status" :class="round.status === 'settled' ? 'settled' : ''">{{ round.status === 'settled' ? '已结算' : '进行中' }}</text></view>
        <view v-if="round.settlements.length" class="round-results"><view v-for="line in round.settlements" :key="line._id || line.player_id" class="result-line"><view><text class="result-name">{{ line.playerName }}</text><text class="result-meta">{{ line.total_fan }} 番</text></view><text class="result-score">{{ line.final_score }}</text></view></view>
        <view class="round-timeline"><text v-if="!round.actions.length" class="hint">暂无操作记录</text><view v-for="action in round.actions" :key="action._id || action.sequence" class="timeline-event" :class="{ undone: action.is_undone }"><view class="event-dot"></view><view class="event-copy"><text class="event-name">{{ action.playerName }} · {{ actionLabel(action.action_type) }}</text><text class="event-meta">#{{ action.sequence }}<template v-if="action.tile">　{{ action.tile }}</template><template v-if="action.is_undone">　已撤销</template></text></view></view></view>
        <text v-if="!round.settlements.length" class="pending-note">本回合尚未结算</text>
      </view>
    </template>
    <text v-else class="hint">暂无牌局详情。</text>
  </view>
</template>

<script setup>
import { onLoad } from '@dcloudio/uni-app'
import { ref } from 'vue'
import { getAuthSession } from '../../features/auth/session.js'
import { makeStatsRepository } from '../../features/stats/stats-repository.js'

const gameId = ref('')
const detail = ref(null)
const loading = ref(false)
const error = ref('')
const labels = { draw: '摸牌', discard: '出牌', pung: '碰牌', kong: '杠牌', win: '胡牌', wall_draw: '流局' }
const actionLabel = type => labels[type] || type

async function load() {
  detail.value = null
  loading.value = true
  error.value = ''
  const ownerId = getAuthSession().uid
  if (!ownerId) { loading.value = false; error.value = '请先登录后查看牌局详情'; return }
  try {
    const repository = makeStatsRepository({ db: uniCloud.database(),
      getUserId: () => getAuthSession().uid })
    const result = await repository.gameDetail(gameId.value)
    if (getAuthSession().uid === ownerId) detail.value = result
  } catch (cause) { detail.value = null; error.value = cause?.message || '详情加载失败，请重试' }
  finally { loading.value = false }
}

onLoad(options => { gameId.value = options?.id || ''; load() })
</script>

<style scoped>
.page { padding: 34rpx 28rpx 150rpx; }
.heading { display: block; margin-bottom: 24rpx; color: var(--mahjong-ink); font-size: 42rpx; font-weight: 800; }
.scoreboard, .round-card { margin: 16rpx 0; padding: 24rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 22rpx; box-shadow: var(--mahjong-shadow); }
.scoreboard { color: #fff; background: var(--mahjong-felt); border: 0; }
.scoreboard-top, .round-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12rpx; }
.scoreboard-kicker, .round-kicker { display: block; margin-bottom: 5rpx; color: rgba(255,255,255,.7); font-size: 18rpx; letter-spacing: 2rpx; }
.scoreboard-title { display: block; font-size: 30rpx; font-weight: 800; }
.game-status, .round-status { padding: 7rpx 13rpx; color: var(--mahjong-felt); background: #E3EEE2; border-radius: 30rpx; font-size: 20rpx; }
.game-status.finished, .round-status.settled { color: #69766C; background: #EFF1EA; }
.base-caption { display: block; margin-top: 9rpx; color: rgba(255,255,255,.72); font-size: 21rpx; }
.score-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10rpx; margin-top: 20rpx; }
.score-player { position: relative; display: flex; flex-direction: column; min-height: 140rpx; padding: 16rpx; color: var(--mahjong-ink); background: rgba(255,252,245,.97); border-radius: 16rpx; }
.seat { color: var(--mahjong-muted); font-size: 18rpx; }
.player-name { margin-top: 4rpx; font-size: 22rpx; font-weight: 700; }
.player-score { margin-top: auto; color: var(--mahjong-felt); font-size: 31rpx; font-weight: 850; }
.score-caption { position: absolute; right: 13rpx; bottom: 18rpx; color: var(--mahjong-muted); font-size: 17rpx; }
.round-kicker { color: var(--mahjong-muted); }
.section { display: block; color: var(--mahjong-ink); font-size: 29rpx; font-weight: 800; }
.round-results { margin-top: 20rpx; padding: 3rpx 16rpx; background: #F2F5EE; border-radius: 15rpx; }
.result-line { display: flex; align-items: center; justify-content: space-between; padding: 13rpx 0; border-bottom: 1rpx solid var(--mahjong-line); }
.result-line:last-child { border-bottom: 0; }
.result-name, .result-score { color: var(--mahjong-ink); font-size: 23rpx; font-weight: 750; }
.result-meta { margin-left: 10rpx; color: var(--mahjong-muted); font-size: 19rpx; }
.result-score { color: var(--mahjong-felt); font-size: 27rpx; }
.round-timeline { margin-top: 20rpx; }
.timeline-event { position: relative; display: flex; gap: 13rpx; padding: 0 0 17rpx 5rpx; }
.timeline-event:not(:last-child):before { position: absolute; top: 17rpx; bottom: -1rpx; left: 11rpx; width: 2rpx; content: ''; background: #DBE5D8; }
.event-dot { z-index: 1; flex: none; width: 14rpx; height: 14rpx; margin-top: 6rpx; background: var(--mahjong-bamboo); border: 3rpx solid #EDF3EC; border-radius: 50%; }
.event-copy { display: flex; flex: 1; justify-content: space-between; gap: 10rpx; }
.event-name { color: var(--mahjong-ink); font-size: 22rpx; }
.event-meta { color: var(--mahjong-muted); font-size: 19rpx; }
.undone .event-name { color: #849086; text-decoration: line-through; }
.pending-note { display: block; margin-top: 12rpx; padding: 12rpx; color: var(--mahjong-muted); background: #F4F6EF; border-radius: 12rpx; font-size: 21rpx; }
.hint { display: block; margin: 18rpx 0; color: var(--mahjong-muted); font-size: 25rpx; }
.state { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; margin: 22rpx 0; padding: 22rpx; background: var(--mahjong-surface); border-radius: 18rpx; }
</style>
