<template>
  <view class="landscape-table" :class="`theme-${tableTheme}`" @pointerdown="unlockAudio" @touchstart="unlockAudio">
    <view class="table-ambient" aria-hidden="true" />
    <view class="table-weave" aria-hidden="true" />
    <view class="table-felt-rim" aria-hidden="true">
      <view class="table-corner tl" />
      <view class="table-corner tr" />
      <view class="table-corner bl" />
      <view class="table-corner br" />
    </view>
    <view class="table-compass" aria-hidden="true">
      <view class="compass-ring-outer" />
      <view class="compass-ring-inner" />
      <text class="compass-dir dir-n">北</text>
      <text class="compass-dir dir-s">南</text>
      <text class="compass-dir dir-w">西</text>
      <text class="compass-dir dir-e">东</text>
      <text class="compass-mark">川麻 · 血战</text>
    </view>
    <view class="table-tools"><slot name="tools" /></view>
    <view class="table-tools-right">
      <button class="tool-pill sound-toggle" :class="{ muted: soundMuted }" :aria-label="soundMuted ? '已静音，点击开启声音' : '声音已开启，点击静音'" @click="toggleSound">{{ soundMuted ? '静音' : '声音' }}</button>
      <button class="tool-pill theme-toggle" :aria-label="`切换牌桌背景，当前${tableThemeLabel}`" @click="cycleTheme">{{ tableThemeLabel }}</button>
      <button v-if="inviteEnabled && view?.phase !== 'finished'" class="tool-pill invite-toggle" :class="{ active: showInvite }" @click="toggleInvite">邀友</button>
      <button v-if="chatEnabled" class="tool-pill chat-toggle" :class="{ active: showChat }" @click="toggleChat">聊天<text v-if="unreadChatCount > 0 && !showChat" class="unread-badge">{{ unreadChatCount > 9 ? '9+' : unreadChatCount }}</text></button>
      <button v-if="view?.phase === 'finished'" class="tool-pill tool-gold" @click="showSettlement = true">结算</button>
      <button class="tool-pill history-toggle" :class="{ active: showHistory }" @click="toggleHistory">{{ showHistory ? '收起' : '动态' }}</button>
    </view>
    <view v-for="(player, index) in view?.players || []" :key="player.uid || player.id || index" class="seat" :class="[`seat-${relativeSeat(index, viewer)}`, { current: index === view.current && view?.phase !== 'finished', won: player.won }]">
      <view class="seat-meta">
        <view class="seat-caption clickable" role="button" tabindex="0" :aria-label="`查看 ${player.name || (index === viewer ? '我' : `牌友${index + 1}`)} 资料`" @click="openPlayerCard(index)" @keydown.enter="openPlayerCard(index)">
          <view class="seat-identity">
            <cloud-image v-if="player.avatarUrl" :src="player.avatarUrl" width="24px" height="24px" border-radius="50%" mode="aspectFill" />
            <view v-else class="seat-avatar-fallback">{{ (player.name || '牌').slice(0, 1) }}</view>
            <text class="seat-name">{{ player.name || (index === viewer ? '我' : `牌友${index + 1}`) }}</text>
          </view>
          <text class="seat-score">{{ view.scores?.[index] ?? 0 }}分{{ player.won ? ' · 胡' : '' }}</text>
        </view>
        <text v-if="view.phase !== 'exchange3'" class="seat-missing-suit" :class="{ pending: !player.missingSuit && !player.missingSuitSelected }">{{ missingSuitLabel(player) }}</text>
      </view>
      <view v-if="seatBubbles[index]" class="seat-chat-bubble" :class="`bubble-${relativeSeat(index, viewer)}`" aria-live="polite"><text>{{ seatBubbles[index] }}</text></view>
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
      <text v-for="event in actionFeedEvents.slice(-6).reverse()" :key="event.sequence || event.id" class="recent-item">{{ actionLabel(event) }}</text>
      <text v-if="!actionFeedEvents.length" class="recent-empty">暂无公开动作</text>
    </view>
    <view v-if="showChat" class="chat-drawer" role="region" aria-label="对局聊天">
      <view class="drawer-head"><text class="drawer-title">对局聊天 · {{ chatMessages.length }}</text><button class="drawer-close" aria-label="关闭聊天" @click="showChat = false">×</button></view>
      <scroll-view class="chat-list" scroll-y>
        <view v-for="msg in chatMessages" :key="msg.sequence || msg.id" class="chat-row" :class="{ mine: eventSeat(msg) === viewer }">
          <text class="chat-sender">{{ msg.nickname || seatDisplayName(eventSeat(msg)) }} · {{ ['东', '南', '西', '北'][eventSeat(msg)] || '' }}</text>
          <text class="chat-text">{{ msg.text }}</text>
        </view>
        <text v-if="!chatMessages.length" class="chat-empty">发句快捷短语，活跃一下牌桌气氛吧</text>
      </scroll-view>
      <view class="quick-phrases">
        <button v-for="(phrase, idx) in QUICK_CHAT_PHRASES" :key="idx" class="phrase-chip" :disabled="chatBusy" @click="sendQuickChat(phrase)">{{ phrase }}</button>
      </view>
      <view class="chat-composer">
        <input v-model="chatDraft" class="chat-input" maxlength="60" confirm-type="send" placeholder="输入聊天内容…" @confirm="submitChat" />
        <button class="chat-send" :disabled="chatBusy || !chatDraft.trim()" @click="submitChat">发送</button>
      </view>
    </view>
    <view v-if="showInvite" class="modal-backdrop" @click.self="showInvite = false">
      <view class="table-modal invite-modal" role="dialog" aria-label="邀请好友入桌">
        <view class="modal-head">
          <view><text class="modal-title">邀请好友入桌</text><text class="modal-sub">{{ inviteRoomHint }}</text></view>
          <button class="drawer-close" aria-label="关闭邀请" @click="showInvite = false">×</button>
        </view>
        <view v-if="roomCode" class="invite-code-strip">
          <text class="invite-code-label">房间码 <text class="invite-code-val">{{ roomCode }}</text></text>
          <button class="modal-mini-btn" @click="copyInviteCode">复制</button>
        </view>
        <scroll-view class="invite-friend-list" scroll-y>
          <view v-for="friend in friends" :key="friend.uid" class="invite-friend-row">
            <view class="invite-friend-info">
              <cloud-image v-if="friend.avatarUrl" :src="friend.avatarUrl" width="28px" height="28px" border-radius="50%" mode="aspectFill" />
              <view v-else class="seat-avatar-fallback">{{ (friend.nickname || '友').slice(0, 1) }}</view>
              <view class="invite-friend-copy">
                <text class="invite-friend-name">{{ friend.nickname }}</text>
                <text v-if="friend.username" class="invite-friend-sub">@{{ friend.username }}</text>
              </view>
            </view>
            <text v-if="isUidSeated(friend.uid)" class="invite-pill muted">已在桌中</text>
            <text v-else-if="invitedUids[friend.uid]" class="invite-pill sent">已邀请</text>
            <button v-else class="modal-mini-btn primary" :disabled="!canInviteToCurrentTable" @click="inviteFriendSeat(friend)">邀请入桌</button>
          </view>
          <text v-if="!friends.length" class="modal-empty">暂无好友。点牌友头像加好友，或前往「我的」页面通过用户名添加。</text>
        </scroll-view>
      </view>
    </view>
    <view v-if="selectedPlayer" class="modal-backdrop" @click.self="closePlayerCard">
      <view class="table-modal player-card-modal" role="dialog" aria-label="玩家信息">
        <view class="modal-head">
          <view class="player-card-identity">
            <cloud-image v-if="selectedPlayer.avatarUrl" :src="selectedPlayer.avatarUrl" width="44px" height="44px" border-radius="50%" mode="aspectFill" />
            <view v-else class="player-card-avatar">{{ (selectedPlayer.name || '牌').slice(0, 1) }}</view>
            <view class="player-card-meta">
              <text class="modal-title">{{ selectedPlayer.name || seatDisplayName(selectedSeatIndex) }}</text>
              <view class="player-tags">
                <text class="player-tag">{{ ['东家', '南家', '西家', '北家'][selectedSeatIndex] || '牌友' }}</text>
                <text v-if="selectedPlayer.uid && selectedPlayer.uid === view?.hostUid" class="player-tag gold">房主</text>
                <text v-if="selectedSeatIndex === viewer" class="player-tag jade">我</text>
                <text v-if="selectedPlayerIsBot" class="player-tag">人机</text>
                <text v-if="selectedPlayer.won" class="player-tag gold">已胡</text>
              </view>
            </view>
          </view>
          <button class="drawer-close" aria-label="关闭资料卡" @click="closePlayerCard">×</button>
        </view>
        <view class="player-stat-grid">
          <view class="player-stat-cell"><text class="player-stat-val">{{ signedScore(view?.scores?.[selectedSeatIndex]) }}</text><text class="player-stat-lbl">本局得分</text></view>
          <view class="player-stat-cell"><text class="player-stat-val">{{ missingSuitLabel(selectedPlayer) }}</text><text class="player-stat-lbl">定缺</text></view>
          <view class="player-stat-cell"><text class="player-stat-val">{{ selectedPlayer.hand ? selectedPlayer.hand.length : (selectedPlayer.handCount ?? 0) }}张</text><text class="player-stat-lbl">剩余手牌</text></view>
          <view class="player-stat-cell"><text class="player-stat-val">{{ (selectedPlayer.melds || []).length }}组</text><text class="player-stat-lbl">碰杠</text></view>
        </view>
        <view v-if="selectedPlayerRecentChats.length" class="player-recent-chats">
          <text class="player-subhead">最近发言</text>
          <text v-for="msg in selectedPlayerRecentChats" :key="msg.sequence || msg.id" class="player-chat-line">“{{ msg.text }}”</text>
        </view>
        <view v-if="inviteEnabled && selectedSeatIndex !== viewer && !selectedPlayerIsBot && selectedPlayer.uid" class="player-friend-bar">
          <button v-if="selectedFriendState === 'accepted'" class="friend-action-btn gold" @click="viewSelectedFriendStats">已是好友 · 查看历史战绩</button>
          <button v-else-if="selectedFriendState === 'incoming'" class="friend-action-btn gold" @click="acceptSelectedFriend">同意对方的好友申请</button>
          <text v-else-if="selectedFriendState === 'outgoing'" class="friend-pending-tag">已发送好友申请，等待对方通过</text>
          <button v-else class="friend-action-btn" @click="addSelectedFriend">+ 加为好友（通过后可看战绩）</button>
        </view>
        <view v-if="chatEnabled && selectedSeatIndex !== viewer" class="player-quick-row">
          <button v-for="(tpl, idx) in AVATAR_MENTION_PHRASES" :key="idx" class="mention-chip" :disabled="chatBusy" @click="sendMentionChat(tpl)">{{ formatMention(tpl) }}</button>
        </view>
      </view>
    </view>
    <view v-if="friendStatsModal" class="modal-backdrop" @click.self="$emit('close-friend-stats')">
      <view class="table-modal friend-stats-modal" role="dialog" aria-label="好友历史战绩">
        <view class="modal-head">
          <view class="player-card-identity">
            <cloud-image v-if="friendStatsModal.data?.profile?.avatarUrl || friendStatsModal.avatarUrl" :src="friendStatsModal.data?.profile?.avatarUrl || friendStatsModal.avatarUrl" width="36px" height="36px" border-radius="50%" mode="aspectFill" />
            <view v-else class="player-card-avatar sm">{{ (friendStatsModal.data?.profile?.nickname || friendStatsModal.name || '友').slice(0, 1) }}</view>
            <view>
              <text class="modal-title">{{ friendStatsModal.data?.profile?.nickname || friendStatsModal.name || '好友' }} · 历史战绩</text>
              <text v-if="friendStatsModal.data?.profile?.username" class="modal-sub">@{{ friendStatsModal.data.profile.username }}</text>
            </view>
          </view>
          <button class="drawer-close" aria-label="关闭战绩" @click="$emit('close-friend-stats')">×</button>
        </view>
        <text v-if="friendStatsModal.loading" class="modal-empty">正在加载好友历史战绩…</text>
        <text v-else-if="friendStatsModal.error" class="modal-empty error">{{ friendStatsModal.error }}</text>
        <scroll-view v-else-if="friendStatsModal.data" class="friend-stats-scroll" scroll-y>
          <view class="player-stat-grid">
            <view class="player-stat-cell"><text class="player-stat-val">{{ friendStatsModal.data.summary.rounds }}</text><text class="player-stat-lbl">总对局</text></view>
            <view class="player-stat-cell"><text class="player-stat-val">{{ friendStatsModal.data.summary.winRate }}%</text><text class="player-stat-lbl">胡牌胜率</text></view>
            <view class="player-stat-cell"><text class="player-stat-val">{{ signedScore(friendStatsModal.data.summary.scoreTotal) }}</text><text class="player-stat-lbl">累计得分</text></view>
            <view class="player-stat-cell"><text class="player-stat-val">{{ friendStatsModal.data.summary.bestStreak }}</text><text class="player-stat-lbl">最佳连胜</text></view>
          </view>
          <view class="friend-extra-line">
            <text>第一名 {{ friendStatsModal.data.summary.firstPlaces }}</text>
            <text>自摸 {{ friendStatsModal.data.summary.selfDraws }}</text>
            <text>点炮 {{ friendStatsModal.data.summary.discards }}</text>
            <text>场均 {{ friendStatsModal.data.summary.averageScore }}</text>
          </view>
          <text class="player-subhead">最近战绩（近 {{ friendStatsModal.data.recentGames.length }} 局）</text>
          <view v-for="game in friendStatsModal.data.recentGames" :key="game.gameId" class="friend-game-row">
            <view class="friend-game-head">
              <text class="friend-game-meta">底分 {{ game.baseScore }} · {{ formatShortTime(game.createdAt) }}</text>
              <text class="friend-game-score" :class="{ neg: String(game.myScore).startsWith('-') }">{{ signedScore(game.myScore) }} 分</text>
            </view>
            <view class="friend-game-seats">
              <text v-for="s in game.players" :key="s.seat" class="friend-seat-chip" :class="{ self: s.isTarget }">{{ s.nickname }} {{ signedScore(s.score) }}</text>
            </view>
          </view>
          <text v-if="!friendStatsModal.data.recentGames.length" class="modal-empty">对方暂无已归档的联机历史对局</text>
        </scroll-view>
      </view>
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
import { createTableSoundController, TABLE_THEMES, readTableTheme, writeTableTheme } from '../features/games/game-audio.js'
import CloudImage from '../uni_modules/uni-id-pages/components/cloud-image/cloud-image.vue'
const props = defineProps({
  view: Object,
  events: { type: Array, default: () => [] },
  legalActions: { type: Array, default: () => [] },
  busy: Boolean,
  chatEnabled: { type: Boolean, default: true },
  chatBusy: Boolean,
  inviteEnabled: { type: Boolean, default: false },
  friends: { type: Array, default: () => [] },
  friendStateMap: { type: Object, default: () => ({}) },
  roomCode: { type: String, default: '' },
  friendStatsModal: { type: Object, default: null },
})
const emit = defineEmits(['action', 'chat', 'add-friend', 'accept-friend', 'view-friend-stats', 'close-friend-stats', 'invite-friend', 'open-invite-panel'])
const QUICK_CHAT_PHRASES = [
  '快点出牌嘛，等得花儿都谢了',
  '手气巴适得很！',
  '这张牌打得漂亮',
  '莫抢我碰哦！',
  '再来一局血战到底',
  '哈哈，险些放炮',
]
const AVATAR_MENTION_PHRASES = [
  '@{name} 手气真好！',
  '@{name} 莫放炮哈哈',
  '@{name} 快出牌呀',
]
const failed = reactive({}), failedBack = ref(false), showHistory = ref(false), showSettlement = ref(props.view?.phase === 'finished')
const showChat = ref(false), showInvite = ref(false), chatDraft = ref(''), unreadChatCount = ref(0)
const selectedSeatIndex = ref(null)
const invitedUids = reactive({})
const seatBubbles = reactive({})
const bubbleTimers = new Map()
const sound = typeof createTableSoundController === 'function' ? createTableSoundController() : null
const soundMuted = ref(sound ? sound.isMuted() : false)
const themeOptions = typeof TABLE_THEMES !== 'undefined' ? TABLE_THEMES : [{ id: 'teahouse', label: '山城茶馆' }, { id: 'bamboo', label: '竹林清风' }, { id: 'porcelain', label: '青花夜宴' }]
const tableTheme = ref(typeof readTableTheme === 'function' ? readTableTheme() : 'teahouse')
const tableThemeLabel = computed(() => ({ teahouse: '茶馆', bamboo: '竹林', porcelain: '青花' })[tableTheme.value] || '茶馆')
function unlockAudio() { sound?.unlock?.() }
function toggleSound() {
  if (!sound) { soundMuted.value = !soundMuted.value; return }
  soundMuted.value = sound.toggleMuted()
}
function cycleTheme() {
  const idx = themeOptions.findIndex(item => item.id === tableTheme.value)
  const next = themeOptions[(idx + 1) % themeOptions.length]?.id || 'teahouse'
  tableTheme.value = typeof writeTableTheme === 'function' ? writeTableTheme(next) : next
}
function toggleHistory() {
  showHistory.value = !showHistory.value
  if (showHistory.value) { showChat.value = false; showInvite.value = false }
}
function toggleChat() {
  showChat.value = !showChat.value
  if (showChat.value) {
    unreadChatCount.value = 0
    showHistory.value = false
    showInvite.value = false
  }
}
function toggleInvite() {
  showInvite.value = !showInvite.value
  if (showInvite.value) {
    showChat.value = false
    showHistory.value = false
    emit('open-invite-panel')
  }
}
function openPlayerCard(index) {
  if (!props.view?.players?.[index]) return
  selectedSeatIndex.value = index
}
function closePlayerCard() { selectedSeatIndex.value = null }
function clearAllBubbles() {
  for (const timer of bubbleTimers.values()) clearTimeout(timer)
  bubbleTimers.clear()
  for (const key of Object.keys(seatBubbles)) delete seatBubbles[key]
}
function showSeatBubble(seatIndex, text) {
  if (!Number.isInteger(seatIndex) || seatIndex < 0 || !text) return
  if (bubbleTimers.has(seatIndex)) clearTimeout(bubbleTimers.get(seatIndex))
  seatBubbles[seatIndex] = text
  bubbleTimers.set(seatIndex, setTimeout(() => {
    delete seatBubbles[seatIndex]
    bubbleTimers.delete(seatIndex)
  }, 3600))
}
function submitChat() {
  const text = chatDraft.value.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!text || props.chatBusy) return
  chatDraft.value = ''
  emit('chat', text.slice(0, 60))
}
function sendQuickChat(phrase) {
  if (!phrase || props.chatBusy) return
  emit('chat', phrase)
}
function copyInviteCode() {
  if (!props.roomCode) return
  try {
    uni.setClipboardData({ data: props.roomCode, success: () => uni.showToast({ title: '房间码已复制', icon: 'none' }) })
  } catch {}
}
function inviteFriendSeat(friend) {
  if (!friend?.uid || !canInviteToCurrentTable.value) return
  invitedUids[friend.uid] = true
  emit('invite-friend', friend)
}
function formatShortTime(ts) {
  if (!Number.isFinite(Number(ts)) || Number(ts) <= 0) return '历史对局'
  const date = new Date(Number(ts))
  const pad = n => String(n).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}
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
  unlockAudio()
  if (!exchangeAvailable.value) {
    if (!canDiscard(tile)) return
    // First tap raises the tile for confirmation; second tap discards it to avoid scroll misclicks.
    if (selectedDiscardIndex.value !== index) {
      selectedDiscardIndex.value = index
      sound?.playSelect?.()
      return
    }
    selectedDiscardIndex.value = -1
    emit('action', { type: 'discard', tile })
    return
  }
  if (exchangeSelection.value.includes(index)) { exchangeSelection.value = exchangeSelection.value.filter(value => value !== index); sound?.playSelect?.(); return }
  if (exchangeSelection.value.length && hand.value[exchangeSelection.value[0]]?.[1] !== tile[1]) {
    exchangeSelection.value = [index]
    sound?.playSelect?.()
    return
  }
  if (exchangeSelection.value.length >= 3) return
  exchangeSelection.value = [...exchangeSelection.value, index]
  sound?.playSelect?.()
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
    clearAllBubbles(); unreadChatCount.value = 0
    return
  }
  for (const event of [...events].sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))) {
    const key = eventKey(event)
    if (seen.has(key)) continue
    seen.add(key)
    if (event.type === 'room_chat') {
      const seatIdx = eventSeat(event)
      showSeatBubble(seatIdx, event.text)
      sound?.playChat?.()
      if (!showChat.value && seatIdx !== viewer.value) unreadChatCount.value++
      continue
    }
    const described = describeAnnouncement(event)
    if (described || event.type === 'exchange_complete') sound?.playEvent?.(event)
    if (described || ['exchange_complete', 'match_paused', 'match_resumed', 'match_ended'].includes(event.type)) alerts.push(event)
  }
  if (!alertTimer) showNextAlert()
})
onUnmounted(() => { clearTimeout(alertTimer); alerts.length = 0; clearAllBubbles(); sound?.dispose?.() })
const canDiscard = tile => props.legalActions.some(action => action.type === 'discard' && action.tile === tile)
const eventSeat = event => {
  if (Number.isInteger(event?.actorSeat)) return event.actorSeat
  if (Number.isInteger(event?.seat)) return event.seat
  if (Number.isInteger(event?.actor)) return event.actor
  const found = props.view?.players?.findIndex(player => (player.uid || player.id) === event?.actorUid)
  return found >= 0 ? found : 0
}
const seatDisplayName = index => props.view?.players?.[index]?.name || (index === viewer.value ? '我' : `牌友${(index ?? 0) + 1}`)
const chatMessages = computed(() => (props.events || []).filter(event => event?.type === 'room_chat' && event.text))
const actionFeedEvents = computed(() => (props.events || []).filter(event => event?.type !== 'room_chat'))
const isBotPlayer = player => Boolean(player?.isBot || (typeof player?.uid === 'string' && player.uid.includes(':bot:')) || (typeof player?.id === 'string' && player.id.startsWith('seat-') && !Array.isArray(player.hand)))
const botSeatsCount = computed(() => (props.view?.players || []).filter(isBotPlayer).length)
const canInviteToCurrentTable = computed(() => botSeatsCount.value > 0 || props.view?.phase === 'finished')
const inviteRoomHint = computed(() => botSeatsCount.value > 0
  ? `当前有 ${botSeatsCount.value} 个待接管人机位，好友接受邀请后可直接入桌接管`
  : '当前 4 位真人正在对局中，可先复制房间码待下局开桌')
const isUidSeated = uid => Boolean(uid && (props.view?.players || []).some(player => player.uid === uid))
const selectedPlayer = computed(() => selectedSeatIndex.value !== null ? (props.view?.players?.[selectedSeatIndex.value] || null) : null)
const selectedPlayerIsBot = computed(() => isBotPlayer(selectedPlayer.value))
const selectedFriendState = computed(() => {
  const uid = selectedPlayer.value?.uid
  return uid ? (props.friendStateMap?.[uid] || '') : ''
})
const selectedPlayerRecentChats = computed(() => {
  if (selectedSeatIndex.value === null) return []
  return chatMessages.value.filter(msg => eventSeat(msg) === selectedSeatIndex.value).slice(-3).reverse()
})
function formatMention(template) {
  const name = selectedPlayer.value?.name || seatDisplayName(selectedSeatIndex.value)
  return template.replace('{name}', name)
}
function sendMentionChat(template) {
  if (props.chatBusy) return
  emit('chat', formatMention(template).slice(0, 60))
  closePlayerCard()
}
function addSelectedFriend() {
  if (!selectedPlayer.value?.uid) return
  emit('add-friend', { uid: selectedPlayer.value.uid, name: selectedPlayer.value.name || seatDisplayName(selectedSeatIndex.value) })
}
function acceptSelectedFriend() {
  if (!selectedPlayer.value?.uid) return
  emit('accept-friend', { uid: selectedPlayer.value.uid, name: selectedPlayer.value.name || seatDisplayName(selectedSeatIndex.value) })
}
function viewSelectedFriendStats() {
  if (!selectedPlayer.value?.uid) return
  const payload = { uid: selectedPlayer.value.uid, name: selectedPlayer.value.name || seatDisplayName(selectedSeatIndex.value), avatarUrl: selectedPlayer.value.avatarUrl || '' }
  closePlayerCard()
  emit('view-friend-stats', payload)
}
const actionLabel = action => describeAnnouncement(action)?.caption || `${({ exchange_selected: '已选换牌', exchange_complete: '换三张完成', select_suit: '定缺', pass: '过', draw: '摸牌', finished: '本局结束', match_paused: '房主暂停对局', match_resumed: '房主恢复对局', match_ended: '房主结束对局', room_chat: '聊天' })[action.type] || '公开动作'}${action.suit ? { w: '万', t: '筒', s: '条' }[action.suit] : ''}${action.tile ? ` ${tileLabel(action.tile)}` : ''}`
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
  --felt-hi: #247855;
  --felt-mid: #124C37;
  --felt-lo: #08271C;
  --rail-outer: #321A12;
  --rail-inner: #543121;
  --brass: rgba(235, 192, 114, .46);
  --brass-soft: rgba(235, 192, 114, .18);
  --lantern-glow: rgba(255, 190, 98, .16);
  --compass-ink: rgba(242, 206, 134, .16);
  --pill-bg: rgba(11, 47, 35, .82);
  --center-bg: rgba(10, 44, 33, .84);
  position: relative;
  width: 100%;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  box-sizing: border-box;
  padding: max(8px, env(safe-area-inset-top)) max(12px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(12px, env(safe-area-inset-left));
  background:
    radial-gradient(ellipse 66% 54% at 50% 44%, rgba(72, 174, 126, .36), transparent 70%),
    radial-gradient(ellipse at 50% 44%, var(--felt-hi), var(--felt-mid) 68%, var(--felt-lo) 100%);
  box-shadow:
    inset 0 0 0 5px var(--rail-outer),
    inset 0 0 0 7px var(--rail-inner),
    inset 0 0 0 8px var(--brass),
    inset 0 0 56px rgba(3, 18, 13, .66);
  color: #F5EBD5;
  font-family: 'PingFang SC', 'Microsoft YaHei', sans-serif;
  font-size: 12px;
  user-select: none;
  transition: background .35s ease, box-shadow .35s ease;
}
.landscape-table.theme-bamboo {
  --felt-hi: #348765;
  --felt-mid: #1C5E46;
  --felt-lo: #0E3829;
  --rail-outer: #4D3F1E;
  --rail-inner: #796535;
  --brass: rgba(226, 212, 146, .52);
  --brass-soft: rgba(226, 212, 146, .22);
  --lantern-glow: rgba(215, 248, 194, .16);
  --compass-ink: rgba(228, 240, 204, .18);
  background:
    radial-gradient(ellipse 70% 58% at 50% 42%, rgba(124, 204, 158, .3), transparent 72%),
    radial-gradient(ellipse at 50% 44%, var(--felt-hi), var(--felt-mid) 68%, var(--felt-lo) 100%);
}
.landscape-table.theme-porcelain {
  --felt-hi: #1D5A7A;
  --felt-mid: #103A55;
  --felt-lo: #082135;
  --rail-outer: #111D33;
  --rail-inner: #24385A;
  --brass: rgba(164, 210, 244, .44);
  --brass-soft: rgba(164, 210, 244, .18);
  --lantern-glow: rgba(134, 204, 255, .16);
  --compass-ink: rgba(196, 228, 252, .16);
  --pill-bg: rgba(12, 34, 56, .84);
  --center-bg: rgba(10, 31, 51, .86);
  background:
    radial-gradient(ellipse 68% 54% at 50% 44%, rgba(74, 162, 214, .32), transparent 70%),
    radial-gradient(ellipse at 50% 44%, var(--felt-hi), var(--felt-mid) 68%, var(--felt-lo) 100%);
}
.table-ambient {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  background:
    radial-gradient(circle 280px at 8% 8%, var(--lantern-glow), transparent 72%),
    radial-gradient(circle 280px at 92% 8%, var(--lantern-glow), transparent 72%),
    radial-gradient(ellipse 46% 32% at 50% 98%, rgba(0, 0, 0, .32), transparent 75%);
}
.table-weave {
  position: absolute;
  inset: 8px;
  pointer-events: none;
  z-index: 0;
  opacity: .55;
  background-image:
    repeating-linear-gradient(45deg, rgba(255, 255, 255, .022) 0 1px, transparent 1px 6px),
    repeating-linear-gradient(-45deg, rgba(0, 0, 0, .032) 0 1px, transparent 1px 6px);
}
.table-felt-rim {
  position: absolute;
  inset: 12px;
  border: 1px solid var(--brass-soft);
  border-radius: 14px;
  pointer-events: none;
  z-index: 1;
}
.table-corner {
  position: absolute;
  width: 22px;
  height: 22px;
  border-color: var(--brass);
  border-style: solid;
  border-width: 0;
  opacity: .85;
}
.table-corner::after {
  content: '';
  position: absolute;
  width: 10px;
  height: 10px;
  border: 1px solid var(--brass-soft);
}
.table-corner.tl { top: 4px; left: 4px; border-top-width: 2px; border-left-width: 2px; border-top-left-radius: 6px; }
.table-corner.tl::after { top: 4px; left: 4px; }
.table-corner.tr { top: 4px; right: 4px; border-top-width: 2px; border-right-width: 2px; border-top-right-radius: 6px; }
.table-corner.tr::after { top: 4px; right: 4px; }
.table-corner.bl { bottom: 4px; left: 4px; border-bottom-width: 2px; border-left-width: 2px; border-bottom-left-radius: 6px; }
.table-corner.bl::after { bottom: 4px; left: 4px; }
.table-corner.br { bottom: 4px; right: 4px; border-bottom-width: 2px; border-right-width: 2px; border-bottom-right-radius: 6px; }
.table-corner.br::after { bottom: 4px; right: 4px; }

.table-compass {
  position: absolute;
  left: 50%;
  top: 44%;
  width: 240px;
  height: 240px;
  transform: translate(-50%, -50%);
  pointer-events: none;
  z-index: 1;
}
.compass-ring-outer {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1.5px solid var(--compass-ink);
  box-shadow: inset 0 0 0 6px transparent, inset 0 0 0 7px var(--brass-soft);
}
.compass-ring-inner {
  position: absolute;
  inset: 24px;
  border-radius: 50%;
  border: 1px dashed var(--compass-ink);
}
.compass-dir {
  position: absolute;
  font-size: 11px;
  font-weight: 800;
  color: var(--compass-ink);
  letter-spacing: 1px;
}
.compass-dir.dir-n { top: 8px; left: 50%; transform: translateX(-50%); }
.compass-dir.dir-s { bottom: 8px; left: 50%; transform: translateX(-50%); }
.compass-dir.dir-w { left: 10px; top: 50%; transform: translateY(-50%); }
.compass-dir.dir-e { right: 10px; top: 50%; transform: translateY(-50%); }
.compass-mark {
  position: absolute;
  left: 50%;
  bottom: 34px;
  transform: translateX(-50%);
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 3px;
  color: var(--compass-ink);
  white-space: nowrap;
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
  border: 1px solid var(--brass);
  background: var(--pill-bg);
  color: #FAF6EE;
  box-shadow: 0 4px 12px rgba(4, 22, 16, .28), inset 0 1px 0 rgba(255, 248, 230, .14);
}
.table-tools-right .history-toggle.active,
.table-tools-right .chat-toggle.active,
.table-tools-right .invite-toggle.active {
  background: rgba(231, 184, 107, .22);
  border-color: #E7B86B;
  color: #F9DC9C;
}
.table-tools-right .chat-toggle { position: relative; overflow: visible; }
.unread-badge {
  position: absolute;
  top: -5px;
  right: -4px;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 999px;
  background: #D94E43;
  color: #FFF8F5;
  font-size: 9px;
  font-weight: 900;
  line-height: 15px;
  text-align: center;
  box-shadow: 0 2px 6px rgba(0, 0, 0, .4);
}
.seat-caption.clickable { cursor: pointer; }
.seat-caption.clickable:active { transform: scale(.96); border-color: rgba(242, 203, 122, .85); }
.seat-chat-bubble {
  position: absolute;
  z-index: 7;
  max-width: 168px;
  padding: 5px 10px;
  border-radius: 12px;
  border: 1px solid rgba(244, 205, 126, .68);
  background: rgba(12, 50, 37, .94);
  color: #FFF6E2;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.35;
  word-break: break-word;
  pointer-events: none;
  box-shadow: 0 8px 20px rgba(3, 18, 13, .46);
  animation: pop-badge .24s cubic-bezier(.16, 1, .3, 1) both;
}
.bubble-top { top: calc(100% + 4px); left: 50%; transform: translateX(-50%); }
.bubble-bottom { bottom: calc(100% + 6px); left: 0; }
.bubble-left { top: -32px; left: 0; }
.bubble-right { top: -32px; right: 0; }

.chat-drawer {
  position: absolute;
  z-index: 9;
  top: 44px;
  right: max(10px, env(safe-area-inset-right));
  bottom: 92px;
  width: min(268px, 46vw);
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px;
  border-radius: 16px;
  border: 1px solid rgba(235, 192, 114, .48);
  background: rgba(9, 41, 30, .95);
  -webkit-backdrop-filter: blur(16px) saturate(1.2);
  backdrop-filter: blur(16px) saturate(1.2);
  box-shadow: 0 18px 40px rgba(3, 18, 13, .56), inset 0 1px 0 rgba(255, 248, 230, .14);
  animation: pop-panel .22s cubic-bezier(.16, 1, .3, 1) both;
}
.drawer-head, .modal-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.drawer-title, .modal-title { display: block; color: #F5D68E; font-size: 13px; font-weight: 800; }
.modal-sub { display: block; margin-top: 2px; color: #C4D7CA; font-size: 10px; line-height: 1.35; }
.drawer-close {
  min-width: 28px;
  min-height: 28px;
  height: 28px;
  width: 28px;
  padding: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, .1);
  border: 1px solid rgba(245, 235, 213, .22);
  color: #F5EBD5;
  font-size: 15px;
  line-height: 26px;
}
.chat-list { flex: 1; min-height: 60px; padding-right: 2px; }
.chat-row { margin-bottom: 6px; padding: 5px 8px; border-radius: 10px; background: rgba(255, 255, 255, .07); }
.chat-row.mine { background: rgba(235, 192, 114, .18); border: 1px solid rgba(235, 192, 114, .32); }
.chat-sender { display: block; font-size: 10px; color: #D7C294; font-weight: 700; margin-bottom: 2px; }
.chat-text { display: block; font-size: 11px; color: #FFF8EC; line-height: 1.4; word-break: break-word; }
.chat-empty, .modal-empty { display: block; padding: 14px 6px; text-align: center; color: #A6C0AE; font-size: 11px; line-height: 1.5; }
.modal-empty.error { color: #FFB3A8; }
.quick-phrases { display: flex; flex-wrap: wrap; gap: 4px; max-height: 58px; overflow-y: auto; }
.phrase-chip, .mention-chip {
  min-height: 24px;
  min-width: 0;
  height: auto;
  padding: 4px 8px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  background: rgba(245, 235, 213, .12);
  border: 1px solid rgba(235, 192, 114, .34);
  color: #F5EBD5;
}
.chat-composer { display: flex; align-items: center; gap: 5px; }
.chat-input {
  flex: 1;
  min-width: 0;
  height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid rgba(235, 192, 114, .38);
  background: rgba(6, 28, 20, .88);
  color: #FAF6EE;
  font-size: 11px;
}
.chat-input:focus {
  border-color: #F5D68E;
  background: rgba(8, 34, 24, .96);
  box-shadow: 0 0 0 2px rgba(245, 214, 142, .22);
}
.chat-send {
  min-width: 44px;
  min-height: 30px;
  height: 30px;
  padding: 0 10px;
  border-radius: 999px;
  background: linear-gradient(155deg, #F3CA7A, #D79F4B);
  color: #13392A;
  border: 0;
  font-size: 11px;
  font-weight: 800;
}

.modal-backdrop {
  position: absolute;
  z-index: 11;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(5, 24, 17, .64);
  -webkit-backdrop-filter: blur(5px);
  backdrop-filter: blur(5px);
  animation: fade-in .18s ease-out both;
}
.table-modal {
  display: flex;
  flex-direction: column;
  gap: 10px;
  width: min(360px, 84vw);
  max-height: 84vh;
  padding: 15px 17px;
  border-radius: 20px;
  border: 1px solid rgba(235, 192, 114, .52);
  background: rgba(11, 44, 32, .96);
  -webkit-backdrop-filter: blur(18px) saturate(1.2);
  backdrop-filter: blur(18px) saturate(1.2);
  color: #FAF6EE;
  box-shadow: 0 20px 44px rgba(0, 0, 0, .54), inset 0 1px 0 rgba(255, 248, 230, .14);
  animation: pop-panel .22s cubic-bezier(.16, 1, .3, 1) both;
}
.player-card-identity { display: flex; align-items: center; gap: 10px; min-width: 0; }
.player-card-avatar {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: linear-gradient(155deg, #F7EBD2, #E2CE9F);
  color: #124B39;
  font-size: 18px;
  font-weight: 900;
}
.player-card-avatar.sm { width: 36px; height: 36px; font-size: 15px; }
.player-card-meta { min-width: 0; }
.player-tags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.player-tag { padding: 1px 7px; border-radius: 999px; background: rgba(255, 255, 255, .12); color: #DCEADF; font-size: 10px; font-weight: 700; }
.player-tag.gold { background: rgba(244, 205, 126, .24); color: #F9DC9C; }
.player-tag.jade { background: rgba(64, 180, 128, .28); color: #B8F2D2; }
.player-stat-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; padding: 8px 6px; border-radius: 12px; background: rgba(6, 29, 21, .72); border: 1px solid rgba(245, 235, 213, .1); }
.player-stat-cell { display: flex; flex-direction: column; align-items: center; gap: 2px; }
.player-stat-val { color: #F5D68E; font-size: 13px; font-weight: 900; font-variant-numeric: tabular-nums; }
.player-stat-lbl { color: #C4D7CA; font-size: 10px; }
.player-subhead { display: block; color: #D7C294; font-size: 10px; font-weight: 800; margin-bottom: 4px; }
.player-recent-chats { padding: 7px 10px; border-radius: 10px; background: rgba(255, 255, 255, .06); }
.player-chat-line { display: block; color: #F5EBD5; font-size: 11px; line-height: 1.4; margin-top: 2px; }
.player-friend-bar { display: flex; align-items: center; }
.friend-action-btn {
  width: 100%;
  min-height: 34px;
  height: 34px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 800;
  background: rgba(34, 122, 86, .88);
  border: 1px solid rgba(164, 224, 190, .42);
  color: #FFF8EC;
}
.friend-action-btn.gold { background: linear-gradient(155deg, #F3CA7A, #D79F4B); color: #13392A; border-color: rgba(255, 245, 215, .5); }
.friend-pending-tag { display: block; width: 100%; padding: 7px 10px; text-align: center; border-radius: 999px; background: rgba(255, 255, 255, .08); color: #D7C294; font-size: 11px; font-weight: 700; }
.player-quick-row { display: flex; flex-wrap: wrap; gap: 5px; }

.invite-code-strip { display: flex; align-items: center; justify-content: space-between; padding: 7px 10px; border-radius: 12px; background: rgba(6, 29, 21, .72); border: 1px solid rgba(235, 192, 114, .28); }
.invite-code-label { color: #BFD4C5; font-size: 11px; }
.invite-code-val { color: #F4CF81; font-size: 13px; font-weight: 900; letter-spacing: 1px; margin-left: 4px; }
.invite-friend-list { max-height: 150px; }
.invite-friend-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 2px; border-bottom: 1px solid rgba(245, 235, 213, .1); }
.invite-friend-info { display: flex; align-items: center; gap: 8px; min-width: 0; }
.invite-friend-copy { min-width: 0; }
.invite-friend-name { display: block; font-size: 12px; font-weight: 800; color: #FAF6EE; }
.invite-friend-sub { display: block; font-size: 10px; color: #C4D7CA; }
.modal-mini-btn { min-height: 28px; min-width: 48px; height: 28px; padding: 0 10px; font-size: 11px; border-radius: 999px; background: rgba(255, 255, 255, .12); border: 1px solid rgba(235, 192, 114, .42); color: #F5EBD5; }
.modal-mini-btn.primary { background: linear-gradient(155deg, #F3CA7A, #D79F4B); color: #13392A; border: 0; font-weight: 800; }
.invite-pill { padding: 3px 9px; border-radius: 999px; font-size: 10px; font-weight: 700; }
.invite-pill.muted { background: rgba(255, 255, 255, .1); color: #A6C0AE; }
.invite-pill.sent { background: rgba(64, 180, 128, .22); color: #B8F2D2; }

.friend-stats-modal { width: min(410px, 88vw); }
.friend-stats-scroll { max-height: 54vh; }
.friend-extra-line { display: flex; justify-content: space-between; gap: 6px; margin: 8px 0 10px; color: #BFD4C5; font-size: 10px; font-variant-numeric: tabular-nums; }
.friend-game-row { margin-bottom: 7px; padding: 8px 10px; border-radius: 10px; background: rgba(255, 255, 255, .06); border: 1px solid rgba(245, 235, 213, .1); }
.friend-game-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px; }
.friend-game-meta { color: #A6C0AE; font-size: 10px; }
.friend-game-score { color: #8DE0B4; font-size: 12px; font-weight: 900; font-variant-numeric: tabular-nums; }
.friend-game-score.neg { color: #FFABA0; }
.friend-game-seats { display: flex; flex-wrap: wrap; gap: 4px; }
.friend-seat-chip { padding: 2px 6px; border-radius: 6px; background: rgba(6, 28, 20, .7); color: #DCEADF; font-size: 10px; }
.friend-seat-chip.self { background: rgba(244, 205, 126, .22); color: #F9DC9C; font-weight: 800; }
.table-tools-right .sound-toggle.muted {
  background: rgba(24, 34, 30, .72);
  border-color: rgba(245, 235, 213, .2);
  color: rgba(245, 235, 213, .55);
}
.table-tools-right .theme-toggle {
  border-color: var(--brass);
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
  border: 1px solid rgba(245, 235, 213, .20);
  background: rgba(10, 42, 31, .76);
  -webkit-backdrop-filter: blur(8px) saturate(1.15);
  backdrop-filter: blur(8px) saturate(1.15);
  box-shadow: 0 4px 12px rgba(4, 22, 16, .26), inset 0 1px 0 rgba(255, 248, 230, .14);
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
  background: var(--center-bg);
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
  border: 1px solid var(--brass);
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
  .seat-chat-bubble, .chat-drawer, .modal-backdrop, .table-modal,
  .paused-overlay, .paused-card, .settlement-overlay { animation: none; }
  button, .hand-tile, .seat-caption, .center-status, .legal-action::before { transition: none; }
}

@media (max-height: 380px) {
  .table-center { top: 54px; bottom: 124px; }
  .table-compass { width: 184px; height: 184px; }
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
