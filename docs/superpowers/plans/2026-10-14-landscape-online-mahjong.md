# 横屏四人联机川麻 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用支付宝云完成四位真人各一台手机的血战到底联机对战，并让联机、人机共用横屏照片牌桌和四川方言公开动作播报。

**Architecture:** 新建独立的 `mahjong-room` 权威云对象，私有牌墙与四家手牌只存服务端，按登录 UID 裁剪座位视图。客户端轮询版本化快照并提交幂等动作；横屏牌桌组件只消费经裁剪的视图和公开事件，人机局通过适配器接入。

**Tech Stack:** uni-app Vue 3、Vitest、uniCloud 支付宝云、HBuilderX Android App；沿用现有 CJS 云对象、内存数据库测试器及不封顶计分代码。

## Global Constraints

- 部署目标仅为 `uniCloud-alipay/`；`uniCloud-aliyun/` 是旧目录。
- 四位已登录真人各占一座，房主建房，三人凭房间码加入；首版无人机补位、陌生人匹配、聊天或观战。
- 每个出牌、自摸/杠选择及碰杠胡响应阶段由服务端给 10 秒；超时合法自动出牌或自动“过”。
- 人机出牌前约 2 秒停顿；联机真人动作不人为停顿。
- 只播报出牌牌名与公开的碰、杠、胡；不播报他人暗牌。音频不阻塞出牌，提供静音和字幕。
- 血战到底、定缺、不能吃、不封顶计分、一炮多响按已确认规则；三家胡或牌墙摸尽结束。
- 不删除旧手动记牌数据；入口改为联机对战。上线前必须在四台安卓手机及真实支付宝云测试空间验收。
- 现有工作树有大量用户改动。每次提交只暂存本任务明确列出的文件，不清理或覆盖其他改动。

## File map and interfaces

| Unit | Files | Responsibility |
| --- | --- | --- |
| Room rules | `uniCloud-alipay/cloudfunctions/mahjong-room/engine.js`, `tiles.js`, `hand-scoring.js`, `scoring.js`, `tests/cloud/mahjong-room-engine.test.js` | 108 张牌、定缺、轮流摸打、响应仲裁、结束与计分事件；纯函数，不读数据库 |
| Room persistence | `uniCloud-alipay/cloudfunctions/mahjong-room/index.obj.js`, `auth.js`, `tests/cloud/mahjong-room.test.js` | UID 验证、建房入座、原子动作、截止时间推进、视图裁剪与幂等 |
| Schema | `uniCloud-alipay/database/mahjong_rooms.schema.json`, `mahjong_room_events.schema.json`, `mahjong_room_members.schema.json`, 对应 `.index.json` | 客户端对私有文档全部无直接读写权限 |
| Client adapter | `src/features/rooms/room-api.js`, `room-session.js`, `tests/features/room-session.test.js` | 云对象调用、轮询、重连、事件序号去重 |
| Pages | `src/pages/table/index.vue`, `src/pages/games/index.vue`, `src/pages/rooms/lobby.vue`, `src/pages/rooms/match.vue`, `src/pages.json` | 用联机入口替换手动记牌入口，建房/入房/准备/对局 |
| Shared view | `src/components/MahjongLandscapeTable.vue`, `src/features/games/landscape.js`, `src/features/games/tile-assets.js` | 横屏牌桌、牌图、座位/字幕/操作区与方向恢复 |
| Media | `src/static/tiles/*.png`, `src/static/voice/sichuan/*.mp3`, `src/features/games/announcer.js` | 27 张牌面和牌背、四川方言短音频、静音和失败降级 |
| Bot playback | `src/domain/mahjong/bot-game.js`, `src/pages/games/bot-match.vue`, `tests/domain/bot-game.test.js` | 电脑动作逐步推进，出牌前 2 秒展示 |

`engine.js` 最终导出 `createRound({ seatUids, baseScore, random })`、`legalActions(state, uid)`、`applyAction(state, uid, action, now)`、`advanceTimeouts(state, now)`、`viewFor(state, uid)`；动作函数返回不可变的 `{ state, events }`，事件含严格递增 `sequence`。`room-api.js` 暴露 `createRoom`、`joinRoom`、`ready`、`start`、`snapshot`、`submit`；动作参数仅含 `roomCode`、`actionId`、`expectedVersion` 和操作意图。

## Task 1: 固定规则契约与权威引擎基础

**Files:** Create `uniCloud-alipay/cloudfunctions/mahjong-room/engine.js`, `tests/cloud/mahjong-room-engine.test.js`; inspect `src/domain/mahjong/bot-game.js`, `uniCloud-alipay/cloudfunctions/mahjong-game/scoring.js`, `hand-scoring.js`.

**Interfaces:** This task produces `createRound`, `viewFor`, and `legalActions` for the initial `select_suit` phase. Task 2 adds `applyAction` and the remaining `legalActions` phases; Task 3 adds `advanceTimeouts`. Tile IDs remain `1w`–`9w`, `1t`–`9t`, `1s`–`9s`; four copies each.

- [ ] **Step 1: Write failing tests** for 108 tiles, 13/13/13/14 initial hands, four unique UIDs, deterministic shuffle via injected random, own-hand-only views, and invalid seat/action rejection. Example assertion:

  ```js
  const round = createRound({ seatUids: ['a','b','c','d'], baseScore: 6, random: () => 0.5 })
  expect(round.wall.length + round.players.reduce((n, p) => n + p.hand.length, 0)).toBe(108)
  expect(viewFor(round, 'a').players.find(p => p.uid === 'b').hand).toBeUndefined()
  ```

- [ ] **Step 2: Run** `npx vitest run tests/cloud/mahjong-room-engine.test.js`; expected FAIL because the new engine module is absent.
- [ ] **Step 3: Implement** state creation, stable shuffle, initial legal-action calculation and seat-specific projection. Keep `state.wall` and `players[].hand` inside the engine only; projection must build fresh objects rather than spread private player objects. Example privacy boundary:

  ```js
  const publicSeat = p => ({ uid: p.uid, handCount: p.hand.length, melds: p.melds, won: p.won })
  const viewFor = (state, uid) => ({
    version: state.version, phase: state.phase, deadlineAt: state.deadlineAt,
    players: state.players.map(p => p.uid === uid ? { ...publicSeat(p), hand: [...p.hand] } : publicSeat(p)),
    lastEventSequence: state.lastEventSequence,
  })
  ```

- [ ] **Step 4: Run** the focused test; expected PASS. Compare fixed seeds with the existing human/bot game's initial 108-tile invariant.
- [ ] **Step 5: Commit** only the new engine and focused test (`feat: establish authoritative mahjong round state`).

## Task 2: 出牌、碰杠胡及血战结算

**Files:** Modify `uniCloud-alipay/cloudfunctions/mahjong-room/engine.js`; create `tiles.js`, `hand-scoring.js`, `scoring.js` in that same cloud-object directory from the current `mahjong-game` versions using a deterministic sync script `scripts/sync-room-rules.mjs`; modify `tests/cloud/mahjong-room-engine.test.js`; add `tests/cloud/mahjong-room-scoring-parity.test.js`.

**Interfaces:** `applyAction(state, uid, { type, tile?, suit? }, now)` returns `{ state, events }`; it never accepts a client-supplied hand, fan or score. `events` uses `{ sequence, type, actorUid, tile?, at }` plus server-only scoring data not sent in a public view.

- [ ] **Step 1: Write failing tests** for obligatory missing-suit discard, wrong player's turn, unavailable tile, self-draw, point win, pung, three kong types, robbed kong, multi-winner discard, third winner finish, wall draw and balanced unlimited scores. Use existing hand-scoring fixture hands rather than inventing new scoring expectations. Example:

  ```js
  expect(() => applyAction(round, 'b', { type: 'discard', tile: '1w' }, 1000))
    .toThrowError(/NOT_YOUR_TURN/)
  expect(settlement.lines.reduce((n, line) => n + BigInt(line.finalScore), 0n)).toBe(0n)
  ```

- [ ] **Step 2: Run** `npx vitest run tests/cloud/mahjong-room-engine.test.js tests/cloud/mahjong-room-scoring-parity.test.js`; expected FAIL on missing transitions.
- [ ] **Step 3: Implement** one transition per action with an explicit phase table (`select_suit`, `discard`, `self_action`, `claim`, `finished`). Reuse existing cloud `tiles.js`/`hand-scoring.js`/`scoring.js` through mechanically synchronized local copies, with a parity test comparing exports and outcomes. Resolve all legal claim responses together: all wins first, then permitted kong/pung by seat priority, then next draw. Append settlement events and call the existing unlimited scoring function; serialize BigInt scores as decimal strings.
- [ ] **Step 4: Run** focused tests plus `npx vitest run tests/domain/bot-game.test.js tests/domain/scoring.test.js`; expected PASS without changing existing rule outcomes.
- [ ] **Step 5: Commit** only engine, synced rules/script and tests (`feat: apply server-authoritative blood-battle rules`).

## Task 3: 十秒截止时间与事件幂等契约

**Files:** Modify `engine.js`, `tests/cloud/mahjong-room-engine.test.js`.

**Interfaces:** `advanceTimeouts(state, now)` repeatedly resolves expired phases and returns `{ state, events }`; `chooseTimeoutDiscard(player)` chooses a legal missing-suit tile first, otherwise the first tile under a documented suit/rank sort. Every decision phase stores `deadlineAt = now + 10000`.

- [ ] **Step 1: Write failing fake-clock tests** at 9,999 ms and 10,000 ms for discard, self-action and claim; assert auto-discard legality, auto-pass, repeated calls being no-ops, and a late human action losing to the timeout. Example:

  ```js
  expect(advanceTimeouts(state, state.deadlineAt - 1).events).toHaveLength(0)
  expect(advanceTimeouts(state, state.deadlineAt).events[0].type).toBe('discard')
  ```

- [ ] **Step 2: Run** the focused engine tests; expected FAIL on timeout cases.
- [ ] **Step 3: Implement** deadlines only in state transitions; `advanceTimeouts` must process the earliest due stage inside a bounded loop, advance `now` through already-expired phases, and never choose “胡” automatically. Claim responses finalize when all eligible players respond or their deadline arrives. Use a deterministic tile sort, not an online AI recommender.
- [ ] **Step 4: Run** focused tests; expected PASS including multi-claim ordering.
- [ ] **Step 5: Commit** engine/test files only (`feat: enforce ten-second server decisions`).

## Task 4: 支付宝云房间、鉴权与私牌隔离

**Files:** Create `uniCloud-alipay/cloudfunctions/mahjong-room/index.obj.js`, `auth.js`, `uniCloud-alipay/database/mahjong_rooms.schema.json`, `mahjong_rooms.index.json`, `mahjong_room_events.schema.json`, `mahjong_room_events.index.json`, `mahjong_room_members.schema.json`, `mahjong_room_members.index.json`, `tests/cloud/mahjong-room.test.js`; inspect `tests/helpers/memory-db.js` and the existing `mahjong-game` cloud object.

**Interfaces:** Factory `createRoomService({ db, uid, now, random })` exports `createRoom({ baseScore })`, `joinRoom({ roomCode })`, `setReady({ roomCode, ready })`, `startRoom({ roomCode })`, `snapshot({ roomCode, sinceSequence? })`, `submit({ roomCode, actionId, expectedVersion, action })`. Public cloud methods call the factory only after Uni-ID token validation and invite-revocation check, never trust a supplied UID.

- [ ] **Step 1: Write failing service tests** using `createMemoryDb()` and four UIDs for create/join/readiness; reject fifth seat, nonmember snapshot, cross-seat submit, malformed code, stale version and duplicate `actionId`. Assert private hand/closed wall values are absent from every opponent response and from public event documents. Example:

  ```js
  const a = createRoomService({ db, uid: 'a', now: () => 1000, random: () => 0.5 })
  const room = await a.createRoom({ baseScore: 6 })
  await expect(createRoomService({ db, uid: 'outsider' }).snapshot({ roomCode: room.code }))
    .rejects.toMatchObject({ code: 'NOT_IN_ROOM' })
  ```

- [ ] **Step 2: Run** `npx vitest run tests/cloud/mahjong-room.test.js`; expected FAIL before the new object exists.
- [ ] **Step 3: Implement** cryptographically random short room codes; store the entire authoritative state in `mahjong_rooms` with direct collection permissions `read/create/update/delete: false`, and public action sequence separately in `mahjong_room_events` with the same direct-deny policy. Add member records keyed by room+UID for reconnect lookup. In each `db.transaction`, load room, advance elapsed timeouts, validate UID/seat/version/action ID, run engine transition, atomically save version/state/events, then return `viewFor`. Reject expired/revoked auth in `_before`. Do not log private hands or tokens. Add per-UID create/join/submit rate limits in the cloud object or persisted counters, with deterministic tests.
- [ ] **Step 4: Run** focused tests plus `npm run check:cloud`; expected PASS and no secret/config regression.
- [ ] **Step 5: Commit** only new cloud object, schemas and tests (`feat: add secure four-seat Alipay Cloud rooms`).

## Task 5: 手机房间会话与断线恢复

**Files:** Create `src/features/rooms/room-api.js`, `room-session.js`, `tests/features/room-session.test.js`.

**Interfaces:** `makeRoomApi(cloudObject)` mirrors service methods; `createRoomSession({ api, storage, clock, scheduler })` exposes `connect(code)`, `submit(action)`, `stop()`, `state`, `events`. It stores only the current room code and last public sequence, never an opponent hand or server deck.

- [ ] **Step 1: Write failing tests** with fake scheduler/API for one-second active polling, version and event deduplication, reconnect after missed events, exponential offline backoff, stop-on-leave, and concurrent submit suppression. Example:

  ```js
  await session.connect('AB12CD')
  expect(session.state.roomCode).toBe('AB12CD')
  await expect(session.submit({ type: 'discard', tile: '3s' })).resolves.toBeDefined()
  expect(new Set(session.events.map(e => e.sequence)).size).toBe(session.events.length)
  ```

- [ ] **Step 2: Run** `npx vitest run tests/features/room-session.test.js`; expected FAIL on missing modules.
- [ ] **Step 3: Implement** cloud-object wrapper (`uniCloud.importObject('mahjong-room')`) and one poll scheduler per active view. Derive 10-second display countdown from `deadlineAt` and `serverNow`, but never trigger client-owned timeout actions. Keep a pending action until server success; on conflict fetch a fresh snapshot; on auth failure route to login without clearing server seat.
- [ ] **Step 4: Run** session tests and `npm run build:app`; expected PASS.
- [ ] **Step 5: Commit** adapter/session/tests only (`feat: restore multiplayer rooms after reconnect`).

## Task 6: 四人建房、入房与旧入口切换

**Files:** Create `src/pages/rooms/lobby.vue`, `src/pages/rooms/match.vue`; modify `src/pages/table/index.vue`, `src/pages/games/index.vue`, `src/pages.json`; create `tests/ui/room-routes.test.js`.

**Interfaces:** Lobby accepts `roomCode` and shows four seat names/readiness; match consumes `room-session.state` and passes `view`, `events`, `onAction` to the shared table (Task 7). Until Task 7 lands, show a minimal accessible seat/hand/action view so this task is testable by itself.

- [ ] **Step 1: Write failing route/source tests** asserting the tab entry offers “创建房间／加入房间”, no longer asks a single owner to type four names, and `pages.json` registers lobby/match. Add a mocked room-session page test for ready/start and a rejected join code.
- [ ] **Step 2: Run** `npx vitest run tests/ui/room-routes.test.js`; expected FAIL on old manual form.
- [ ] **Step 3: Implement** room entry and navigation. Preserve old `mahjong_*` tables and historical results; do not delete old data or migrations. Lobby should show join failures in plain Chinese and disable start until four seats are ready. Match should show an explicit sync state and only server-confirmed cards/events.
- [ ] **Step 4: Run** route tests and `npm run build:app`; expected PASS with functional four-person text-based fallback UI.
- [ ] **Step 5: Commit** only route/pages/tests (`feat: replace manual table entry with multiplayer lobby`).

## Task 7: 横屏全屏共用牌桌与图片牌面

**Files:** Create `src/components/MahjongLandscapeTable.vue`, `src/features/games/landscape.js`, `tile-assets.js`, `tests/features/landscape.test.js`, `tests/features/tile-assets.test.js`, `src/static/tiles/1w.png` through `9w.png`, `1t.png` through `9t.png`, `1s.png` through `9s.png`, `back.png`; modify `src/pages/rooms/match.vue`, `src/pages/games/bot-match.vue`, `src/pages.json`, and only needed `src/manifest.json` orientation settings.

**Interfaces:** `<MahjongLandscapeTable :view :events :legal-actions :busy @action>` renders A-layout with safe-area bounds. `tileImage(tile)` maps exactly 27 canonical IDs to packaged images and `backImage` to牌背；unknown IDs return an explicit error/fallback label. `enterLandscape()` returns a cleanup function restoring previous orientation/status-bar state.

- [ ] **Step 1: Write failing tests** for all 27 tile IDs and back, legal-action touch targets, correct seat relative placement, navigation cleanup, and missing-image text fallback. Example:

  ```js
  for (const suit of ['w','t','s']) for (let rank = 1; rank <= 9; rank++) {
    expect(tileImage(`${rank}${suit}`)).toMatch(/\/static\/tiles\/.+\.png$/)
  }
  ```

- [ ] **Step 2: Run** focused tests; expected FAIL because table/assets helpers are absent.
- [ ] **Step 3: Build** one consistent photographic tile material/lighting reference using image generation, then produce 27 final face PNGs plus back at equal pixel dimensions. Composite/correct precise face markings if generation distorts suit/rank; human-check a 3×9 contact sheet against canonical tile labels. Implement A-layout: top/opposite, left/right, centered wall/discards, bottom hand, two-layer seat/center alerts, large readable 10-second timer, no persistent event rail. In `landscape.js`, use the supported App runtime orientation API behind capability checks; restore portrait/tab layout on `onUnload`, including error exits. Keep contrast, touch targets and reduced-motion fallback.
- [ ] **Step 4: Run** focused tests and `npm run build:app`; inspect a screenshot at two Android aspect ratios and verify 27 faces by eye. Expected all tests/build PASS and no mislabelled photo.
- [ ] **Step 5: Commit** table/orientation/media/tests only (`feat: render immersive photographic landscape table`).

## Task 8: 四川方言公开动作播报

**Files:** Create `src/features/games/announcer.js`, `tests/features/announcer.test.js`, `src/static/voice/sichuan/{1w..9s,pung,kong,win}.mp3`; modify `MahjongLandscapeTable.vue`, `src/pages/rooms/match.vue`, `src/pages/games/bot-match.vue`.

**Interfaces:** `createAnnouncer({ audio, storage })` exposes `handle(event)`, `setMuted(value)`, `dispose()`; it consumes only `{ sequence, type, tile? }`, never a full server room snapshot. Clip paths are mapped from the same 27 tile IDs plus three action names.

- [ ] **Step 1: Write failing tests** for discard and pung/kong/win mappings, sequence dedup after reconnect, ordered playback, mute persistence, audio failure falling back to subtitle and disposal cancelling pending clips. Example:

  ```js
  announcer.handle({ sequence: 8, type: 'discard', tile: '3s' })
  announcer.handle({ sequence: 8, type: 'discard', tile: '3s' })
  expect(audio.played).toEqual(['/static/voice/sichuan/3s.mp3'])
  ```

- [ ] **Step 2: Run** `npx vitest run tests/features/announcer.test.js`; expected FAIL on missing module.
- [ ] **Step 3: Produce** locally packaged, licensed/authorized Sichuan-dialect recordings for 27 tile names and “碰／杠／胡”; verify pronunciation by listening, without inventing a dialect using system TTS. Implement a sequential, bounded audio queue and shared captions. Failures are swallowed only after surfacing a nonblocking audio status; game commands must not wait for playback.
- [ ] **Step 4: Run** focused tests and `npm run build:app`; on Android confirm sound, silent mode, media interruption and no replay on room reconnect.
- [ ] **Step 5: Commit** announcer/assets/integration/tests only (`feat: announce public moves in Sichuan dialect`).

## Task 9: 人机两秒逐步出牌与共享提示

**Files:** Modify `src/domain/mahjong/bot-game.js`, `src/pages/games/bot-match.vue`, `tests/domain/bot-game.test.js`; create `tests/features/bot-playback.test.js`, `src/features/games/bot-playback.js`.

**Interfaces:** Add `stepBotTurn(source)` that advances one bot operation/event without mutating `source`; `createBotPlayback({ clock, onState, onEvent })` sequences steps with 2,000 ms pre-discard pause and cancellable timers. It feeds `MahjongLandscapeTable` the same public event shape as online rooms.

- [ ] **Step 1: Write failing fake-timer tests** proving no bot discard appears before 2,000 ms, exactly one discard appears after, pung/kong/win alerts are visible once, cancel/restart prevents stale timers, and final score equals the existing immediate `playBotTurns` result for fixed seeds. Example:

  ```js
  playback.start(game)
  clock.advanceBy(1999)
  expect(events.filter(e => e.type === 'discard')).toHaveLength(0)
  clock.advanceBy(1)
  expect(events.filter(e => e.type === 'discard')).toHaveLength(1)
  ```

- [ ] **Step 2: Run** `npx vitest run tests/domain/bot-game.test.js tests/features/bot-playback.test.js`; expected FAIL on missing step API.
- [ ] **Step 3: Extract** one-step bot progression from the current 500-step `playBotTurns` loop, keeping the latter as a compatibility wrapper for existing tests. Drive the page through the cancellable playback controller; emit public discard/pung/kong/win events into the shared view and announcer. Persist each confirmed local step, but avoid duplicate finished-stat writes.
- [ ] **Step 4: Run** focused tests plus `npm run build:app`; expected PASS and matching final results across fixed seeds.
- [ ] **Step 5: Commit** bot files/tests only (`feat: pace bot turns and show shared callouts`).

## Task 10: 云端权限与四机发布验收

**Files:** Modify `docs/deployment/alipay-login.md`, `README.md`; create `docs/testing/online-four-phone-checklist.md`, `tests/smoke/online-room-contract.test.js`.

**Interfaces:** No new runtime API. This task gates release, not a claim that local tests prove real-cloud behavior.

- [ ] **Step 1: Write contract tests** checking new DB schemas deny direct client reads/writes, the room cloud object verifies Uni-ID in `_before`, and no room response contains `wall` or opponents' `hand` keys. Run `npx vitest run tests/smoke/online-room-contract.test.js`; expected FAIL if any privacy boundary is missing.
- [ ] **Step 2: Run full local gate** `npx vitest run`, `npm run build:app`, `npm run check:cloud`; record exact totals and failures. Do not run `npm audit fix --force` as part of this feature.
- [ ] **Step 3: Document deployment** in exact order: back up current支付宝云 schema; upload new room collections/indexes; upload `mahjong-room` cloud object and its common dependencies; bind the same service space; rebuild/install Android App. Keep legacy collections untouched.
- [ ] **Step 4: Manually verify** on four different logged-in Android devices in a test space: four seats, duplicate code rejection, simultaneous claims, 10-second timeout, multi-win settlement, app kill/reopen recovery, offline/online transitions, 27 photo labels, dialect audio, mute and orientation restoration. If unavailable, leave this item unchecked and explicitly report that production readiness is unverified.
- [ ] **Step 5: Commit** only docs/contract tests (`docs: add four-phone Alipay Cloud release gate`).

## Plan self-check

- Spec coverage: Task 1–4 cover authority, rules, privacy, concurrency and timeout; Task 5–6 cover four-device flow/recovery and old-entry replacement without deleting history; Task 7–9 cover approved A-layout, photo tiles, dialect voice and bot pacing; Task 10 covers deployment and physical-device validation.
- No online AI, P2P transport, bot seats in online rooms, chat or spectator mode are added.
- Every cloud-facing stage uses authenticated UID, and no test-only in-memory success is treated as true支付宝云 verification.
