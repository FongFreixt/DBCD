<template>
  <view class="landscape-table">
    <view class="table-tools"><slot name="tools" /><button class="history-toggle" @click="showHistory = !showHistory">{{ showHistory ? '收起动态' : '最近动作' }}</button></view>
    <view v-for="(player, index) in view?.players || []" :key="player.uid || player.id || index" class="seat" :class="[`seat-${relativeSeat(index, viewer)}`, { current: index === view.current }]">
      <view class="seat-caption"><text>{{ player.name || (index === viewer ? '我' : `牌友${index + 1}`) }}</text><text>{{ view.scores?.[index] ?? 0 }} 分{{ player.won ? ' · 已胡' : '' }}</text></view>
      <text v-if="seatAlert(index)" class="seat-alert" aria-live="polite">{{ seatAlert(index) }}</text>
      <view v-if="index !== viewer" class="hidden-hand" :aria-label="`暗牌 ${player.handCount ?? 0} 张`"><template v-if="!failedBack"><image v-for="n in Math.min(player.handCount ?? 0, 14)" :key="n" class="back-tile" :src="backImage" mode="aspectFit" @error="failedBack = true" /></template><text v-else>暗牌 {{ player.handCount }} 张</text></view>
      <view class="melds"><view v-for="(meld, m) in player.melds || []" :key="m" class="meld"><view v-for="(tile, t) in meld.tiles || []" :key="t" class="public-tile"><template v-if="tile === null"><image v-if="!failedBack" :src="backImage" aria-label="暗杠牌" mode="aspectFit" @error="failedBack = true" /><text v-else>暗牌</text></template><image v-else-if="tileImage(tile) && !failed[tile]" :src="tileImage(tile)" :aria-label="tileLabel(tile)" mode="aspectFit" @error="failed[tile] = true" /><text v-else>{{ tileLabel(tile) }}</text></view></view></view>
    </view>
    <view class="table-center">
      <view class="center-status"><text>余牌 {{ view?.wallCount ?? 0 }}</text><text v-if="view?.phase === 'finished'">本局结束</text><text v-else-if="view?.phase === 'select_suit'">请先定缺</text><text v-else>{{ busy ? '正在确认' : '血战到底' }}</text><text v-if="view?.countdown != null" class="timer" :class="{ urgent: view.countdown <= 3 }" :aria-label="`决策剩余 ${view.countdown} 秒，共10秒`">{{ view.countdown }}<text class="timer-unit">秒</text></text><view v-if="view?.lastDiscard" class="snapshot-discard" :aria-label="`最新出牌 ${tileLabel(view.lastDiscard.tile)}`"><image v-if="tileImage(view.lastDiscard.tile) && !failed[view.lastDiscard.tile]" :src="tileImage(view.lastDiscard.tile)" mode="aspectFit" @error="failed[view.lastDiscard.tile] = true" /><text v-else>{{ tileLabel(view.lastDiscard.tile) }}</text></view></view>
      <view class="discard-field"><view v-for="(player, index) in view?.players || []" :key="index" class="discards" :class="`discards-${relativeSeat(index, viewer)}`"><view v-for="(tile, t) in player.discards || []" :key="t" class="discard-tile"><image v-if="tileImage(tile) && !failed[tile]" :src="tileImage(tile)" :aria-label="tileLabel(tile)" mode="aspectFit" @error="failed[tile] = true" /><text v-else>{{ tileLabel(tile) }}</text></view></view></view>
      <view v-if="latest && alertVisible" :key="latest.sequence || latest.id" class="center-alert" :class="`from-${relativeSeat(eventSeat(latest), viewer)}`" aria-live="polite"><image v-if="latest.tile && tileImage(latest.tile) && !failed[latest.tile]" class="latest-tile" :src="tileImage(latest.tile)" :aria-label="tileLabel(latest.tile)" mode="aspectFit" @error="failed[latest.tile] = true" /><text>{{ actionLabel(latest) }}</text></view>
    </view>
    <view class="bottom-dock">
      <view class="action-dock"><button v-for="(action, index) in decisions" :key="index" class="legal-action" :class="{ win: action.type === 'win' }" :disabled="busy" @click="$emit('action', action)">{{ actionLabel(action) }}</button><slot name="actions" /></view>
      <view class="hand" aria-label="我的手牌"><button v-for="(tile, index) in hand" :key="`${tile}-${index}`" class="hand-tile" :class="{ playable: canDiscard(tile) }" :disabled="busy || !canDiscard(tile)" :aria-label="`${tileLabel(tile)}${canDiscard(tile) ? '，点击打出' : ''}`" @click="$emit('action', { type: 'discard', tile })"><image v-if="tileImage(tile) && !failed[tile]" :src="tileImage(tile)" mode="aspectFit" @error="failed[tile] = true" /><text v-else class="tile-fallback">{{ tileLabel(tile) }}</text></button></view>
      <slot name="status" />
    </view>
    <view v-if="showHistory" class="recent-actions"><text v-for="event in events.slice(-6).reverse()" :key="event.sequence || event.id">{{ actionLabel(event) }}</text><text v-if="!events.length">暂无公开动作</text></view>
  </view>
</template>

<script setup>
import { computed, reactive, ref, watch, onUnmounted } from 'vue'
import { relativeSeat } from '../features/games/landscape.js'
import { tileImage, tileLabel, backImage } from '../features/games/tile-assets.js'
import { announcement as describeAnnouncement, announcementType } from '../features/games/announcer.js'
const props = defineProps({ view: Object, events: { type: Array, default: () => [] }, legalActions: { type: Array, default: () => [] }, busy: Boolean })
defineEmits(['action'])
const failed = reactive({}), failedBack = ref(false), showHistory = ref(false)
const viewer = computed(() => props.view?.players?.findIndex(player => Array.isArray(player.hand)) ?? 0)
const hand = computed(() => [...(props.view?.players?.[viewer.value]?.hand || [])].sort((a, b) => ['w', 't', 's'].indexOf(a[1]) - ['w', 't', 's'].indexOf(b[1]) || Number(a[0]) - Number(b[0])))
const decisions = computed(() => props.legalActions.filter(action => action.type !== 'discard'))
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
    if (describeAnnouncement(event)) alerts.push(event)
  }
  if (!alertTimer) showNextAlert()
})
onUnmounted(() => { clearTimeout(alertTimer); alerts.length = 0 })
const canDiscard = tile => props.legalActions.some(action => action.type === 'discard' && action.tile === tile)
const eventSeat = event => event?.actorSeat ?? event?.seat ?? event?.actor ?? props.view?.players?.findIndex(player => player.uid === event?.actorUid) ?? 0
const actionLabel = action => describeAnnouncement(action)?.caption || `${({ select_suit: '定缺', pass: '过', draw: '摸牌', finished: '本局结束' })[action.type] || '公开动作'}${action.suit ? { w: '万', t: '筒', s: '条' }[action.suit] : ''}${action.tile ? ` ${tileLabel(action.tile)}` : ''}`
const seatAlert = index => alertVisible.value && ['pung', 'kong', 'win'].includes(announcementType(latest.value?.type)) && eventSeat(latest.value) === index ? actionLabel(latest.value) : ''
</script>

<style scoped>
.landscape-table { position: relative; width: 100%; height: 100vh; height: 100dvh; overflow: hidden; box-sizing: border-box; padding: max(8px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left)); background: radial-gradient(ellipse at 50% 42%, #287A55, #124B39 76%); border: 7px ridge #8FB998; color: #F5EBD5; font-family: 'PingFang SC', 'Microsoft YaHei', sans-serif; font-size: 12px; }
.table-tools { position: absolute; top: max(5px, env(safe-area-inset-top)); left: max(8px, env(safe-area-inset-left)); z-index: 5; display: flex; gap: 6px; }
button { margin: 0; padding: 0 10px; min-height: 44px; min-width: 44px; line-height: 44px; font-size: 14px; border-radius: 6px; background: #F5EBD5; color: #124B39; font-weight: 700; }button::after { border: 0; }button:focus-visible { outline: 3px solid #E7B86B; outline-offset: 2px; }.history-toggle { background: #124B39; color: #F5EBD5; }
.seat { position: absolute; z-index: 2; }.seat-caption { display: flex; justify-content: space-between; gap: 12px; padding: 3px 8px; border-left: 3px solid transparent; }.seat-caption text:first-child { font-weight: 700; }.current .seat-caption { border-color: #E7B86B; color: #E7B86B; }.seat-top { top: 7px; left: 50%; transform: translateX(-50%); width: 32%; }.seat-left { top: 28%; left: max(9px, env(safe-area-inset-left)); width: 17%; }.seat-right { top: 28%; right: max(9px, env(safe-area-inset-right)); width: 17%; }.seat-left .seat-caption,.seat-right .seat-caption { flex-direction: column; gap: 0; }.seat-bottom { bottom: 112px; left: 20%; right: 20%; }.seat-bottom .seat-caption { max-width: 280px; }.seat-alert { display: block; color: #E7B86B; font-size: 22px; font-weight: 900; }.hidden-hand { display: flex; justify-content: center; height: 26px; overflow: hidden; }.back-tile { min-width: 0; width: 16px; height: 26px; flex-shrink: 1; }.melds,.meld { display: flex; gap: 2px; flex-wrap: wrap; }.public-tile { width: 19px; height: 27px; }.public-tile image,.discard-tile image { width: 100%; height: 100%; }.public-tile text,.discard-tile text { font-size: 9px; background: #F5EBD5; color: #124B39; }
.table-center { position: absolute; inset: 72px 20% 156px; }.center-status { position: absolute; left: 50%; top: 44%; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; gap: 2px; z-index: 2; padding: 5px 12px; background: #124B39; border: 1px solid #8FB998; border-radius: 8px; }.timer { font-size: 32px; line-height: 34px; font-weight: 900; color: #E7B86B; font-variant-numeric: tabular-nums; }.timer-unit { font-size: 12px; margin-left: 4px; }.timer.urgent { color: #ffb4a4; }.discard-field { position: absolute; inset: 0; }.discards { display: flex; flex-wrap: wrap; gap: 2px; position: absolute; max-height: 64px; overflow: auto; }.discards-top { left: 20%; right: 20%; top: 0; }.discards-bottom { left: 20%; right: 20%; bottom: 0; }.discards-left { left: 0; top: 20%; width: 20%; max-height: 90%; }.discards-right { right: 0; top: 20%; width: 20%; max-height: 90%; }.discard-tile { width: 18px; height: 26px; flex-shrink: 0; }.center-alert { position: absolute; z-index: 3; left: 50%; top: 50%; transform: translate(-50%, -50%); display: flex; align-items: center; gap: 8px; padding: 4px 10px; background: #124B39; border: 1px solid #E7B86B; color: #E7B86B; font-size: 18px; font-weight: 800; pointer-events: none; animation: discard-arrive .35s ease-out; }.latest-tile { width: 37px; height: 52px; }.from-top { --from-y: -90px; }.from-bottom { --from-y: 90px; }.from-left { --from-x: -100px; }.from-right { --from-x: 100px; }
.bottom-dock { position: absolute; bottom: max(5px, env(safe-area-inset-bottom)); left: max(12px, env(safe-area-inset-left)); right: max(12px, env(safe-area-inset-right)); z-index: 4; }.action-dock { display: flex; justify-content: flex-end; gap: 7px; margin-bottom: 5px; }.legal-action.win { background: #E7B86B; }.hand { display: flex; justify-content: flex-start; gap: 2px; overflow-x: auto; }.hand-tile { flex: 0 0 clamp(44px, 5.4vw, 58px); height: clamp(60px, 18vh, 82px); line-height: 1; padding: 0; background: transparent; border-radius: 4px; }.hand-tile image { width: 100%; height: 100%; }.hand-tile[disabled] { background: transparent; opacity: .78; }.hand-tile.playable { background: rgba(231,184,107,.12); box-shadow: inset 0 -3px #E7B86B; }.tile-fallback { display: flex; align-items: center; justify-content: center; height: 100%; background: #F5EBD5; color: #124B39; }.recent-actions { position: absolute; z-index: 8; top: 52px; left: 12px; max-width: 230px; padding: 10px; border: 1px solid #8FB998; background: #124B39; }.recent-actions text { display: block; margin: 5px 0; }
.snapshot-discard { position: absolute; left: calc(100% + 6px); top: 4px; width: 32px; height: 44px; }.snapshot-discard image { width: 100%; height: 100%; }.snapshot-discard text { background: #F5EBD5; color: #124B39; font-size: 12px; }
/* Auto edge margins center a fitting hand and collapse when it must scroll. */
.hand-tile:first-child { margin-left: auto; }.hand-tile:last-child { margin-right: auto; }
@keyframes discard-arrive { from { opacity: 0; translate: var(--from-x, 0) var(--from-y, 0); } to { opacity: 1; translate: 0 0; } }
@media (prefers-reduced-motion: reduce) { .center-alert { animation: none; } }
@media (max-height: 380px) { .table-center { top: 58px; bottom: 140px; }.seat-bottom { bottom: 99px; }.seat-top .hidden-hand { height: 20px; }.back-tile { height: 20px; }.timer { font-size: 26px; line-height: 28px; } }
</style>
