<template>
  <view class="landscape-table">
    <view class="table-felt-rim" aria-hidden="true" />
    <view class="table-tools"><slot name="tools" /></view>
    <view class="table-tools-right">
      <button v-if="view?.phase === 'finished'" class="tool-pill tool-gold" @click="showSettlement = true">结算</button>
      <button class="tool-pill history-toggle" :class="{ active: showHistory }" @click="showHistory = !showHistory">{{ showHistory ? '收起' : '动态' }}</button>
    </view>
    <view v-for="(player, index) in view?.players || []" :key="player.uid || player.id || index" class="seat" :class="[`seat-${relativeSeat(index, viewer)}`, { current: index === view.current && view?.phase !== 'finished', won: player.won }]">
      <view class="seat-meta">
        <view class="seat-caption">
          <view class="seat-identity">
            <cloud-image v-if="player.avatarUrl" :src="player.avatarUrl" width="24px" height="24px" border-radius="50%" mode="aspectFill" />
            <view v-else class="seat-avatar-fallback">{{ (player.name || '牌').slice(0, 1) }}</view>
            <text class="seat-name">{{ player.name || (index === viewer ? '我' : `牌友${index + 1}`) }}</text>
          </view>
          <text class="seat-score">{{ view.scores?.[index] ?? 0 }}分{{ player.won ? ' · 胡' : '' }}</text>
        </view>
        <text v-if="view.phase !== 'exchange3'" class="seat-missing-suit" :class="{ pending: !player.missingSuit && !player.missingSuitSelected }">{{ missingSuitLabel(player) }}</text>
      </view>
      <text v-if="seatAlert(index)" class="seat-alert" aria-live="polite">{{ seatAlert(index) }}</text>
      <view v-if="index !== viewer" class="hidden-hand" :aria-label="`暗牌 ${player.handCount ?? 0} 张`"><template v-if="!failedBack"><image v-for="n in Math.min(player.handCount ?? 0, 14)" :key="n" class="back-tile" :src="backImage" mode="aspectFit" @error="failedBack = true" /></template><text v-else>暗牌 {{ player.handCount }} 张</text></view>
      <view class="melds"><view v-for="(meld, m) in player.melds || []" :key="m" class="meld"><view v-for="(tile, t) in meld.tiles || []" :key="t" class="public-tile"><template v-if="tile === null"><image v-if="!failedBack" :src="backImage" aria-label="暗杠牌" mode="aspectFit" @error="failedBack = true" /><text v-else>暗牌</text></template><image v-else-if="tileImage(tile) && !failed[tile]" :src="tileImage(tile)" :aria-label="tileLabel(tile)" mode="aspectFit" @error="failed[tile] = true" /><text v-else>{{ tileLabel(tile) }}</text></view></view></view>
    </view>
    <view class="table-center">
      <view class="center-status" :class="{ urgent: !view?.paused && view?.countdown != null && view.countdown <= 3, paused: Boolean(view?.paused) }">
        <view v-if="view?.dice" class="dice-row">
          <text class="dice-faces" :aria-label="`骰子 ${view.dice[0]} 和 ${view.dice[1]}`">{{ ['⚀','⚁','⚂','⚃','⚄','⚅'][view.dice[0] - 1] }} {{ ['⚀','⚁','⚂','⚃','⚄','⚅'][view.dice[1] - 1] }}</text>
          <text class="dice-meta">{{ ['东','南','西','北'][view.dealer] }}庄 · 余{{ view?.wallCount ?? 0 }}</text>
        </view>
        <text v-else class="dice-meta">余牌 {{ view?.wallCount ?? 0 }}</text>
        <text v-if="view?.phase === 'finished'" class="phase-line">{{ view?.endedReason === 'host_ended' ? '房主已结束对局' : '本局结束' }}</text>
        <text v-else-if="view?.paused" class="phase-line">对局已暂停</text>
        <text v-else-if="view?.phase === 'exchange3'" class="phase-line">换三张·{{ exchangeDirectionLabel }} {{ view.exchangeProgress || 0 }}/4{{ view.exchangeSelected ? ' 等他人' : ' 选同花3张' }}</text>
        <text v-else-if="view?.phase === 'select_suit'" class="phase-line">请选择定缺花色</text>
        <text v-else class="phase-line">{{ busy ? '正在确认…' : '血战到底' }}</text>
        <text v-if="view?.countdown != null" class="timer" :class="{ urgent: !view?.paused && view.countdown <= 3 }" :aria-label="`剩余 ${view.countdown} 秒`">{{ view.countdown }}<text class="timer-unit">秒</text></text>
        <view v-if="view?.lastDiscard" :key="`${view.lastDiscard.from}-${view.lastDiscard.tile}-${view.lastEventSequence || 0}`" class="snapshot-discard" :aria-label="`最新出牌 ${tileLabel(view.lastDiscard.tile)}`"><image v-if="tileImage(view.lastDiscard.tile) && !failed[view.lastDiscard.tile]" :src="tileImage(view.lastDiscard.tile)" mode="aspectFit" @error="failed[view.lastDiscard.tile] = true" /><text v-else>{{ tileLabel(view.lastDiscard.tile) }}</text></view>
      </view>
      <view class="discard-field"><view v-for="(player, index) in view?.players || []" :key="index" class="discards" :class="`discards-${relativeSeat(index, viewer)}`"><view v-for="(tile, t) in player.discards || []" :key="t" class="discard-tile"><image v-if="tileImage(tile) && !failed[tile]" :src="tileImage(tile)" :aria-label="tileLabel(tile)" mode="aspectFit" @error="failed[tile] = true" /><text v-else>{{ tileLabel(tile) }}</text></view></view></view>
      <view v-if="latest && alertVisible" :key="latest.sequence || latest.id" class="center-alert" :class="[`from-${relativeSeat(eventSeat(latest), viewer)}`, { 'is-win': announcementType(latest.type) === 'win', 'is-exchange': latest.type === 'exchange_complete' }]" aria-live="polite"><image v-if="latest.tile && tileImage(latest.tile) && !failed[latest.tile]" class="latest-tile" :src="tileImage(latest.tile)" :aria-label="tileLabel(latest.tile)" mode="aspectFit" @error="failed[latest.tile] = true" /><text>{{ actionLabel(latest) }}</text></view>
    </view>
    <view class="bottom-dock">
      <view class="action-dock"><button v-if="exchangeAvailable" class="legal-action exchange-cta" :disabled="busy || exchangeSelection.length !== 3" @click="confirmExchange">确认换三张（{{ exchangeSelection.length }}/3）</button><text v-else-if="view?.phase === 'exchange3' && view?.exchangeSelected" class="exchange-wait-pill">已提交换牌，等待其他玩家（{{ view.exchangeProgress || 0 }}/4）</text><button v-for="(action, index) in decisions" :key="index" class="legal-action" :class="{ win: action.type === 'win', kong: action.type === 'kong', suit: action.type === 'select_suit' }" :disabled="busy" @click="$emit('action', action)">{{ decisionLabel(action) }}</button><slot name="actions" /></view>
      <view class="hand" aria-label="我的手牌"><button v-for="(tile, index) in hand" :key="`${tile}-${index}`" class="hand-tile" :class="{ playable: canDiscard(tile) || exchangeAvailable, selected: exchangeSelection.includes(index) || selectedDiscardIndex === index, locked: lockedExchangeIndices.has(index), received: receivedExchangeIndices.has(index) }" :disabled="busy || !(canDiscard(tile) || exchangeAvailable)" :aria-label="`${tileLabel(tile)}${exchangeAvailable ? '，点击选择换牌' : canDiscard(tile) ? (selectedDiscardIndex === index ? '，再次点击确认打出' : '，点击选中准备打出') : ''}`" @click="onTile(index, tile)"><image v-if="tileImage(tile) && !failed[tile]" :src="tileImage(tile)" mode="aspectFit" @error="failed[tile] = true" /><text v-else class="tile-fallback">{{ tileLabel(tile) }}</text><text v-if="receivedExchangeIndices.has(index)" class="tile-badge">新</text><text v-else-if="lockedExchangeIndices.has(index)" class="tile-badge locked-badge">换</text></button></view>
      <slot name="status" />
    </view>
    <view v-if="showHistory" class="recent-actions" role="region" aria-label="最近动态">
      <text class="recent-head">牌局动态</text>
      <text v-for="event in events.slice(-6).reverse()" :key="event.sequence || event.id" class="recent-item">{{ actionLabel(event) }}</text>
      <text v-if="!events.length" class="recent-empty">暂无公开动作</text>
    </view>
    <view v-if="view?.paused && view?.phase !== 'finished'" class="paused-overlay" role="dialog" aria-label="对局已暂停">
      <view class="paused-card">
        <text class="paused-title">对局已暂停</text>
        <text class="paused-copy">房主已暂停当前对局，倒计时已冻结，等待房主继续。</text>
        <view class="paused-actions"><slot name="paused-actions" /></view>
      </view>
    </view>
    <view v-if="view?.phase === 'finished' && showSettlement" class="settlement-overlay" role="dialog" aria-label="本局结算">
      <view class="settlement-head"><view><text class="settlement-kicker">{{ view.endedReason === 'host_ended' ? '血战到底 · 房主提前结束' : '血战到底 · 本局结算' }}</text><text class="settlement-title">得分与扣分记录</text></view><button aria-label="关闭结算" @click="showSettlement = false">关闭</button></view>
      <scroll-view class="settlement-scroll" scroll-y>
        <view v-for="(player, index) in view.players || []" :key="player.uid || player.id || index" class="settlement-card">
          <view class="settlement-player"><view class="settlement-identity"><cloud-image v-if="player.avatarUrl" :src="player.avatarUrl" width="30px" height="30px" border-radius="50%" mode="aspectFill" /><view v-else class="seat-avatar-fallback">{{ (player.name || '牌').slice(0, 1) }}</view><text>{{ ['东', '南', '西', '北'][index] }} · {{ player.name || (index === viewer ? '我' : `牌友${index + 1}`) }}</text></view><text class="settlement-score" :class="{ debit: String(view.scores?.[index] || '0').startsWith('-') }">{{ signedScore(view.scores?.[index]) }} 分</text></view>
          <view v-for="(record, recordIndex) in view.settlement?.lines?.[index]?.scoreRecords || []" :key="recordIndex" class="settlement-record"><text>{{ record.type === 'credit' ? '得分' : '扣分' }} · {{ scoreCategory(record.category) }} · {{ record.type === 'credit' ? '来自' : '支付给' }} {{ playerName(record.playerId) }}</text><text :class="record.type === 'credit' ? 'credit' : 'debit'">{{ record.type === 'credit' ? '+' : '−' }}{{ record.amount }}</text></view>
          <text v-if="!view.settlement?.lines?.[index]?.scoreRecords?.length" class="settlement-empty">暂无得分或扣分</text>
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<script setup>
import { computed, reactive, ref, watch, onUnmounted } from 'vue'
import { relativeSeat } from '../features/games/landscape.js'
import { tileImage, tileLabel, backImage } from '../features/games/tile-assets.js'
import { announcement as describeAnnouncement, announcementType } from '../features/games/announcer.js'
import CloudImage from '../uni_modules/uni-id-pages/components/cloud-image/cloud-image.vue'
const props = defineProps({ view: Object, events: { type: Array, default: () => [] }, legalActions: { type: Array, default: () => [] }, busy: Boolean })
const emit = defineEmits(['action'])
const failed = reactive({}), failedBack = ref(false), showHistory = ref(false), showSettlement = ref(props.view?.phase === 'finished')
watch(() => props.view?.phase, phase => { if (phase === 'finished') showSettlement.value = true })
const scoreCategory = category => ({ win: '胡牌', kong: '杠牌', draw: '流局' })[category] || '计分'
const signedScore = score => String(score ?? '0').replace(/^(?=\d*[1-9])/, '+')
const playerName = playerId => props.view?.players?.find(player => (player.uid || player.id) === playerId)?.name || '牌友'
const missingSuitLabel = player => ({ w: '缺万', t: '缺筒', s: '缺条' })[player?.missingSuit] || (player?.missingSuitSelected ? '已定缺' : '待定缺')
const viewer = computed(() => {
  const index = props.view?.players?.findIndex(player => Array.isArray(player.hand)) ?? -1
  return index >= 0 ? index : 0
})
const hand = computed(() => [...(props.view?.players?.[viewer.value]?.hand || [])].sort((a, b) => ['w', 't', 's'].indexOf(a[1]) - ['w', 't', 's'].indexOf(b[1]) || Number(a[0]) - Number(b[0])))
function matchTileIndices(tiles, targets) {
  const remaining = new Map()
  for (const tile of targets || []) remaining.set(tile, (remaining.get(tile) || 0) + 1)
  const indices = new Set()
  tiles.forEach((tile, index) => {
    const count = remaining.get(tile) || 0
    if (count > 0) {
      indices.add(index)
      remaining.set(tile, count - 1)
    }
  })
  return indices
}
const submittedExchangeTiles = ref([])
const lockedExchangeIndices = computed(() => props.view?.phase === 'exchange3' && props.view?.exchangeSelected
  ? matchTileIndices(hand.value, submittedExchangeTiles.value)
  : new Set())
const receivedExchangeIndices = computed(() => props.view?.phase === 'select_suit'
  ? matchTileIndices(hand.value, props.view?.exchangeReceivedTiles)
  : new Set())
const exchangeAvailable = computed(() => props.legalActions.some(action => action.type === 'exchange3'))
const exchangeDirectionLabel = computed(() => ({ clockwise: '顺时针', across: '对家', counterclockwise: '逆时针' })[props.view?.exchangeDirection] || '')
const exchangeSelection = ref([])
const selectedDiscardIndex = ref(-1)
const decisions = computed(() => props.legalActions.filter(action => !['discard', 'exchange3'].includes(action.type)))
watch(() => props.view?.phase, phase => {
  exchangeSelection.value = []
  selectedDiscardIndex.value = -1
  if (phase !== 'exchange3') submittedExchangeTiles.value = []
})
watch(() => props.view?.exchangeSelected, selected => {
  if (selected) exchangeSelection.value = []
  else submittedExchangeTiles.value = []
})
watch(hand, () => { selectedDiscardIndex.value = -1 })
function onTile(index, tile) {
  if (!exchangeAvailable.value) {
    if (!canDiscard(tile)) return
    // First tap raises the tile for confirmation; second tap discards it to avoid scroll misclicks.
    if (selectedDiscardIndex.value !== index) { selectedDiscardIndex.value = index; return }
    selectedDiscardIndex.value = -1
    emit('action', { type: 'discard', tile })
    return
  }
  if (exchangeSelection.value.includes(index)) { exchangeSelection.value = exchangeSelection.value.filter(value => value !== index); return }
  if (exchangeSelection.value.length && hand.value[exchangeSelection.value[0]]?.[1] !== tile[1]) {
    exchangeSelection.value = [index]
    return
  }
  if (exchangeSelection.value.length >= 3) return
  exchangeSelection.value = [...exchangeSelection.value, index]
}
function confirmExchange() {
  if (exchangeAvailable.value && exchangeSelection.value.length === 3) {
    const tiles = exchangeSelection.value.map(index => hand.value[index])
    submittedExchangeTiles.value = tiles
    emit('action', { type: 'exchange3', tiles })
  }
}
const latest = ref(null)
const alertVisible = ref(false)
let alertTimer
const eventKey = event => event.sequence ?? event.id
const seen = new Set(props.events.map(eventKey))
const alerts = []
function showNextAlert() {
  latest.value = alerts.shift() || null
  alertVisible.value = Boolean(latest.value)
  if (latest.value) alertTimer = setTimeout(() => {
    alertTimer = undefined
    showNextAlert()
  }, 1800)
}
watch(() => props.events.map(event => event), events => {
  if (!events.length) {
    clearTimeout(alertTimer); alertTimer = undefined
    alerts.length = 0; seen.clear(); latest.value = null; alertVisible.value = false
    return
  }
  for (const event of [...events].sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))) {
    const key = eventKey(event)
    if (seen.has(key)) continue
    seen.add(key)
    if (describeAnnouncement(event) || ['exchange_complete', 'match_paused', 'match_resumed', 'match_ended'].includes(event.type)) alerts.push(event)
  }
  if (!alertTimer) showNextAlert()
})
onUnmounted(() => { clearTimeout(alertTimer); alerts.length = 0 })
const canDiscard = tile => props.legalActions.some(action => action.type === 'discard' && action.tile === tile)
const eventSeat = event => event?.actorSeat ?? event?.seat ?? event?.actor ?? props.view?.players?.findIndex(player => player.uid === event?.actorUid) ?? 0
const actionLabel = action => describeAnnouncement(action)?.caption || `${({ exchange_selected: '已选换牌', exchange_complete: '换三张完成', select_suit: '定缺', pass: '过', draw: '摸牌', finished: '本局结束', match_paused: '房主暂停对局', match_resumed: '房主恢复对局', match_ended: '房主结束对局' })[action.type] || '公开动作'}${action.suit ? { w: '万', t: '筒', s: '条' }[action.suit] : ''}${action.tile ? ` ${tileLabel(action.tile)}` : ''}`
function decisionLabel(action) {
  if (action.type !== 'kong') return actionLabel(action)
  const own = props.view?.players?.[viewer.value]
  const kind = action.kind || (props.view?.phase === 'claim' ? 'point' :
    own?.melds?.some(meld => meld.type === 'pung' && meld.tiles?.[0] === action.tile) ? 'added' : 'concealed')
  return actionLabel({ ...action, kind })
}
const seatAlert = index => alertVisible.value && ['pung', 'kong', 'win'].includes(announcementType(latest.value?.type)) && eventSeat(latest.value) === index ? actionLabel(latest.value) : ''
</script>

<style scoped>
.landscape-table {
  position: relative;
  width: 100%;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  box-sizing: border-box;
  padding: max(8px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
  background:
    radial-gradient(ellipse 68% 58% at 50% 44%, rgba(56, 152, 108, .42), transparent 72%),
    radial-gradient(ellipse at 50% 42%, #1F684A, #0E3C2D 78%, #092B20 100%);
  box-shadow: inset 0 0 0 4px #184735, inset 0 0 0 5px rgba(231, 184, 107, .34), inset 0 0 48px rgba(4, 22, 16, .58);
  color: #F5EBD5;
  font-family: 'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 12px;
  user-select: none;
}
.table-felt-rim {
  position: absolute;
  inset: 10px;
  border: 1px solid rgba(231, 184, 107, .14);
  border-radius: 14px;
  pointer-events: none;
  z-index: 1;
}
.table-tools,
.table-tools-right {
  position: absolute;
  top: max(6px, env(safe-area-inset-top));
  z-index: 6;
  display: flex;
  align-items: center;
  gap: 5px;
}
.table-tools { left: max(10px, env(safe-area-inset-left)); max-width: 38%; flex-wrap: nowrap; }
.table-tools-right { right: max(10px, env(safe-area-inset-right)); }

button {
  margin: 0;
  padding: 0 10px;
  min-height: 44px;
  min-width: 44px;
  line-height: 1;
  font-size: 12px;
  border-radius: 999px;
  border: 1px solid rgba(245, 235, 213, .22);
  background: rgba(12, 52, 39, .84);
  color: #F5EBD5;
  font-weight: 700;
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  box-shadow: 0 4px 12px rgba(4, 24, 17, .28);
  transition: transform .16s cubic-bezier(.16, 1, .3, 1), background .18s ease, border-color .18s ease, box-shadow .18s ease;
}
button::after { border: 0; }
button:active:not([disabled]) { transform: scale(.94); }
button:focus-visible { outline: 2px solid #E7B86B; outline-offset: 2px; }
.table-tools :deep(button),
.table-tools-right .tool-pill {
  min-height: 32px;
  height: 32px;
  min-width: 44px;
  padding: 0 9px;
  font-size: 11px;
  letter-spacing: .2px;
  white-space: nowrap;
  border-radius: 999px;
  border: 1px solid rgba(231, 184, 107, .3);
  background: rgba(11, 47, 35, .82);
  color: #F5EBD5;
}
.table-tools-right .history-toggle.active {
  background: rgba(231, 184, 107, .22);
  border-color: #E7B86B;
  color: #F9DC9C;
}
.table-tools-right .tool-gold {
  background: linear-gradient(155deg, #F3CA7A, #D79F4B);
  border-color: rgba(255, 246, 224, .5);
  color: #13392A;
}

.seat { position: absolute; z-index: 3; }
.seat-meta { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; }
.seat-caption {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  max-width: 100%;
  padding: 3px 9px 3px 4px;
  border-radius: 999px;
  border: 1px solid rgba(245, 235, 213, .16);
  background: rgba(10, 44, 33, .72);
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
  box-shadow: 0 4px 12px rgba(4, 22, 16, .24);
  transition: border-color .24s ease, box-shadow .24s ease, background .24s ease;
}
.seat-identity { display: flex; align-items: center; gap: 5px; min-width: 0; }
.seat-name { font-weight: 700; font-size: 12px; color: #F7EFE0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 78px; }
.seat-score { flex: none; font-size: 11px; font-weight: 800; color: #EED59F; font-variant-numeric: tabular-nums; }
.seat.current .seat-caption {
  border-color: rgba(231, 184, 107, .92);
  background: rgba(24, 82, 58, .92);
  box-shadow: 0 0 0 2px rgba(231, 184, 107, .28), 0 6px 16px rgba(4, 24, 17, .35);
  animation: seat-turn-pulse 2.2s ease-in-out infinite;
}
.seat.won .seat-caption { border-color: rgba(145, 169, 110, .85); }

/* 三段顶栏：对家严格居中且与左上/右上工具栏永不重叠 */
.seat-top {
  top: max(5px, env(safe-area-inset-top));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  max-width: 30%;
}
.seat-top .seat-meta { flex-direction: row; align-items: center; justify-content: center; gap: 5px; }
.seat-left { top: 27%; left: max(10px, env(safe-area-inset-left)); max-width: 19%; }
.seat-right { top: 27%; right: max(10px, env(safe-area-inset-right)); max-width: 19%; display: flex; flex-direction: column; align-items: flex-end; }
.seat-right .seat-meta { align-items: flex-end; }
.seat-left .seat-caption,
.seat-right .seat-caption { padding: 3px 8px 3px 4px; gap: 5px; }
.seat-bottom { bottom: 104px; left: max(12px, env(safe-area-inset-left)); }
.seat-bottom .seat-meta { flex-direction: row; align-items: center; gap: 6px; }

.seat-alert {
  display: inline-block;
  margin-top: 2px;
  padding: 2px 8px;
  border-radius: 999px;
  background: linear-gradient(135deg, #F5CE7E, #D99F49);
  color: #123B2B;
  font-size: 14px;
  font-weight: 900;
  box-shadow: 0 4px 12px rgba(0, 0, 0, .3);
  animation: pop-badge .28s cubic-bezier(.16, 1, .3, 1);
}
.hidden-hand { display: flex; justify-content: center; height: 22px; overflow: hidden; margin-top: 2px; }
.back-tile { min-width: 0; width: 14px; height: 22px; flex-shrink: 1; filter: drop-shadow(0 2px 2px rgba(0, 0, 0, .28)); }
.melds, .meld { display: flex; gap: 2px; flex-wrap: wrap; margin-top: 2px; }
.public-tile { width: 18px; height: 26px; filter: drop-shadow(0 2px 2px rgba(0, 0, 0, .25)); }
.public-tile image, .discard-tile image { width: 100%; height: 100%; }
.public-tile text, .discard-tile text { font-size: 9px; background: #F5EBD5; color: #124B39; }
.seat-avatar-fallback { display: flex; flex: none; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 50%; background: linear-gradient(155deg, #F7EBD2, #E2CE9F); color: #124B39; font-size: 11px; font-weight: 900; }
.seat-missing-suit {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border: 1px solid rgba(231, 184, 107, .75);
  border-radius: 999px;
  background: #F6ECD6;
  color: #124533;
  font-size: 10px;
  font-weight: 800;
  line-height: 1.3;
  white-space: nowrap;
}
.seat-missing-suit.pending { border-color: rgba(143, 185, 152, .5); background: rgba(17, 68, 50, .82); color: #D4E4D4; }

.table-center { position: absolute; inset: 64px 20% 136px; z-index: 2; }
.center-status {
  position: absolute;
  left: 50%;
  top: 46%;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  z-index: 2;
  min-width: 132px;
  padding: 6px 14px;
  background: rgba(10, 44, 33, .84);
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(231, 184, 107, .32);
  border-radius: 14px;
  box-shadow: 0 10px 26px rgba(4, 22, 16, .42), inset 0 1px 0 rgba(255, 245, 220, .12);
  transition: border-color .22s ease, box-shadow .22s ease;
}
.center-status.urgent {
  border-color: rgba(255, 160, 140, .8);
  box-shadow: 0 0 0 3px rgba(217, 83, 70, .24), 0 10px 26px rgba(4, 22, 16, .45);
}
.dice-row { display: flex; align-items: center; gap: 6px; }
.dice-faces { font-size: 20px; line-height: 1; color: #F2CC82; letter-spacing: 2px; animation: dice-settle .85s cubic-bezier(.16, 1, .3, 1) both; }
.dice-meta { font-size: 11px; color: #D7E7D8; font-weight: 600; }
.phase-line { font-size: 11px; color: #F5EBD5; font-weight: 700; text-align: center; }
.timer { font-size: 28px; line-height: 30px; font-weight: 900; color: #F4CD7E; font-variant-numeric: tabular-nums; text-shadow: 0 2px 8px rgba(0, 0, 0, .35); }
.timer-unit { font-size: 11px; margin-left: 3px; font-weight: 700; opacity: .85; }
.timer.urgent { color: #FFABA0; animation: timer-urgent .85s ease-in-out infinite; }

.discard-field { position: absolute; inset: 0; }
.discards { display: flex; flex-wrap: wrap; gap: 2px; position: absolute; max-height: 60px; overflow: auto; }
.discards-top { left: 16%; right: 16%; top: 0; justify-content: center; }
.discards-bottom { left: 16%; right: 16%; bottom: 0; justify-content: center; }
.discards-left { left: 0; top: 14%; width: 19%; max-height: 84%; }
.discards-right { right: 0; top: 14%; width: 19%; max-height: 84%; justify-content: flex-end; }
.discard-tile { width: 18px; height: 26px; flex-shrink: 0; filter: drop-shadow(0 2px 2px rgba(0, 0, 0, .26)); animation: tile-drop .24s cubic-bezier(.16, 1, .3, 1) both; }

.center-alert {
  position: absolute;
  z-index: 4;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  border-radius: 14px;
  background: rgba(11, 46, 34, .94);
  border: 1.5px solid #E7B86B;
  color: #F7D893;
  font-size: 16px;
  font-weight: 900;
  pointer-events: none;
  box-shadow: 0 14px 32px rgba(3, 18, 13, .55), 0 0 0 3px rgba(231, 184, 107, .18);
  animation: discard-arrive .36s cubic-bezier(.16, 1, .3, 1) both;
}
.center-alert.is-win {
  background: linear-gradient(145deg, #9F3328, #6B1E18);
  border-color: #FFD98E;
  color: #FFF3D4;
  box-shadow: 0 16px 36px rgba(80, 12, 10, .55), 0 0 0 4px rgba(255, 217, 142, .32);
}
.center-alert.is-exchange {
  background: linear-gradient(145deg, #1A6247, #0F3E2D);
  border-color: #F4CE80;
  color: #FFE7B3;
}
.latest-tile { width: 34px; height: 48px; filter: drop-shadow(0 3px 6px rgba(0, 0, 0, .35)); }
.from-top { --from-y: -80px; }
.from-bottom { --from-y: 80px; }
.from-left { --from-x: -90px; }
.from-right { --from-x: 90px; }

.bottom-dock {
  position: absolute;
  bottom: max(5px, env(safe-area-inset-bottom));
  left: max(12px, env(safe-area-inset-left));
  right: max(12px, env(safe-area-inset-right));
  z-index: 4;
}
.action-dock {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 7px;
  margin-bottom: 6px;
  min-height: 36px;
}
.legal-action {
  position: relative;
  overflow: hidden;
  min-height: 36px;
  height: 36px;
  padding: 0 14px;
  border-radius: 999px;
  background: linear-gradient(160deg, #FBF2DF, #EAD4A6);
  border: 1px solid rgba(255, 250, 238, .65);
  color: #133F2E;
  font-size: 13px;
  font-weight: 800;
  box-shadow: 0 6px 16px rgba(4, 24, 17, .34);
  animation: action-enter .26s cubic-bezier(.16, 1, .3, 1) both;
}
.legal-action::before {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(115deg, transparent 28%, rgba(255, 255, 255, .55) 50%, transparent 72%);
  transform: translateX(-130%);
  transition: transform .55s cubic-bezier(.16, 1, .3, 1);
  pointer-events: none;
}
.legal-action:active::before,
.legal-action:hover::before { transform: translateX(130%); }
.legal-action.win {
  background: linear-gradient(155deg, #F8D37E, #DF9D3E);
  border-color: #FFF4CE;
  color: #46170E;
  box-shadow: 0 0 0 2px rgba(248, 211, 126, .32), 0 8px 20px rgba(42, 14, 6, .42);
}
.legal-action.kong {
  background: linear-gradient(155deg, #BCE0C1, #84B88E);
  color: #0D3828;
}
.legal-action.exchange-cta {
  background: linear-gradient(155deg, #F6CF7D, #DFA046);
  color: #173C2B;
}
.legal-action[disabled] { opacity: .5; box-shadow: none; }

.hand {
  display: flex;
  justify-content: flex-start;
  gap: 2px;
  padding: 12px 4px 2px;
  overflow-x: auto;
  scrollbar-width: none;
}
.hand::-webkit-scrollbar { display: none; }
.hand-tile {
  position: relative;
  overflow: visible;
  flex: 0 0 clamp(44px, 5.4vw, 56px);
  height: clamp(60px, 17.5vh, 80px);
  min-height: 44px;
  min-width: 44px;
  line-height: 1;
  padding: 0;
  border: 0;
  background: transparent;
  border-radius: 6px;
  box-shadow: 0 4px 8px rgba(4, 20, 14, .34);
  transition: transform .22s cubic-bezier(.16, 1, .3, 1), box-shadow .22s ease, opacity .18s ease, filter .18s ease;
}
.hand-tile image { width: 100%; height: 100%; border-radius: 5px; }
.hand-tile[disabled] { background: transparent; opacity: .76; box-shadow: 0 2px 5px rgba(4, 20, 14, .22); }
.hand-tile.playable {
  box-shadow: 0 5px 10px rgba(4, 20, 14, .36), 0 0 0 1.5px rgba(231, 184, 107, .55);
}
.hand-tile.playable:active { transform: translateY(-4px) scale(.98); }
.hand-tile.selected {
  transform: translateY(-11px) scale(1.03);
  box-shadow: 0 14px 20px rgba(3, 18, 12, .52), 0 0 0 2.5px #F4CF81;
  z-index: 2;
}
.hand-tile.locked { opacity: .52; transform: translateY(-4px); box-shadow: 0 0 0 2px #8FB998; }
.hand-tile.received {
  transform: translateY(-7px);
  box-shadow: 0 10px 18px rgba(4, 20, 14, .44), 0 0 0 2.5px #F4CF81;
  animation: tile-arrive .48s cubic-bezier(.16, 1, .3, 1) both;
}
.tile-badge {
  position: absolute;
  top: -5px;
  right: -2px;
  padding: 1px 5px;
  border-radius: 999px;
  background: linear-gradient(155deg, #F8D687, #DFA146);
  color: #123D2D;
  font-size: 10px;
  line-height: 1.25;
  font-weight: 900;
  box-shadow: 0 2px 6px rgba(0, 0, 0, .35);
}
.locked-badge { background: #144B37; color: #F5EBD5; border: 1px solid #8FB998; }
.exchange-wait-pill {
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid rgba(231, 184, 107, .75);
  background: rgba(11, 48, 35, .9);
  color: #F4CF81;
  font-size: 12px;
  font-weight: 700;
  box-shadow: 0 6px 16px rgba(4, 22, 16, .35);
}
.tile-fallback { display: flex; align-items: center; justify-content: center; height: 100%; background: #F5EBD5; color: #124B39; border-radius: 5px; }

.recent-actions {
  position: absolute;
  z-index: 8;
  top: 44px;
  right: 12px;
  min-width: 170px;
  max-width: 230px;
  padding: 10px 12px;
  border-radius: 14px;
  border: 1px solid rgba(231, 184, 107, .35);
  background: rgba(10, 44, 33, .92);
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
  box-shadow: 0 12px 28px rgba(4, 20, 14, .48);
  animation: pop-panel .22s cubic-bezier(.16, 1, .3, 1) both;
}
.recent-head { display: block; margin-bottom: 6px; padding-bottom: 5px; border-bottom: 1px solid rgba(245, 235, 213, .14); color: #F2CD85; font-size: 11px; font-weight: 800; }
.recent-item { display: block; margin: 4px 0; color: #F2ECE0; font-size: 11px; line-height: 1.4; }
.recent-empty { display: block; color: #9DB8A5; font-size: 11px; }

.snapshot-discard {
  position: absolute;
  left: calc(100% + 8px);
  top: 50%;
  transform: translateY(-50%);
  width: 30px;
  height: 42px;
  filter: drop-shadow(0 4px 8px rgba(0, 0, 0, .42));
  animation: tile-drop .28s cubic-bezier(.16, 1, .3, 1) both;
}
.snapshot-discard image { width: 100%; height: 100%; border-radius: 4px; }
.snapshot-discard text { background: #F5EBD5; color: #124B39; font-size: 11px; }

.paused-overlay {
  position: absolute;
  z-index: 9;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(7, 32, 23, .66);
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
  animation: fade-in .2s ease-out both;
}
.paused-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  max-width: 340px;
  padding: 20px 24px;
  border: 1px solid rgba(231, 184, 107, .72);
  border-radius: 18px;
  background: rgba(13, 52, 39, .96);
  color: #F5EBD5;
  text-align: center;
  box-shadow: 0 18px 40px rgba(0, 0, 0, .45);
  animation: pop-panel .28s cubic-bezier(.16, 1, .3, 1) both;
}
.paused-title { font-size: 20px; font-weight: 800; color: #F4CD7E; }
.paused-copy { font-size: 13px; line-height: 1.5; color: #DCE8DD; }
.paused-actions { display: flex; gap: 10px; margin-top: 4px; }

.settlement-overlay {
  position: absolute;
  z-index: 10;
  inset: 0;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  padding: max(12px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
  color: #173D2E;
  background: #F3F7EF;
  animation: fade-in .24s ease-out both;
}
.settlement-head, .settlement-player, .settlement-record { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.settlement-head { margin-bottom: 10px; }
.settlement-head button { background: #14543E; color: #fff; border-color: transparent; }
.settlement-kicker, .settlement-title { display: block; }
.settlement-kicker { color: #537663; font-size: 11px; font-weight: 700; }
.settlement-title { font-size: 22px; line-height: 1.35; font-weight: 850; }
.settlement-scroll { flex: 1; min-height: 0; }
.settlement-card { margin-bottom: 10px; padding: 12px 14px; border: 1px solid #D6E3D5; border-radius: 14px; background: #fffdf7; box-shadow: 0 4px 12px rgba(20, 62, 44, .06); }
.settlement-player { padding-bottom: 8px; font-size: 15px; font-weight: 800; }
.settlement-score { color: #14543E; font-size: 20px; font-variant-numeric: tabular-nums; }
.settlement-identity { display: flex; align-items: center; gap: 8px; min-width: 0; }
.settlement-identity .seat-avatar-fallback { width: 30px; height: 30px; background: #14543E; color: #fff; }
.settlement-record { padding: 7px 0; border-top: 1px solid #E9EFE7; color: #486454; font-size: 12px; line-height: 1.4; }
.settlement-record text:first-child { min-width: 0; }
.settlement-record text:last-child { flex: none; font-size: 15px; font-weight: 800; font-variant-numeric: tabular-nums; }
.credit { color: #176B45; }
.debit { color: #AC463C; }
.settlement-empty { display: block; padding: 8px 0; color: #6D8071; font-size: 12px; }

/* Auto edge margins center a fitting hand and collapse when it must scroll. */
.hand-tile:first-child { margin-left: auto; }
.hand-tile:last-child { margin-right: auto; }

@keyframes dice-settle { from { opacity: .25; transform: rotate(-16deg) scale(.72); } 65% { transform: rotate(6deg) scale(1.08); } to { opacity: 1; transform: rotate(0) scale(1); } }
@keyframes discard-arrive { from { opacity: 0; transform: translate(calc(-50% + var(--from-x, 0px)), calc(-50% + var(--from-y, 0px))) scale(.86); } to { opacity: 1; transform: translate(-50%, -50%) scale(1); } }
@keyframes tile-drop { from { opacity: 0; transform: translateY(-8px) scale(.92); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes tile-arrive { from { opacity: .2; transform: translateY(-22px) scale(.9); } 65% { opacity: 1; transform: translateY(-5px) scale(1.03); } to { opacity: 1; transform: translateY(-7px) scale(1); } }
@keyframes action-enter { from { opacity: 0; transform: translateY(8px) scale(.95); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes seat-turn-pulse { 0%, 100% { box-shadow: 0 0 0 2px rgba(231, 184, 107, .26), 0 6px 16px rgba(4, 24, 17, .35); } 50% { box-shadow: 0 0 0 4px rgba(231, 184, 107, .46), 0 6px 20px rgba(231, 184, 107, .22); } }
@keyframes timer-urgent { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.08); } }
@keyframes pop-badge { from { opacity: 0; transform: scale(.78); } to { opacity: 1; transform: scale(1); } }
@keyframes pop-panel { from { opacity: 0; transform: translateY(-6px) scale(.97); } to { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes fade-in { from { opacity: 0; } to { opacity: 1; } }

@media (prefers-reduced-motion: reduce) {
  .dice-faces, .center-alert, .discard-tile, .snapshot-discard, .hand-tile.received,
  .legal-action, .seat.current .seat-caption, .timer.urgent, .seat-alert, .recent-actions,
  .paused-overlay, .paused-card, .settlement-overlay { animation: none; }
  button, .hand-tile, .seat-caption, .center-status, .legal-action::before { transition: none; }
}

@media (max-height: 380px) {
  .table-center { top: 54px; bottom: 124px; }
  .seat-bottom { bottom: 96px; }
  .seat-top .hidden-hand { height: 18px; }
  .back-tile { height: 18px; }
  .timer { font-size: 24px; line-height: 26px; }
}
/* H5 / 微信内置浏览器无法强制系统横屏时，竖屏视口自动旋转 90° 呈现完整横屏牌桌 */
@media (orientation: portrait) {
  .landscape-table {
    position: fixed;
    top: 50%;
    left: 50%;
    width: 100vh;
    width: 100dvh;
    height: 100vw;
    transform: translate(-50%, -50%) rotate(90deg);
    transform-origin: center center;
    padding: max(8px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left)) max(12px, env(safe-area-inset-top));
  }
  .table-tools { top: max(6px, env(safe-area-inset-right)); left: max(10px, env(safe-area-inset-top)); }
  .table-tools-right { top: max(6px, env(safe-area-inset-right)); right: max(10px, env(safe-area-inset-bottom)); }
  .seat-top { top: max(5px, env(safe-area-inset-right)); }
  .seat-left { left: max(10px, env(safe-area-inset-top)); }
  .seat-right { right: max(10px, env(safe-area-inset-bottom)); }
  .seat-bottom { bottom: 96px; left: max(12px, env(safe-area-inset-top)); }
  .bottom-dock { bottom: max(5px, env(safe-area-inset-left)); left: max(12px, env(safe-area-inset-top)); right: max(12px, env(safe-area-inset-bottom)); }
  .hand-tile { flex: 0 0 clamp(40px, 5.8vh, 54px); height: clamp(54px, 16vw, 72px); }
}
@media (orientation: portrait) and (max-width: 430px) {
  .table-center { top: 52px; bottom: 124px; }
  .seat-bottom { bottom: 92px; }
  .seat-top .hidden-hand { height: 18px; }
  .back-tile { height: 18px; }
  .timer { font-size: 24px; line-height: 26px; }
}
</style>
