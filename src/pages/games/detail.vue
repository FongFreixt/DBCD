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
.page { max-width: 960rpx; margin: 0 auto; padding: 36rpx 28rpx 120rpx; }
.heading { display: block; margin-bottom: 24rpx; color: var(--mahjong-ink); font-family: var(--mahjong-serif); font-size: 46rpx; font-weight: 800; letter-spacing: -0.02em; }
.scoreboard, .round-card { margin: 18rpx 0; padding: 28rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 26rpx; box-shadow: var(--mahjong-shadow); }
.scoreboard { color: #FAF5E8; background: linear-gradient(145deg, #103526, #174E39 72%, #1D5E45); border: 1rpx solid rgba(223, 200, 150, .34); box-shadow: var(--mahjong-shadow-hero); }
.scoreboard-top, .round-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12rpx; }
.scoreboard-kicker, .round-kicker { display: block; margin-bottom: 6rpx; color: #F2CD89; font-size: 21rpx; font-weight: 800; letter-spacing: 2.5rpx; }
.scoreboard-title { display: block; font-family: var(--mahjong-serif); font-size: 34rpx; font-weight: 800; color: #FFFDF9; }
.game-status, .round-status { padding: 6rpx 16rpx; color: var(--jade-brand); background: var(--jade-wash); border-radius: 999rpx; font-size: 22rpx; font-weight: 700; }
.game-status.finished, .round-status.settled { color: var(--mahjong-muted); background: var(--mahjong-ceramic); }
.scoreboard .game-status.finished { background: rgba(255, 255, 255, .14); color: #E4EFE7; }
.base-caption { display: block; margin-top: 10rpx; color: #CFE0D5; font-size: 23rpx; font-variant-numeric: tabular-nums; }
.score-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12rpx; margin-top: 22rpx; }
.score-player { position: relative; display: flex; flex-direction: column; min-height: 146rpx; padding: 18rpx 20rpx; color: var(--mahjong-ink); background: var(--mahjong-surface); border-radius: 18rpx; }
.seat { color: var(--mahjong-muted); font-size: 22rpx; font-weight: 700; }
.player-name { margin-top: 4rpx; font-size: 25rpx; font-weight: 800; }
.player-score { margin-top: auto; color: var(--jade-brand); font-size: 34rpx; font-weight: 900; font-variant-numeric: tabular-nums; }
.score-caption { position: absolute; right: 16rpx; bottom: 20rpx; color: var(--mahjong-muted); font-size: 21rpx; }
.round-kicker { color: var(--jade-brand); }
.section { display: block; color: var(--mahjong-ink); font-size: 30rpx; font-weight: 800; }
.round-results { margin-top: 20rpx; padding: 4rpx 20rpx; background: var(--mahjong-ceramic); border-radius: 18rpx; }
.result-line { display: flex; align-items: center; justify-content: space-between; padding: 14rpx 0; border-bottom: 1rpx solid var(--mahjong-line); }
.result-line:last-child { border-bottom: 0; }
.result-name, .result-score { color: var(--mahjong-ink); font-size: 25rpx; font-weight: 800; }
.result-meta { margin-left: 10rpx; color: var(--mahjong-muted); font-size: 22rpx; font-variant-numeric: tabular-nums; }
.result-score { color: var(--jade-brand); font-size: 29rpx; font-variant-numeric: tabular-nums; }
.round-timeline { margin-top: 22rpx; }
.timeline-event { position: relative; display: flex; gap: 14rpx; padding: 0 0 18rpx 6rpx; }
.timeline-event:not(:last-child):before { position: absolute; top: 18rpx; bottom: -2rpx; left: 12rpx; width: 2rpx; content: ''; background: var(--mahjong-line); }
.event-dot { z-index: 1; flex: none; width: 14rpx; height: 14rpx; margin-top: 8rpx; background: var(--mahjong-bamboo); border: 3rpx solid var(--mahjong-surface); border-radius: 50%; }
.event-copy { display: flex; flex: 1; justify-content: space-between; gap: 10rpx; }
.event-name { color: var(--mahjong-ink); font-size: 24rpx; font-weight: 600; }
.event-meta { color: var(--mahjong-muted); font-size: 22rpx; font-variant-numeric: tabular-nums; }
.undone .event-name { color: #8B938B; text-decoration: line-through; }
.pending-note { display: block; margin-top: 14rpx; padding: 14rpx 18rpx; color: var(--mahjong-muted); background: var(--mahjong-ceramic); border-radius: 14rpx; font-size: 23rpx; }
.hint { display: block; margin: 18rpx 0; color: var(--mahjong-muted); font-size: 25rpx; }
.state { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; margin: 22rpx 0; padding: 24rpx; background: var(--mahjong-surface); border: 1rpx solid var(--mahjong-line); border-radius: 22rpx; box-shadow: var(--mahjong-shadow); }
</style>
