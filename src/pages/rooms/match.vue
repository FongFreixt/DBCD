<template>
  <MahjongLandscapeTable
    :view="view ? { ...view, countdown } : null"
    :events="events"
    :legal-actions="view?.legalActions || []"
    :busy="busy || syncStatus !== 'connected' || Boolean(view?.paused)"
    :chat-busy="chatBusy"
    :invite-enabled="true"
    :room-code="roomCode"
    :friends="friends"
    :friend-state-map="friendStateMap"
    :friend-stats-modal="friendStatsModal"
    @action="onAction"
    @chat="onChat"
    @add-friend="onAddFriend"
    @accept-friend="onAcceptFriend"
    @view-friend-stats="onViewFriendStats"
    @close-friend-stats="friendStatsModal = null"
    @invite-friend="onInviteFriend"
    @open-invite-panel="refreshFriends"
  >
    <template #tools><button @click="backToRoom">返回</button><button v-if="canHostControl" :disabled="busy || syncStatus !== 'connected'" @click="togglePause">{{ view?.paused ? '继续' : '暂停对局' }}</button><button v-if="canHostControl" class="danger-tool" :disabled="busy || syncStatus !== 'connected'" @click="confirmEndMatch">结束对局</button><button class="ai-tool" :disabled="aiBusy || Boolean(view?.paused)" @click="askAi">{{ aiBusy ? '分析中…' : 'AI 建议' }}</button></template>
    <template #paused-actions><button v-if="canHostControl" :disabled="busy || syncStatus !== 'connected'" @click="togglePause">继续对局</button><button v-if="canHostControl" class="danger-tool" :disabled="busy || syncStatus !== 'connected'" @click="confirmEndMatch">结束对局</button></template>
    <template #actions><button v-if="pendingAction" :disabled="busy || syncStatus !== 'connected' || Boolean(view?.paused)" @click="onAction(pendingAction.action)">重试未确认操作</button><button v-if="canRematch" :disabled="busy || syncStatus !== 'connected'" @click="rematch">再来一局</button></template>
    <template #status><view class="status-bar"><text class="connection" :class="{ highlight: Boolean(message || aiMessage) }" role="status" aria-live="polite">{{ message || aiMessage || (syncStatus === 'connected' ? (view?.paused ? `房间 ${roomCode} · 房主已暂停对局` : busy ? '正在同步操作，等待确认' : `房间 ${roomCode} · 已同步`) : '正在同步，等待连接恢复') }}</text></view></template>
  </MahjongLandscapeTable>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { getRoomApi } from '../../features/rooms/room-api.js'
import { createRoomSession } from '../../features/rooms/room-session.js'
import { requireAuth } from '../../features/auth/require-auth.js'
import { getAuthSession } from '../../features/auth/session.js'
import { getFriendsApi, explainSocialError } from '../../features/social/friends-api.js'
import MahjongLandscapeTable from '../../components/MahjongLandscapeTable.vue'
import { enterLandscape } from '../../features/games/landscape.js'
import { tileLabel } from '../../features/games/tile-assets.js'
import { aiDiscardAvailability, requestAiRecommendation } from '../../features/settings/ai-provider.js'

const roomCode = ref(''), view = ref(null), events = ref([]), busy = ref(false), message = ref('')
const aiBusy = ref(false), aiMessage = ref(''), chatBusy = ref(false)
const friends = ref([]), friendStateMap = ref({}), friendStatsModal = ref(null)
const isHost = computed(() => Boolean(view.value && view.value.hostUid === getAuthSession().uid))
const canHostControl = computed(() => isHost.value && view.value?.phase !== 'finished')
const canRematch = computed(() => isHost.value && view.value?.phase === 'finished')
function visibleTableTiles(players = []) {
  return players.flatMap(player => [
    ...(player.discards || []),
    ...(player.melds || []).flatMap(meld => (meld.tiles || []).filter(Boolean)),
  ])
}
function explainActionError(error) {
  const code = error?.errCode || error?.code
  const known = ({
    MISSING_SUIT_FIRST: '请先打出定缺花色',
    DECISION_EXPIRED: '操作已超时，已自动同步最新牌面',
    NOT_YOUR_TURN: '当前还没轮到你操作',
    TILE_NOT_IN_HAND: '这张牌已不在手中，已刷新牌面',
    INVALID_EXCHANGE: '请选择同一花色的 3 张手牌',
    INVALID_ACTION: '当前阶段不能执行该操作',
    VERSION_CONFLICT: '牌局状态已更新，请重新确认操作',
    ROOM_PAUSED: '对局已由房主暂停，请等待恢复',
    ROOM_ALREADY_PAUSED: '对局已经处于暂停状态',
    ROOM_NOT_PAUSED: '当前对局未暂停',
    ROOM_ALREADY_FINISHED: '本局已经结束',
    HOST_REQUIRED: '只有房主可以执行此操作',
    RATE_LIMITED: '操作太频繁，请稍后重试',
  })[code]
  return known || '操作尚未确认，正在同步，请稍后重试'
}
async function askAi() {
  const current = view.value
  if (aiBusy.value) return
  const own = current?.players?.find(player => Array.isArray(player.hand))
  const availability = aiDiscardAvailability({ phase: current?.phase, legalActions: current?.legalActions,
    connected: syncStatus.value === 'connected', hasHand: Boolean(own) })
  if (availability) { aiMessage.value = availability; return }
  aiBusy.value = true; aiMessage.value = ''
  try {
    const result = await requestAiRecommendation({
      hand: own.hand, missingSuit: own.missingSuit,
      legalTiles: current.legalActions.filter(item => item.type === 'discard').map(item => item.tile),
      visibleTiles: visibleTableTiles(current.players),
    })
    aiMessage.value = view.value?.version === current.version ? `建议打 ${tileLabel(result.tile)}：${result.reason}` : '牌局已变化，请重新获取建议'
  } catch (error) { aiMessage.value = error.message }
  finally { aiBusy.value = false }
}
const syncStatus = ref('stopped'), countdown = ref(0), pendingAction = ref(null)
let session, timer, active = false, generation = 0, restoreLandscape = () => {}
function sync() {
  if (!active || !session) return
  if (view.value !== session.state.snapshot) view.value = session.state.snapshot
  const nextEvents = session.events
  if (events.value.length !== nextEvents.length ||
    events.value[events.value.length - 1]?.sequence !== nextEvents[nextEvents.length - 1]?.sequence) {
    events.value = [...nextEvents]
  }
  syncStatus.value = session.state.status
  countdown.value = session.state.countdown
  pendingAction.value = session.state.pendingAction
}
function notifyError(title) {
  try { uni.showToast({ title, icon: 'none' }) } catch {}
}
function socialError(error) {
  return typeof explainSocialError === 'function' ? explainSocialError(error) : explainActionError(error)
}
async function refreshFriends() {
  if (typeof getFriendsApi !== 'function') return
  try {
    const data = await getFriendsApi().listFriends()
    if (!active) return
    friends.value = data?.friends || []
    const map = {}
    for (const item of data?.friends || []) map[item.uid] = 'accepted'
    for (const item of data?.incoming || []) map[item.uid] = 'incoming'
    for (const item of data?.outgoing || []) map[item.uid] = 'outgoing'
    friendStateMap.value = map
  } catch { /* Friend lookup is non-blocking during live matches. */ }
}
async function onChat(text) {
  if (chatBusy.value || !active || syncStatus.value !== 'connected') return
  const clean = String(text || '').trim()
  if (!clean) return
  chatBusy.value = true
  try {
    if (typeof session?.sendChat === 'function') {
      await session.sendChat(clean)
    } else if (typeof getRoomApi === 'function') {
      await getRoomApi().sendChat({ roomCode: roomCode.value, text: clean, sinceSequence: session?.state.lastSequence || 0 })
    }
    sync()
  } catch (error) {
    const tip = socialError(error)
    message.value = tip
    notifyError(tip)
  } finally {
    chatBusy.value = false
  }
}
async function onAddFriend({ uid: targetUid, name }) {
  if (typeof getFriendsApi !== 'function' || !targetUid) return
  try {
    const res = await getFriendsApi().sendFriendRequest({ targetUid })
    const nextMap = { ...friendStateMap.value }
    nextMap[targetUid] = res?.status === 'accepted' ? 'accepted' : 'outgoing'
    friendStateMap.value = nextMap
    notifyError(res?.status === 'accepted' ? `已与 ${name || '牌友'} 成为好友` : `已向 ${name || '牌友'} 发送好友申请`)
    void refreshFriends()
  } catch (error) { notifyError(socialError(error)) }
}
async function onAcceptFriend({ uid: requesterUid, name }) {
  if (typeof getFriendsApi !== 'function' || !requesterUid) return
  try {
    await getFriendsApi().respondFriendRequest({ requesterUid, accept: true })
    friendStateMap.value = { ...friendStateMap.value, [requesterUid]: 'accepted' }
    notifyError(`已同意 ${name || '牌友'} 的好友申请`)
    void refreshFriends()
  } catch (error) { notifyError(socialError(error)) }
}
async function onViewFriendStats({ uid: targetUid, name, avatarUrl }) {
  if (typeof getFriendsApi !== 'function' || !targetUid) return
  friendStatsModal.value = { loading: true, error: '', name, avatarUrl, data: null }
  try {
    const data = await getFriendsApi().getFriendStats({ targetUid })
    if (friendStatsModal.value) friendStatsModal.value = { loading: false, error: '', name, avatarUrl, data }
  } catch (error) {
    if (friendStatsModal.value) friendStatsModal.value = { loading: false, error: socialError(error), name, avatarUrl, data: null }
  }
}
async function onInviteFriend(friend) {
  if (typeof getFriendsApi !== 'function' || !friend?.uid || !roomCode.value) return
  try {
    const res = await getFriendsApi().inviteFriend({ roomCode: roomCode.value, targetUid: friend.uid })
    notifyError(res?.canTakeoverBot ? `已邀请 ${friend.nickname}，接受后将接管人机入桌` : `已向 ${friend.nickname} 发送房间邀请`)
  } catch (error) { notifyError(socialError(error)) }
}
async function onAction(action) {
  if (busy.value || !active || syncStatus.value !== 'connected') return
  const token = generation
  busy.value = true; message.value = ''
  try { await session.submit(action) }
  catch (error) {
    if (active && token === generation) {
      const text = explainActionError(error)
      message.value = text
      notifyError(text)
    }
  }
  finally { if (active && token === generation) { busy.value = false; sync() } }
}
async function runHostControl(operation) {
  if (busy.value || !active || syncStatus.value !== 'connected' || !canHostControl.value) return
  const token = generation
  busy.value = true; message.value = ''
  try {
    const next = await operation(getRoomApi())
    if (active && token === generation && next?.code === roomCode.value) {
      await session.connect(roomCode.value, next)
    }
  } catch (error) {
    if (active && token === generation) message.value = explainActionError(error)
  } finally {
    if (active && token === generation) { busy.value = false; sync() }
  }
}
function togglePause() {
  const paused = Boolean(view.value?.paused)
  return runHostControl(api => paused
    ? api.resumeMatch({ roomCode: roomCode.value, sinceSequence: session?.state.lastSequence || 0 })
    : api.pauseMatch({ roomCode: roomCode.value, sinceSequence: session?.state.lastSequence || 0 }))
}
function endMatch() {
  return runHostControl(api => api.endMatch({ roomCode: roomCode.value, sinceSequence: session?.state.lastSequence || 0 }))
}
function confirmEndMatch() {
  if (!canHostControl.value || busy.value) return
  uni.showModal({
    title: '结束对局',
    content: '确定立即结束当前对局并按已发生的胡杠记录结算吗？',
    success: result => { if (result.confirm) endMatch() },
  })
}
async function rematch() {
  if (busy.value || !active || !canRematch.value) return
  busy.value = true; message.value = ''
  try {
    await getRoomApi().rematch({ roomCode: roomCode.value })
    uni.redirectTo({ url: `/pages/rooms/lobby?roomCode=${encodeURIComponent(roomCode.value)}` })
  } catch (error) { message.value = explainActionError(error) }
  finally { busy.value = false }
}
function stop() { active = false; generation++; busy.value = false; clearInterval(timer); timer = null; session?.stop(); restoreLandscape() }
function backToRoom() {
  uni.redirectTo({ url: `/pages/rooms/lobby?roomCode=${encodeURIComponent(roomCode.value)}&stayInRoom=1` })
}
onLoad(options => { roomCode.value = String(options.roomCode || '') })
onShow(async () => {
  active = true
  const token = ++generation
  message.value = ''
  try {
    requireAuth()
    restoreLandscape = enterLandscape()
    session ||= createRoomSession()
    clearInterval(timer)
    timer = setInterval(sync, 250)
    await session.connect(roomCode.value)
    void refreshFriends()
  } catch { if (active && token === generation) { message.value = '对局连接失败，请返回房间重试或重新登录'; restoreLandscape() } }
  finally { if (active && token === generation) sync() }
})
onHide(stop)
onUnload(stop)
</script>

<style scoped>
.status-bar { display: flex; justify-content: center; margin-top: 2px; }
.connection { display: inline-block; max-width: 88%; padding: 1px 10px; border-radius: 999px; font-size: 11px; line-height: 1.45; text-align: center; color: rgba(245, 235, 213, .85); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: background .2s ease, color .2s ease; }
.connection.highlight { padding: 3px 12px; background: rgba(11, 46, 34, .92); border: 1px solid rgba(231, 184, 107, .65); color: #FCE1A6; font-size: 12px; font-weight: 700; box-shadow: 0 4px 12px rgba(0, 0, 0, .3); }
button { margin: 0; min-width: 44px; min-height: 32px; height: 32px; line-height: 1; padding: 0 9px; font-size: 11px; border-radius: 999px; border: 1px solid rgba(231, 184, 107, .3); background: rgba(11, 47, 35, .82); color: #F5EBD5; font-weight: 700; }
.danger-tool { background: linear-gradient(155deg, #C45246, #96342A); border-color: rgba(255, 216, 208, .35); color: #FFF8F5; }
.ai-tool { background: linear-gradient(155deg, rgba(240, 200, 118, .25), rgba(201, 148, 63, .22)); border-color: rgba(242, 203, 122, .72); color: #FCE2A8; }
</style>
