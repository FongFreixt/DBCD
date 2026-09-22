# Sichuan Mahjong Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a phone-login uni-app mini program that records four-player Sichuan bloody-battle games, recommends discards locally, settles rounds, and reports player win statistics.

**Architecture:** The client is a feature-first uni-app application. Pure domain modules implement tile validation, recommendation, and scoring so they can be tested with Vitest; JQL handles authorized reads, while the `mahjong-game` cloud object owns transactional writes and the `mahjong-ai` cloud object exposes a stable disabled-service response.

**Tech Stack:** HBuilderX, uni-app (Vue 3), uniCloud, JQL, uni-id-pages, JavaScript ES modules, Vitest.

## Global Constraints

- Primary target is WeChat Mini Program; H5 must remain compatible.
- Login uses `uni-id-pages` mobile phone authentication.
- Initial game mode is `bloody_battle`; `bloody_river` is schema-only and not selectable.
- Online AI model calls are excluded; `mahjong-ai.recommend(context)` returns `AI_NOT_CONFIGURED`.
- Complex writes go through cloud objects; ordinary authorized reads use JQL.
- A round settlement can be confirmed once, and four final score deltas must sum to zero.
- Local recommendations are advisory and expose the factors behind their ranking.
- Never store API keys in client code, ordinary database fields, or Git.

---

## File Map

- `package.json`: Vitest commands and development dependencies.
- `src/manifest.json`, `src/pages.json`, `src/App.vue`, `src/main.js`: uni-app bootstrap and navigation.
- `src/domain/mahjong/tiles.js`: canonical tile identifiers and count validation.
- `src/domain/mahjong/hand-analysis.js`: meld decomposition, shanten-like distance, and effective draws.
- `src/domain/mahjong/recommender.js`: ranked local discard recommendations.
- `src/domain/mahjong/scoring.js`: bloody-battle settlement calculations and balance checks.
- `src/features/auth/`: phone-login integration and authenticated-user guard.
- `src/features/players/`: player repository and player picker.
- `src/features/games/`: create game, table, action recording, settlement, history, and API adapter.
- `src/features/stats/`: JQL statistics queries and dashboard.
- `src/features/settings/`: defaults and AI capability display.
- `uniCloud-aliyun/database/`: collection schemas, indexes, and JQL permissions.
- `uniCloud-aliyun/cloudfunctions/mahjong-game/`: validated transactional game commands.
- `uniCloud-aliyun/cloudfunctions/mahjong-ai/`: stable disabled AI contract.
- `tests/`: domain, cloud-object, repository, and smoke tests mirroring production features.

---

### Task 1: Bootstrap the uni-app Shell and Test Harness

**Files:**
- Create: `package.json`
- Create: `src/main.js`
- Create: `src/App.vue`
- Create: `src/manifest.json`
- Create: `src/pages.json`
- Create: `src/pages/table/index.vue`
- Create: `src/pages/games/index.vue`
- Create: `src/pages/stats/index.vue`
- Create: `src/pages/profile/index.vue`
- Create: `tests/smoke/project-structure.test.js`

**Interfaces:**
- Produces: four tab-bar routes `/pages/table/index`, `/pages/games/index`, `/pages/stats/index`, `/pages/profile/index`.

- [ ] **Step 1: Write the failing structure test**

```js
// tests/smoke/project-structure.test.js
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'

describe('uni-app shell', () => {
  it('declares the four primary tab pages', () => {
    const pages = JSON.parse(fs.readFileSync('src/pages.json', 'utf8'))
    expect(pages.tabBar.list.map(item => item.pagePath)).toEqual([
      'pages/table/index', 'pages/games/index',
      'pages/stats/index', 'pages/profile/index'
    ])
  })
})
```

- [ ] **Step 2: Run the test and verify the missing-project failure**

Run: `npm test -- --run tests/smoke/project-structure.test.js`

Expected: FAIL because `src/pages.json` does not exist.

- [ ] **Step 3: Create the shell and test configuration**

Create `package.json` with `"type": "module"`, `"test": "vitest"`, and `"vitest": "^3.2.4"`. Create `src/pages.json` with the four routes in the tested order, green selected tab color `#218653`, and Chinese tab labels `牌桌`, `牌局`, `统计`, `我的`. Each page renders a unique heading. `src/main.js` exports `createApp()` using Vue 3 `createSSRApp`, and `src/App.vue` applies the shared page background.

- [ ] **Step 4: Run the shell test**

Run: `npm install` then `npm test -- --run tests/smoke/project-structure.test.js`

Expected: one passing test.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json src tests/smoke/project-structure.test.js
git commit -m "feat: bootstrap uni-app shell"
```

### Task 2: Implement Tile Representation and Hand Validation

**Files:**
- Create: `src/domain/mahjong/tiles.js`
- Create: `tests/domain/tiles.test.js`

**Interfaces:**
- Produces: `TILE_IDS: string[]`, `parseTile(id): { suit, rank }`, `countTiles(tiles): Map<string, number>`, `validateHand(tiles, expectedSize?): { valid, errors }`.

- [ ] **Step 1: Write failing tile tests**

```js
import { describe, expect, it } from 'vitest'
import { TILE_IDS, parseTile, validateHand } from '../../src/domain/mahjong/tiles.js'

describe('tiles', () => {
  it('defines 27 suited Sichuan tiles', () => expect(TILE_IDS).toHaveLength(27))
  it('parses 7t', () => expect(parseTile('7t')).toEqual({ suit: 't', rank: 7 }))
  it('rejects five identical tiles', () => {
    expect(validateHand(['1w','1w','1w','1w','1w']).valid).toBe(false)
  })
})
```

- [ ] **Step 2: Verify the tests fail**

Run: `npm test -- --run tests/domain/tiles.test.js`

Expected: FAIL because the module is missing.

- [ ] **Step 3: Implement canonical tiles and validation**

Use suits `w` (万), `t` (筒), and `s` (条), each with ranks 1–9. `parseTile` rejects identifiers outside `/^[1-9][wts]$/`. `validateHand` returns errors for unknown identifiers, more than four copies, or a size different from `expectedSize` when supplied.

- [ ] **Step 4: Run tests**

Run: `npm test -- --run tests/domain/tiles.test.js`

Expected: three passing tests.

- [ ] **Step 5: Commit**

```bash
git add src/domain/mahjong/tiles.js tests/domain/tiles.test.js
git commit -m "feat: add Sichuan tile validation"
```

### Task 3: Implement Hand Analysis and Effective Draws

**Files:**
- Create: `src/domain/mahjong/hand-analysis.js`
- Create: `tests/domain/hand-analysis.test.js`

**Interfaces:**
- Consumes: `TILE_IDS`, `countTiles` from Task 2.
- Produces: `analyzeHand(tiles, meldCount = 0): { distance, melds, pairs, partials }`, `effectiveDraws(tiles, visibleCounts, meldCount = 0): Array<{ tile, remaining, nextDistance }>`.

- [ ] **Step 1: Write failing analysis tests**

```js
import { describe, expect, it } from 'vitest'
import { analyzeHand, effectiveDraws } from '../../src/domain/mahjong/hand-analysis.js'

describe('hand analysis', () => {
  it('recognizes a completed standard hand', () => {
    const hand = ['1w','2w','3w','4w','5w','6w','7w','8w','9w','2t','2t','2t','5s','5s']
    expect(analyzeHand(hand).distance).toBe(-1)
  })
  it('reports remaining effective tiles', () => {
    const hand = ['1w','2w','3w','4w','5w','6w','7w','8w','9w','2t','2t','5s','5s']
    const draws = effectiveDraws(hand, new Map([['2t', 3]]))
    expect(draws.find(item => item.tile === '2t')?.remaining).toBe(1)
  })
})
```

- [ ] **Step 2: Verify failure**

Run: `npm test -- --run tests/domain/hand-analysis.test.js`

Expected: FAIL because analysis exports do not exist.

- [ ] **Step 3: Implement recursive decomposition**

Represent a hand as three nine-element count arrays. Recursively try triplets, sequences, pairs, and partial sequences; memoize by counts plus remaining meld slots. Define `distance` as the minimum tile improvements required for four melds and one pair, with a complete 14-tile hand returning `-1`. `effectiveDraws` tries every tile that has fewer than four visible copies and keeps draws whose distance improves.

- [ ] **Step 4: Run domain tests**

Run: `npm test -- --run tests/domain/hand-analysis.test.js tests/domain/tiles.test.js`

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/domain/mahjong/hand-analysis.js tests/domain/hand-analysis.test.js
git commit -m "feat: analyze hands and effective draws"
```

### Task 4: Implement the Local Advanced Recommender

**Files:**
- Create: `src/domain/mahjong/recommender.js`
- Create: `tests/domain/recommender.test.js`

**Interfaces:**
- Consumes: `analyzeHand`, `effectiveDraws`, `countTiles`.
- Produces: `recommendDiscards(context): Array<{ tile, score, distance, effectiveCount, remainingCount, risk, reasons }>` where context contains `hand`, `missingSuit`, `visibleTiles`, `opponentMissingSuits`, and `turn`.

- [ ] **Step 1: Write failing recommendation tests**

```js
import { describe, expect, it } from 'vitest'
import { recommendDiscards } from '../../src/domain/mahjong/recommender.js'

describe('recommendDiscards', () => {
  it('discards the missing suit before other suits', () => {
    const result = recommendDiscards({
      hand: ['1w','2w','3w','4w','5w','6w','7w','8w','9w','4s','5s','6s','8t','9t'],
      missingSuit: 't', visibleTiles: [], opponentMissingSuits: ['w','s','w'], turn: 2
    })
    expect(result[0].tile.endsWith('t')).toBe(true)
    expect(result).toHaveLength(3)
    expect(result[0].reasons.length).toBeGreaterThan(0)
  })
})
```

- [ ] **Step 2: Verify failure**

Run: `npm test -- --run tests/domain/recommender.test.js`

Expected: FAIL because `recommendDiscards` is missing.

- [ ] **Step 3: Implement deterministic scoring**

For each unique tile, remove one copy and calculate: missing-suit bonus `+1000`, each lower distance `+120`, each effective tile kind `+12`, each estimated remaining effective copy `+3`, protected meld penalty `-25`, isolated terminal bonus `+8`, and risk penalty from `0` to `40` based on turn and opponents that have not declared that suit missing. Sort by score descending, then tile identifier ascending, and return exactly the best three candidates with Chinese reasons.

- [ ] **Step 4: Run tests**

Run: `npm test -- --run tests/domain/recommender.test.js tests/domain/hand-analysis.test.js`

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/domain/mahjong/recommender.js tests/domain/recommender.test.js
git commit -m "feat: add advanced discard recommendations"
```

### Task 5: Implement Bloody-Battle Scoring and Balance Validation

**Files:**
- Create: `src/domain/mahjong/scoring.js`
- Create: `tests/domain/scoring.test.js`

**Interfaces:**
- Produces: `calculateSettlement({ players, events, baseScore, maxFan }): ScoreLine[]`, `applyAdjustments(lines, adjustments): ScoreLine[]`, `assertBalanced(lines): true`.
- `ScoreLine` is `{ playerId, autoScore, adjustment, finalScore, wins, selfDraws, discards }`.

- [ ] **Step 1: Write failing scoring tests**

```js
import { describe, expect, it } from 'vitest'
import { calculateSettlement, applyAdjustments, assertBalanced } from '../../src/domain/mahjong/scoring.js'

describe('scoring', () => {
  const players = ['a','b','c','d']
  it('charges all active opponents for self draw', () => {
    const lines = calculateSettlement({ players, baseScore: 1, maxFan: 4,
      events: [{ type:'self_draw', winnerId:'a', fan:2, activePlayerIds:players }] })
    expect(lines.find(x => x.playerId === 'a').autoScore).toBe(12)
    expect(assertBalanced(lines)).toBe(true)
  })
  it('rejects unbalanced manual adjustments', () => {
    const lines = calculateSettlement({ players, baseScore:1, maxFan:4, events:[] })
    expect(() => assertBalanced(applyAdjustments(lines, { a: 1 }))).toThrow('SCORE_NOT_BALANCED')
  })
})
```

- [ ] **Step 2: Verify failure**

Run: `npm test -- --run tests/domain/scoring.test.js`

Expected: FAIL because scoring exports do not exist.

- [ ] **Step 3: Implement scoring events**

Use `points = baseScore * 2 ** min(fan, maxFan)`. For `self_draw`, every active opponent pays `points`; for `discard_win`, `loserId` pays the winner `points`; for `kong`, apply the explicit signed transfers included in the event. Keep every intermediate integer and throw named errors for unknown players, negative fan, duplicate winners, or an unbalanced final result.

- [ ] **Step 4: Run tests**

Run: `npm test -- --run tests/domain/scoring.test.js`

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/domain/mahjong/scoring.js tests/domain/scoring.test.js
git commit -m "feat: add bloody-battle settlement engine"
```

### Task 6: Define uniCloud Collections, Indexes, and Permissions

**Files:**
- Create: `uniCloud-aliyun/database/mahjong_players.schema.json`
- Create: `uniCloud-aliyun/database/mahjong_games.schema.json`
- Create: `uniCloud-aliyun/database/mahjong_game_players.schema.json`
- Create: `uniCloud-aliyun/database/mahjong_rounds.schema.json`
- Create: `uniCloud-aliyun/database/mahjong_actions.schema.json`
- Create: `uniCloud-aliyun/database/mahjong_hands.schema.json`
- Create: `uniCloud-aliyun/database/mahjong_settlements.schema.json`
- Create: `uniCloud-aliyun/database/mahjong_player_stats.schema.json`
- Create: `uniCloud-aliyun/database/mahjong_recommendations.schema.json`
- Create: `uniCloud-aliyun/database/mahjong_settings.schema.json`
- Create: `tests/database/schema.test.js`

**Interfaces:**
- Produces: collections and exact field names consumed by Tasks 7–12.

- [ ] **Step 1: Write schema contract tests**

```js
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'

const schema = name => JSON.parse(fs.readFileSync(`uniCloud-aliyun/database/${name}.schema.json`, 'utf8'))
describe('database schemas', () => {
  it('restricts games to bloody battle in the first release', () => {
    expect(schema('mahjong_games').properties.game_mode.enum).toEqual(['bloody_battle'])
  })
  it('requires settlement score components', () => {
    const required = schema('mahjong_settlements').required
    expect(required).toEqual(expect.arrayContaining(['auto_score','adjustment','final_score']))
  })
})
```

- [ ] **Step 2: Verify missing-schema failure**

Run: `npm test -- --run tests/database/schema.test.js`

Expected: FAIL because schema files do not exist.

- [ ] **Step 3: Create schemas and indexes**

Every owned document has `owner_id` defaulting to `auth.uid`, `created_at`, and `updated_at`. Apply `read` permissions for the owner or a game participant and deny direct complex writes for games, rounds, actions, hands, settlements, and stats. Add unique compound indexes for `(round_id, sequence)`, `(round_id, player_id)`, and `(game_id, player_id)`; index `owner_id`, `game_id`, `round_id`, `status`, and `created_at` where queried.

- [ ] **Step 4: Run schema tests**

Run: `npm test -- --run tests/database/schema.test.js`

Expected: all schema contract tests pass.

- [ ] **Step 5: Commit**

```bash
git add uniCloud-aliyun/database tests/database/schema.test.js
git commit -m "feat: define mahjong cloud database"
```

### Task 7: Build the Transactional `mahjong-game` Cloud Object

**Files:**
- Create: `uniCloud-aliyun/cloudfunctions/mahjong-game/index.obj.js`
- Create: `uniCloud-aliyun/cloudfunctions/mahjong-game/package.json`
- Create: `uniCloud-aliyun/cloudfunctions/mahjong-game/validators.js`
- Create: `uniCloud-aliyun/cloudfunctions/mahjong-game/stats.js`
- Create: `tests/cloud/mahjong-game.test.js`

**Interfaces:**
- Produces: `createGame(input)`, `startRound(input)`, `recordAction(input)`, `undoLastAction(input)`, `previewSettlement(input)`, `confirmSettlement(input)`.
- Every method returns `{ ok: true, data }` or throws `{ code, message }` through the cloud-object error mechanism.

- [ ] **Step 1: Write cloud-object behavior tests with an in-memory database adapter**

```js
import { describe, expect, it } from 'vitest'
import { createGameService } from '../../uniCloud-aliyun/cloudfunctions/mahjong-game/index.obj.js'
import { createMemoryDb } from '../helpers/memory-db.js'

describe('mahjong-game', () => {
  it('requires exactly four unique players', async () => {
    const service = createGameService({ db: createMemoryDb(), uid: 'u1' })
    await expect(service.createGame({ playerIds:['a','b','c'], gameMode:'bloody_battle' }))
      .rejects.toMatchObject({ code:'FOUR_PLAYERS_REQUIRED' })
  })
  it('confirms a balanced settlement once', async () => {
    const db = createMemoryDb()
    const service = createGameService({ db, uid:'u1' })
    const game = await service.createGame({ playerIds:['a','b','c','d'], gameMode:'bloody_battle', baseScore:1, maxFan:4 })
    const round = await service.startRound({ gameId:game._id, dealerPlayerId:'a', missingSuits:{a:'t',b:'w',c:'s',d:'t'} })
    const result = await service.confirmSettlement({ roundId:round._id, requestId:'r1', lines:[
      {playerId:'a',autoScore:3,adjustment:0,finalScore:3}, {playerId:'b',autoScore:-1,adjustment:0,finalScore:-1},
      {playerId:'c',autoScore:-1,adjustment:0,finalScore:-1}, {playerId:'d',autoScore:-1,adjustment:0,finalScore:-1}
    ]})
    expect(result.status).toBe('settled')
    await expect(service.confirmSettlement({ roundId:round._id, requestId:'r2', lines:[] }))
      .rejects.toMatchObject({ code:'ROUND_ALREADY_SETTLED' })
  })
})
```

- [ ] **Step 2: Verify failure**

Run: `npm test -- --run tests/cloud/mahjong-game.test.js`

Expected: FAIL because the cloud service and memory adapter are missing.

- [ ] **Step 3: Implement the adapter, validation, commands, and transaction boundary**

Create `tests/helpers/memory-db.js` with insert, find, update, and `transaction(callback)` that rolls back a cloned state on rejection. Implement exported `createGameService({ db, uid })` for unit tests; default-export the uniCloud object methods by binding the real database and authenticated uid. Validate ownership, four unique seats, action sequence/version, 13/14-tile hand limits, round state, request idempotency, and zero-sum settlement. Update stats in the same settlement transaction.

- [ ] **Step 4: Run cloud and domain tests**

Run: `npm test -- --run tests/cloud/mahjong-game.test.js tests/domain/scoring.test.js`

Expected: all tests pass, including rollback and duplicate-confirm cases.

- [ ] **Step 5: Commit**

```bash
git add uniCloud-aliyun/cloudfunctions/mahjong-game tests/cloud tests/helpers
git commit -m "feat: add transactional game cloud object"
```

### Task 8: Add Phone Authentication, Player Profiles, and Game Creation UI

**Files:**
- Create: `src/features/auth/require-auth.js`
- Create: `src/features/players/player-repository.js`
- Create: `src/features/players/player-picker.vue`
- Create: `src/features/games/game-api.js`
- Create: `src/pages/games/create.vue`
- Modify: `src/pages.json`
- Modify: `src/pages/games/index.vue`
- Create: `tests/features/game-api.test.js`

**Interfaces:**
- Produces: `gameApi.createGame(input)`, `playerRepository.list()`, `playerRepository.create(input)`, `requireAuth()`.
- Consumes: `uniCloud.importObject('mahjong-game')` and uni-id store/session.

- [ ] **Step 1: Write failing adapter tests**

```js
import { describe, expect, it, vi } from 'vitest'
import { makeGameApi } from '../../src/features/games/game-api.js'

it('maps the create form to the cloud contract', async () => {
  const cloud = { createGame: vi.fn().mockResolvedValue({ _id:'g1' }) }
  const api = makeGameApi(cloud)
  await api.createGame({ playerIds:['a','b','c','d'], baseScore:1, maxFan:4 })
  expect(cloud.createGame).toHaveBeenCalledWith(expect.objectContaining({ gameMode:'bloody_battle' }))
})
```

- [ ] **Step 2: Verify failure**

Run: `npm test -- --run tests/features/game-api.test.js`

Expected: FAIL because `makeGameApi` is missing.

- [ ] **Step 3: Implement auth guard, player picker, and game form**

Use `uni-id-pages` for phone login and route unauthenticated users to its login page. `player-repository.js` performs owner-scoped JQL reads and creates. The game form requires four different players, base score greater than zero, and `maxFan` from 1–8; it always sends `gameMode: 'bloody_battle'`. On success navigate to `/pages/table/index?gameId=<id>`.

- [ ] **Step 4: Run tests and HBuilderX compile check**

Run: `npm test -- --run tests/features/game-api.test.js`

Expected: test passes. In HBuilderX, run the project to H5 and verify login redirection and the four-player validation message.

- [ ] **Step 5: Commit**

```bash
git add src/features src/pages/games src/pages.json tests/features/game-api.test.js
git commit -m "feat: add login players and game creation"
```

### Task 9: Build the Table, Hand Entry, Action Log, and Recommendations

**Files:**
- Create: `src/features/games/table-store.js`
- Create: `src/features/games/components/tile-picker.vue`
- Create: `src/features/games/components/player-seats.vue`
- Create: `src/features/games/components/recommendation-panel.vue`
- Modify: `src/pages/table/index.vue`
- Create: `tests/features/table-store.test.js`

**Interfaces:**
- Produces: `createTableStore(api)` with `load`, `setMissingSuit`, `addTile`, `removeTile`, `recordAction`, `undo`, and computed `recommendations`.
- Consumes: `validateHand`, `recommendDiscards`, and Task 8 `gameApi`.

- [ ] **Step 1: Write failing store tests**

```js
import { describe, expect, it, vi } from 'vitest'
import { createTableStore } from '../../src/features/games/table-store.js'

it('keeps a failed action locally for retry', async () => {
  const api = { recordAction: vi.fn().mockRejectedValue({ code:'NETWORK_ERROR' }) }
  const store = createTableStore(api)
  store.state.gameId = 'g1'; store.state.roundId = 'r1'
  await expect(store.recordAction({ type:'discard', tile:'9t' })).rejects.toBeTruthy()
  expect(store.state.pendingActions).toEqual([{ type:'discard', tile:'9t' }])
})
```

- [ ] **Step 2: Verify failure**

Run: `npm test -- --run tests/features/table-store.test.js`

Expected: FAIL because the store is missing.

- [ ] **Step 3: Implement the table-first experience**

Render four seats, a 27-tile picker, current hand, missing-suit selector, visible discard counts, action buttons for draw/discard/pong/kong/win, undo, and the top three recommendation rows. Disable recording for invalid hand sizes. Preserve failed actions in `pendingActions`, show a retry button, and update the local snapshot only after cloud confirmation.

- [ ] **Step 4: Run store and recommender tests**

Run: `npm test -- --run tests/features/table-store.test.js tests/domain/recommender.test.js`

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/features/games src/pages/table/index.vue tests/features/table-store.test.js
git commit -m "feat: build table recording and recommendations"
```

### Task 10: Build Settlement Review and Confirmation

**Files:**
- Create: `src/pages/games/settlement.vue`
- Create: `src/features/games/settlement-store.js`
- Create: `src/features/games/components/score-editor.vue`
- Modify: `src/pages.json`
- Create: `tests/features/settlement-store.test.js`

**Interfaces:**
- Produces: `createSettlementStore(api)` with `preview(roundId)`, `setAdjustment(playerId, value)`, `confirm()`.
- Consumes: `applyAdjustments`, `assertBalanced`, and cloud `previewSettlement`/`confirmSettlement`.

- [ ] **Step 1: Write failing settlement-store tests**

```js
import { expect, it, vi } from 'vitest'
import { createSettlementStore } from '../../src/features/games/settlement-store.js'

it('blocks confirmation until manual changes balance', async () => {
  const api = { confirmSettlement: vi.fn() }
  const store = createSettlementStore(api)
  store.state.lines = [
    {playerId:'a',autoScore:3,adjustment:0,finalScore:3},
    {playerId:'b',autoScore:-1,adjustment:0,finalScore:-1},
    {playerId:'c',autoScore:-1,adjustment:0,finalScore:-1},
    {playerId:'d',autoScore:-1,adjustment:0,finalScore:-1}
  ]
  store.setAdjustment('a', 1)
  await expect(store.confirm()).rejects.toMatchObject({ code:'SCORE_NOT_BALANCED' })
  expect(api.confirmSettlement).not.toHaveBeenCalled()
})
```

- [ ] **Step 2: Verify failure**

Run: `npm test -- --run tests/features/settlement-store.test.js`

Expected: FAIL because the store is missing.

- [ ] **Step 3: Implement preview, editing, and one-time confirmation**

Display automatic score, adjustment input, and final score for all four players. Show the running total; confirmation stays disabled until it equals zero. Generate one `requestId` when the page opens and reuse it on retries. After success replace the form with a locked result and navigate to statistics only on user action.

- [ ] **Step 4: Run settlement tests**

Run: `npm test -- --run tests/features/settlement-store.test.js tests/domain/scoring.test.js tests/cloud/mahjong-game.test.js`

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/pages/games/settlement.vue src/features/games src/pages.json tests/features/settlement-store.test.js
git commit -m "feat: add editable round settlement"
```

### Task 11: Add History and Statistics with JQL

**Files:**
- Create: `src/features/stats/stats-repository.js`
- Create: `src/features/stats/stats-mappers.js`
- Create: `src/features/stats/components/player-summary.vue`
- Create: `src/features/stats/components/recent-trend.vue`
- Modify: `src/pages/stats/index.vue`
- Modify: `src/pages/games/index.vue`
- Create: `src/pages/games/detail.vue`
- Modify: `src/pages.json`
- Create: `tests/features/stats-mappers.test.js`

**Interfaces:**
- Produces: `statsRepository.forCurrentUser()`, `statsRepository.comparePlayers(gameId)`, `mapStats(doc)`, `mapTrend(settlements)`.

- [ ] **Step 1: Write failing mapper tests**

```js
import { expect, it } from 'vitest'
import { mapStats } from '../../src/features/stats/stats-mappers.js'

it('calculates rates without division by zero', () => {
  expect(mapStats({ rounds:0, wins:0, first_places:0, self_draws:0, discards:0, score_total:0 }))
    .toMatchObject({ winRate:0, firstPlaceRate:0, selfDrawRate:0, discardRate:0, averageScore:0 })
})
```

- [ ] **Step 2: Verify failure**

Run: `npm test -- --run tests/features/stats-mappers.test.js`

Expected: FAIL because the mapper is missing.

- [ ] **Step 3: Implement owner-scoped JQL queries and screens**

Query `mahjong_player_stats` for total rounds, wins, first places, self draws, discards, total score, and best streak. Query the last 30 settled rounds for the trend. History lists owned/participating games by newest first; detail joins game players, rounds, actions, and settlements while preserving action sequence order. Render explicit loading, empty, and retry states.

- [ ] **Step 4: Run mapper and schema tests**

Run: `npm test -- --run tests/features/stats-mappers.test.js tests/database/schema.test.js`

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/features/stats src/pages/stats src/pages/games src/pages.json tests/features/stats-mappers.test.js
git commit -m "feat: add game history and player statistics"
```

### Task 12: Add the Disabled AI Contract and Settings Screen

**Files:**
- Create: `uniCloud-aliyun/cloudfunctions/mahjong-ai/index.obj.js`
- Create: `uniCloud-aliyun/cloudfunctions/mahjong-ai/package.json`
- Create: `src/features/settings/ai-capability.js`
- Modify: `src/pages/profile/index.vue`
- Create: `tests/cloud/mahjong-ai.test.js`

**Interfaces:**
- Produces: cloud method `recommend(context)` and client `getAiCapability(): { enabled:false, code:'AI_NOT_CONFIGURED', message }`.

- [ ] **Step 1: Write the failing contract test**

```js
import { expect, it } from 'vitest'
import ai from '../../uniCloud-aliyun/cloudfunctions/mahjong-ai/index.obj.js'

it('returns a stable disabled AI response', async () => {
  await expect(ai.recommend({ hand:['1w'] })).rejects.toMatchObject({
    code:'AI_NOT_CONFIGURED', message:'AI 推荐接口尚未配置'
  })
})
```

- [ ] **Step 2: Verify failure**

Run: `npm test -- --run tests/cloud/mahjong-ai.test.js`

Expected: FAIL because the cloud object is missing.

- [ ] **Step 3: Implement the fixed contract and profile display**

Validate that `context` is an object, then throw `{ code:'AI_NOT_CONFIGURED', message:'AI 推荐接口尚未配置' }`. The profile page displays AI recommendation as disabled and contains no URL, key, secret input, or outbound request. The table AI button calls the capability helper and displays the same Chinese message.

- [ ] **Step 4: Run contract tests**

Run: `npm test -- --run tests/cloud/mahjong-ai.test.js`

Expected: test passes.

- [ ] **Step 5: Commit**

```bash
git add uniCloud-aliyun/cloudfunctions/mahjong-ai src/features/settings src/pages/profile/index.vue tests/cloud/mahjong-ai.test.js
git commit -m "feat: reserve disabled AI recommendation contract"
```

### Task 13: Perform End-to-End Verification and Write Runbook

**Files:**
- Create: `README.md`
- Create: `docs/testing/manual-acceptance.md`
- Create: `tests/smoke/no-secrets.test.js`
- Modify: `.gitignore`

**Interfaces:**
- Consumes all prior tasks.
- Produces documented setup and verified release candidate.

- [ ] **Step 1: Add the secret and route smoke tests**

```js
import { expect, it } from 'vitest'
import fs from 'node:fs'

it('does not contain common committed secret names', () => {
  const files = fs.readdirSync('src', { recursive:true })
    .filter(name => /\.(js|vue|json)$/.test(name))
  const text = files.map(name => fs.readFileSync(`src/${name}`, 'utf8')).join('\n')
  expect(text).not.toMatch(/sk-[A-Za-z0-9_-]{20,}|api[_-]?key\s*[:=]\s*['"][^'"]+/i)
})
```

- [ ] **Step 2: Run the complete automated suite**

Run: `npm test -- --run`

Expected: all domain, cloud, database, feature, and smoke tests pass with exit code 0.

- [ ] **Step 3: Write setup and acceptance instructions**

`README.md` must describe HBuilderX import, uniCloud environment association, database schema upload, uni-id-pages setup, cloud object upload, H5 run, and WeChat Developer Tools run. `docs/testing/manual-acceptance.md` must list the eight acceptance scenarios from the design spec with checkboxes and exact expected results. `.gitignore` must exclude `node_modules/`, `.hbuilderx/`, `.superpowers/`, local environment files, and mini-program build output.

- [ ] **Step 4: Run manual acceptance in HBuilderX**

Create four players, create a bloody-battle game, enter a 14-tile hand with missing suit, verify three ranked recommendations, record and undo an action, settle with balanced manual changes, confirm updated statistics, open history detail, and verify the AI button says `AI 推荐接口尚未配置`. Repeat launch on H5 and WeChat Mini Program.

- [ ] **Step 5: Commit the verified runbook**

```bash
git add README.md docs/testing/manual-acceptance.md tests/smoke/no-secrets.test.js .gitignore
git commit -m "docs: add setup and acceptance runbook"
```

## Completion Gate

- `npm test -- --run` exits successfully.
- H5 and WeChat Mini Program both open the four-tab shell.
- Phone authentication gates all user data.
- Database permissions prevent cross-user reads and direct complex writes.
- Four-player creation, recording, undo, local recommendation, settlement, history, and statistics pass manual acceptance.
- Settlement is zero-sum, transactional, and idempotent.
- AI produces only the stable `AI_NOT_CONFIGURED` response and performs no network call.
- The Git working tree contains no credentials and no unrelated changes.
