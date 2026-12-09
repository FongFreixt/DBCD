<template>
  <view class="landscape-table">
    <view class="table-tools"><slot name="tools" /><button v-if="view?.phase === 'finished'" @click="showSettlement = true">查看结算</button><button class="history-toggle" @click="showHistory = !showHistory">{{ showHistory ? '收起动态' : '最近动作' }}</button></view>
    <view v-for="(player, index) in view?.players || []" :key="player.uid || player.id || index" class="seat" :class="[`seat-${relativeSeat(index, viewer)}`, { current: index === view.current }]">
      <view class="seat-caption"><view class="seat-identity"><cloud-image v-if="player.avatarUrl" :src="player.avatarUrl" width="28px" height="28px" border-radius="50%" mode="aspectFill" /><view v-else class="seat-avatar-fallback">{{ (player.name || '牌').slice(0, 1) }}</view><text>{{ player.name || (index === viewer ? '我' : `牌友${index + 1}`) }}</text></view><text>{{ view.scores?.[index] ?? 0 }} 分{{ player.won ? ' · 已胡' : '' }}</text></view>
      <text v-if="view.phase !== 'exchange3'" class="seat-missing-suit" :class="{ pending: !player.missingSuit && !player.missingSuitSelected }">{{ missingSuitLabel(player) }}</text>
      <text v-if="seatAlert(index)" class="seat-alert" aria-live="polite">{{ seatAlert(index) }}</text>
      <view v-if="index !== viewer" class="hidden-hand" :aria-label="`暗牌 ${player.handCount ?? 0} 张`"><template v-if="!failedBack"><image v-for="n in Math.min(player.handCount ?? 0, 14)" :key="n" class="back-tile" :src="backImage" mode="aspectFit" @error="failedBack = true" /></template><text v-else>暗牌 {{ player.handCount }} 张</text></view>
      <view class="melds"><view v-for="(meld, m) in player.melds || []" :key="m" class="meld"><view v-for="(tile, t) in meld.tiles || []" :key="t" class="public-tile"><template v-if="tile === null"><image v-if="!failedBack" :src="backImage" aria-label="暗杠牌" mode="aspectFit" @error="failedBack = true" /><text v-else>暗牌</text></template><image v-else-if="tileImage(tile) && !failed[tile]" :src="tileImage(tile)" :aria-label="tileLabel(tile)" mode="aspectFit" @error="failed[tile] = true" /><text v-else>{{ tileLabel(tile) }}</text></view></view></view>
    </view>
    <view class="table-center">
      <view class="center-status"><text v-if="view?.dice" class="dice-faces" :aria-label="`骰子 ${view.dice[0]} 和 ${view.dice[1]}`">{{ ['⚀','⚁','⚂','⚃','⚄','⚅'][view.dice[0] - 1] }} {{ ['⚀','⚁','⚂','⚃','⚄','⚅'][view.dice[1] - 1] }}</text><text v-if="view?.dice">点数 {{ view.dice[0] }} + {{ view.dice[1] }} · {{ ['东','南','西','北'][view.dealer] }}家坐庄</text><text>余牌 {{ view?.wallCount ?? 0 }}</text><text v-if="view?.phase === 'finished'">{{ view?.endedReason === 'host_ended' ? '房主已结束对局' : '本局结束' }}</text><text v-else-if="view?.paused">对局已暂停</text><text v-else-if="view?.phase === 'exchange3'">换三张 · {{ exchangeDirectionLabel }} · {{ view.exchangeProgress || 0 }}/4{{ view.exchangeSelected ? '，等待其他玩家' : '，请选择同花色三张' }}</text><text v-else-if="view?.phase === 'select_suit'">请先定缺</text><text v-else>{{ busy ? '正在确认' : '血战到底' }}</text><text v-if="view?.countdown != null" class="timer" :class="{ urgent: !view?.paused && view.countdown <= 3 }" :aria-label="`剩余 ${view.countdown} 秒`">{{ view.countdown }}<text class="timer-unit">秒</text></text><view v-if="view?.lastDiscard" class="snapshot-discard" :aria-label="`最新出牌 ${tileLabel(view.lastDiscard.tile)}`"><image v-if="tileImage(view.lastDiscard.tile) && !failed[view.lastDiscard.tile]" :src="tileImage(view.lastDiscard.tile)" mode="aspectFit" @error="failed[view.lastDiscard.tile] = true" /><text v-else>{{ tileLabel(view.lastDiscard.tile) }}</text></view></view>
      <view class="discard-field"><view v-for="(player, index) in view?.players || []" :key="index" class="discards" :class="`discards-${relativeSeat(index, viewer)}`"><view v-for="(tile, t) in player.discards || []" :key="t" class="discard-tile"><image v-if="tileImage(tile) && !failed[tile]" :src="tileImage(tile)" :aria-label="tileLabel(tile)" mode="aspectFit" @error="failed[tile] = true" /><text v-else>{{ tileLabel(tile) }}</text></view></view></view>
      <view v-if="latest && alertVisible" :key="latest.sequence || latest.id" class="center-alert" :class="`from-${relativeSeat(eventSeat(latest), viewer)}`" aria-live="polite"><image v-if="latest.tile && tileImage(latest.tile) && !failed[latest.tile]" class="latest-tile" :src="tileImage(latest.tile)" :aria-label="tileLabel(latest.tile)" mode="aspectFit" @error="failed[latest.tile] = true" /><text>{{ actionLabel(latest) }}</text></view>
    </view>
    <view class="bottom-dock">
      <view class="action-dock"><button v-if="exchangeAvailable" class="legal-action" :disabled="busy || exchangeSelection.length !== 3" @click="confirmExchange">确认换三张（{{ exchangeSelection.length }}/3）</button><button v-for="(action, index) in decisions" :key="index" class="legal-action" :class="{ win: action.type === 'win' }" :disabled="busy" @click="$emit('action', action)">{{ decisionLabel(action) }}</button><slot name="actions" /></view>
      <view class="hand" aria-label="我的手牌"><button v-for="(tile, index) in hand" :key="`${tile}-${index}`" class="hand-tile" :class="{ playable: canDiscard(tile) || exchangeAvailable, selected: exchangeSelection.includes(index) || selectedDiscardIndex === index }" :disabled="busy || !(canDiscard(tile) || exchangeAvailable)" :aria-label="`${tileLabel(tile)}${exchangeAvailable ? '，点击选择换牌' : canDiscard(tile) ? (selectedDiscardIndex === index ? '，再次点击确认打出' : '，点击选中准备打出') : ''}`" @click="onTile(index, tile)"><image v-if="tileImage(tile) && !failed[tile]" :src="tileImage(tile)" mode="aspectFit" @error="failed[tile] = true" /><text v-else class="tile-fallback">{{ tileLabel(tile) }}</text></button></view>
      <slot name="status" />
    </view>
    <view v-if="showHistory" class="recent-actions"><text v-for="event in events.slice(-6).reverse()" :key="event.sequence || event.id">{{ actionLabel(event) }}</text><text v-if="!events.length">暂无公开动作</text></view>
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
const exchangeAvailable = computed(() => props.legalActions.some(action => action.type === 'exchange3'))
const exchangeDirectionLabel = computed(() => ({ clockwise: '顺时针', across: '对家', counterclockwise: '逆时针' })[props.view?.exchangeDirection] || '')
const exchangeSelection = ref([])
const selectedDiscardIndex = ref(-1)
const decisions = computed(() => props.legalActions.filter(action => !['discard', 'exchange3'].includes(action.type)))
watch(() => props.view?.phase, () => { exchangeSelection.value = []; selectedDiscardIndex.value = -1 })
watch(() => props.view?.exchangeSelected, selected => { if (selected) exchangeSelection.value = [] })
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
    emit('action', { type: 'exchange3', tiles: exchangeSelection.value.map(index => hand.value[index]) })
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
    if (describeAnnouncement(event) || ['match_paused', 'match_resumed', 'match_ended'].includes(event.type)) alerts.push(event)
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
.landscape-table { position: relative; width: 100%; height: 100vh; height: 100dvh; overflow: hidden; box-sizing: border-box; padding: max(8px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); background: radial-gradient(ellipse at 50% 42%, #287A55, #124B39 76%); border: 7px ridge #8FB998; color: #F5EBD5; font-family: 'PingFang SC', 'Microsoft YaHei', sans-serif; font-size: 12px; }
.table-tools { position: absolute; top: max(5px, env(safe-area-inset-top)); left: max(8px, env(safe-area-inset-left)); z-index: 5; display: flex; gap: 6px; }
button { margin: 0; padding: 0 10px; min-height: 44px; min-width: 44px; line-height: 44px; font-size: 14px; border-radius: 6px; background: #F5EBD5; color: #124B39; font-weight: 700; }button::after { border: 0; }button:focus-visible { outline: 3px solid #E7B86B; outline-offset: 2px; }.history-toggle { background: #124B39; color: #F5EBD5; }
.seat { position: absolute; z-index: 2; }.seat-caption { display: flex; justify-content: space-between; gap: 12px; padding: 3px 8px; border-left: 3px solid transparent; }.seat-caption text:first-child { font-weight: 700; }.current .seat-caption { border-color: #E7B86B; color: #E7B86B; }.seat-top { top: 7px; left: 50%; transform: translateX(-50%); width: 32%; }.seat-left { top: 28%; left: max(9px, env(safe-area-inset-left)); width: 17%; }.seat-right { top: 28%; right: max(9px, env(safe-area-inset-right)); width: 17%; }.seat-left .seat-caption,.seat-right .seat-caption { flex-direction: column; gap: 0; }.seat-bottom { bottom: 112px; left: 20%; right: 20%; }.seat-bottom .seat-caption { max-width: 280px; }.seat-alert { display: block; color: #E7B86B; font-size: 22px; font-weight: 900; }.hidden-hand { display: flex; justify-content: center; height: 26px; overflow: hidden; }.back-tile { min-width: 0; width: 16px; height: 26px; flex-shrink: 1; }.melds,.meld { display: flex; gap: 2px; flex-wrap: wrap; }.public-tile { width: 19px; height: 27px; }.public-tile image,.discard-tile image { width: 100%; height: 100%; }.public-tile text,.discard-tile text { font-size: 9px; background: #F5EBD5; color: #124B39; }
.seat-identity { display: flex; align-items: center; gap: 6px; min-width: 0; }
.seat-identity text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.seat-avatar-fallback { display: flex; flex: none; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: #F5EBD5; color: #124B39; font-size: 12px; font-weight: 800; }
.seat-missing-suit { display: inline-block; margin: 3px 0 2px 8px; padding: 2px 7px; border: 1px solid #E7B86B; border-radius: 999px; background: #F5EBD5; color: #124B39; font-size: 11px; font-weight: 800; line-height: 1.3; }
.seat-missing-suit.pending { border-color: #8FB998; background: #174F3B; color: #D8E6D7; }
.table-center { position: absolute; inset: 72px 20% 156px; }.center-status { position: absolute; left: 50%; top: 44%; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; gap: 2px; z-index: 2; padding: 5px 12px; background: #124B39; border: 1px solid #8FB998; border-radius: 8px; }.timer { font-size: 32px; line-height: 34px; font-weight: 900; color: #E7B86B; font-variant-numeric: tabular-nums; }.timer-unit { font-size: 12px; margin-left: 4px; }.timer.urgent { color: #ffb4a4; }.discard-field { position: absolute; inset: 0; }.discards { display: flex; flex-wrap: wrap; gap: 2px; position: absolute; max-height: 64px; overflow: auto; }.discards-top { left: 20%; right: 20%; top: 0; }.discards-bottom { left: 20%; right: 20%; bottom: 0; }.discards-left { left: 0; top: 20%; width: 20%; max-height: 90%; }.discards-right { right: 0; top: 20%; width: 20%; max-height: 90%; }.discard-tile { width: 18px; height: 26px; flex-shrink: 0; }.center-alert { position: absolute; z-index: 3; left: 50%; top: 50%; transform: translate(-50%, -50%); display: flex; align-items: center; gap: 8px; padding: 4px 10px; background: #124B39; border: 1px solid #E7B86B; color: #E7B86B; font-size: 18px; font-weight: 800; pointer-events: none; animation: discard-arrive .35s ease-out; }.latest-tile { width: 37px; height: 52px; }.from-top { --from-y: -90px; }.from-bottom { --from-y: 90px; }.from-left { --from-x: -100px; }.from-right { --from-x: 100px; }
.bottom-dock { position: absolute; bottom: max(5px, env(safe-area-inset-bottom)); left: max(12px, env(safe-area-inset-left)); right: max(12px, env(safe-area-inset-right)); z-index: 4; }.action-dock { display: flex; justify-content: flex-end; gap: 7px; margin-bottom: 5px; }.legal-action.win { background: #E7B86B; }.hand { display: flex; justify-content: flex-start; gap: 2px; overflow-x: auto; }.hand-tile { flex: 0 0 clamp(44px, 5.4vw, 58px); height: clamp(60px, 18vh, 82px); line-height: 1; padding: 0; background: transparent; border-radius: 4px; }.hand-tile image { width: 100%; height: 100%; }.hand-tile[disabled] { background: transparent; opacity: .78; }.hand-tile.playable { background: rgba(231,184,107,.12); box-shadow: inset 0 -3px #E7B86B; }.tile-fallback { display: flex; align-items: center; justify-content: center; height: 100%; background: #F5EBD5; color: #124B39; }.recent-actions { position: absolute; z-index: 8; top: 52px; left: 12px; max-width: 230px; padding: 10px; border: 1px solid #8FB998; background: #124B39; }.recent-actions text { display: block; margin: 5px 0; }
.snapshot-discard { position: absolute; left: calc(100% + 6px); top: 4px; width: 32px; height: 44px; }.snapshot-discard image { width: 100%; height: 100%; }.snapshot-discard text { background: #F5EBD5; color: #124B39; font-size: 12px; }
.hand-tile.selected { transform: translateY(-8px); box-shadow: 0 0 0 3px #E7B86B; }
.paused-overlay { position: absolute; z-index: 9; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(10, 42, 31, .62); }
.paused-card { display: flex; flex-direction: column; align-items: center; gap: 10px; max-width: 340px; padding: 20px 24px; border: 1px solid #E7B86B; border-radius: 14px; background: #124B39; color: #F5EBD5; text-align: center; box-shadow: 0 12px 28px rgba(0, 0, 0, .35); }
.paused-title { font-size: 20px; font-weight: 800; color: #E7B86B; }
.paused-copy { font-size: 13px; line-height: 1.5; color: #DCE8DD; }
.paused-actions { display: flex; gap: 10px; margin-top: 4px; }
.settlement-overlay { position: absolute; z-index: 10; inset: 0; display: flex; flex-direction: column; box-sizing: border-box; padding: max(12px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(12px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); color: #173D2E; background: #F3F7EF; }
.settlement-head, .settlement-player, .settlement-record { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.settlement-head { margin-bottom: 10px; }.settlement-head button { background: #14543E; color: #fff; }
.settlement-kicker, .settlement-title { display: block; }.settlement-kicker { color: #537663; font-size: 11px; font-weight: 700; }.settlement-title { font-size: 22px; line-height: 1.35; font-weight: 850; }
.settlement-scroll { flex: 1; min-height: 0; }.settlement-card { margin-bottom: 10px; padding: 12px 14px; border: 1px solid #D6E3D5; border-radius: 14px; background: #fffdf7; }
.settlement-player { padding-bottom: 8px; font-size: 15px; font-weight: 800; }.settlement-score { color: #14543E; font-size: 20px; font-variant-numeric: tabular-nums; }
.settlement-identity { display: flex; align-items: center; gap: 8px; min-width: 0; }
.settlement-identity .seat-avatar-fallback { width: 30px; height: 30px; background: #14543E; color: #fff; }
.settlement-record { padding: 7px 0; border-top: 1px solid #E9EFE7; color: #486454; font-size: 12px; line-height: 1.4; }.settlement-record text:first-child { min-width: 0; }.settlement-record text:last-child { flex: none; font-size: 15px; font-weight: 800; font-variant-numeric: tabular-nums; }
.credit { color: #176B45; }.debit { color: #AC463C; }.settlement-empty { display: block; padding: 8px 0; color: #6D8071; font-size: 12px; }
.dice-faces { font-size: 27px; color: #E7B86B; letter-spacing: 5px; animation: dice-settle 1.1s ease-out both; }
@keyframes dice-settle { from { opacity: .2; transform: rotate(-18deg) scale(.7); } 60% { transform: rotate(8deg) scale(1.12); } to { opacity: 1; transform: rotate(0) scale(1); } }
@media (prefers-reduced-motion: reduce) { .dice-faces { animation: none; } }
/* Auto edge margins center a fitting hand and collapse when it must scroll. */
.hand-tile:first-child { margin-left: auto; }.hand-tile:last-child { margin-right: auto; }
@keyframes discard-arrive { from { opacity: 0; translate: var(--from-x, 0) var(--from-y, 0); } to { opacity: 1; translate: 0 0; } }
@media (prefers-reduced-motion: reduce) { .center-alert { animation: none; } }
@media (max-height: 380px) { .table-center { top: 58px; bottom: 140px; }.seat-bottom { bottom: 99px; }.seat-top .hidden-hand { height: 20px; }.back-tile { height: 20px; }.timer { font-size: 26px; line-height: 28px; } }
</style>
