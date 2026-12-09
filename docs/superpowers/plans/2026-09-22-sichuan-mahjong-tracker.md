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
- Settlement follows the user-approved unlimited-fan bloody-battle rules: `baseScore × 2^(totalFan-1)`, no fan cap, plus independent kong and draw settlements.
- Fan, multiplier, and score calculations use arbitrary-precision integers and are persisted as decimal strings; four final score deltas must sum to zero.
- Winning-hand fan categories, roots, kong events, call transfers, flower-pig, and ready-hand draw settlement are derived from recorded facts by the server; clients cannot submit transfer amounts or score lines.
- Local recommendations are advisory and expose the factors behind their ranking.
- Never store API keys in client code, ordinary database fields, or Git.

---

## File Map

- `package.json`: Vitest commands and development dependencies.
- `src/manifest.json`, `src/pages.json`, `src/App.vue`, `src/main.js`: uni-app bootstrap and navigation.
- `src/domain/mahjong/tiles.js`: canonical tile identifiers and count validation.
- `src/domain/mahjong/hand-analysis.js`: meld decomposition, shanten-like distance, and effective draws.
- `src/domain/mahjong/recommender.js`: ranked local discard recommendations.
- `src/domain/mahjong/hand-scoring.js`: winning-hand pattern classification, fan calculation, roots, and maximum ready-hand fan.
- `src/domain/mahjong/scoring.js`: arbitrary-precision bloody-battle, kong, and wall-draw settlement calculations and balance checks.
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
- Create: `src/domain/mahjong/hand-scoring.js`
- Create: `src/domain/mahjong/scoring.js`
- Create: `tests/domain/hand-scoring.test.js`
- Create: `tests/domain/scoring.test.js`

**Interfaces:**
- Produces: `classifyWinningHand({ hand, melds, winContext }): PatternResult`, `calculateMaxReadyFan({ hand, melds, missingSuit, options }): { tile, pattern, totalFan } | null`, `calculateSettlement({ players, events, baseScore, heavenlyExcludesAddOns }): SettlementResult`, `assertBalanced(lines): true`.
- `PatternResult` contains `basePattern`, `baseFan`, `rootCount`, `addOnFan`, `totalFan`, and `multiplier`, with the multiplier represented as `bigint` internally.
- `SettlementResult.lines` contains `{ playerId, autoScore, finalScore, wins, selfDraws, discards }`; serialized score amounts are decimal strings, and `finalScore` equals automatic score.

- [ ] **Step 1: Write failing scoring and pattern tests**

```js
import { describe, expect, it } from 'vitest'
import { calculateSettlement, assertBalanced } from '../../src/domain/mahjong/scoring.js'
import { classifyWinningHand } from '../../src/domain/mahjong/hand-scoring.js'

describe('scoring', () => {
  const players = ['a','b','c','d']
  it('charges each active opponent at 2^(totalFan-1), without a cap', () => {
    const result = calculateSettlement({ players, baseScore: 6n,
      events: [{ type:'self_draw', winnerId:'a', totalFan:8, activePlayerIds:players }] })
    expect(result.lines.find(x => x.playerId === 'a').autoScore).toBe('2304')
    expect(result.lines.find(x => x.playerId === 'b').autoScore).toBe('-768')
    expect(assertBalanced(result.lines)).toBe(true)
  })
  it('adds roots and win-event fan to a single mutually exclusive base pattern', () => {
    const result = classifyWinningHand({
      hand:['1w','1w','1w','1w','2w','2w','2w','2w','3w','3w','4w','4w','5w','5w'],
      melds:[], winContext:{ winEvent:'kong_flower' }
    })
    expect(result.basePattern).toBe('pure_seven_pairs')
    expect(result.baseFan).toBe(5)
    expect(result.rootCount).toBe(2)
    expect(result.totalFan).toBe(8)
    expect(result.multiplier).toBe(128n)
  })
  it('computes unlimited fan with arbitrary precision', () => {
    const result = calculateSettlement({ players, baseScore:6n,
      events:[{type:'self_draw',winnerId:'a',totalFan:80,activePlayerIds:players}] })
    expect(result.lines.find(x => x.playerId === 'a').autoScore).toBe((3n * 6n * (2n ** 79n)).toString())
  })
  it('uses automatic scores as final scores', () => {
    const result = calculateSettlement({ players, baseScore:1n, events:[] })
    expect(result.lines.every(line => line.finalScore === line.autoScore)).toBe(true)
  })
})
```

Add table-driven `hand-scoring.test.js` cases asserting the nine exact base-pattern fan values in the user-approved rule table, including precedence (`清对=4`, `清七对=5`, never their constituents added again). Add cases that verify two distinct quads in a 清七对 hand produce 2 roots, 杠上花 adds one fan, and the configured 天胡/地胡 option either retains or excludes roots and kong-event fan. Add settlement cases for point-kong, concealed-kong, added-kong, 杠上炮 call transfer, rob-kong single-payer behavior, multiple simultaneous discard winners, and draw settlement where a flower-pig player owes both flower-pig and no-ready obligations. For ready-hand draw settlement, assert that the selected payment uses the highest legal completion fan, not the first found completion. In every case assert the total of all four score lines is exactly zero.

- [ ] **Step 2: Verify failure**

Run: `npm test -- --run tests/domain/hand-scoring.test.js tests/domain/scoring.test.js`

Expected: FAIL because the scoring and pattern modules do not exist.

- [ ] **Step 3: Implement scoring events**

Implement `hand-scoring.js` with tests for the user's mutually exclusive base-pattern table: 平胡=1, 对对胡=2, 清一色=3, 暗七对=3, 清对=4, 将对=4, 清七对=5, 天胡=6, 地胡=6. The explicit combination categories replace their constituent base patterns; add 1 fan for each distinct four-of-a-kind root and add one fan each for 杠上花、杠上炮、抢杠胡. Respect the locked per-game option that excludes roots and kong-event fan for 天胡/地胡. Evaluate all legal winning completions to calculate the maximum ready-hand fan at wall exhaustion, including root and applicable event categories.

Implement `scoring.js` with `BigInt` arithmetic and decimal-string output/storage. For every win, compute `points = BigInt(baseScore) * (2n ** BigInt(totalFan - 1))`; self-draw charges every still-active non-winner, discard-win charges the discarder, multi-win evaluates each winner separately, and rob-kong charges the kong actor. Derive kong transfers from kong kind and action participants (point kong: one base unit from the discarder; concealed/added kong: one base unit from each other active player); never accept client-authored signed transfers. On 杠上炮, transfer the triggering kong's already-created kong amount to the winner, in addition to the independent win score. At wall exhaustion, calculate flower-pig and ready-hand obligations separately so flower-pig players incur both. Validate action sequence, player activity, legal hand completion, nonnegative fan, player identities, exact zero-sum balance, and serialization of arbitrarily large integers.

- [ ] **Step 4: Run tests**

Run: `npm test -- --run tests/domain/hand-scoring.test.js tests/domain/scoring.test.js`

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/domain/mahjong/hand-scoring.js src/domain/mahjong/scoring.js tests/domain/hand-scoring.test.js tests/domain/scoring.test.js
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
    expect(required).toEqual(expect.arrayContaining(['auto_score','final_score','total_fan','multiplier']))
  })
  it('stores unbounded amounts as decimal strings', () => {
    expect(schema('mahjong_settlements').properties.auto_score.bsonType).toBe('string')
    expect(schema('mahjong_settlements').properties.multiplier.bsonType).toBe('string')
  })
})
```

- [ ] **Step 2: Verify missing-schema failure**

Run: `npm test -- --run tests/database/schema.test.js`

Expected: FAIL because schema files do not exist.

- [ ] **Step 3: Create schemas and indexes**

Every owned document has `owner_id` defaulting to `auth.uid`, `created_at`, and `updated_at`. Apply `read` permissions for the owner or a game participant and deny direct complex writes for games, rounds, actions, hands, settlements, and stats. Persist `auto_score`, `final_score`, `multiplier`, and potentially large `total_fan` fields as decimal strings so no score cap is introduced by BSON numeric limits. Add fields for base pattern, roots, add-on fan, kong type/source, active player ids, winner hand, melds, missing suit, ready status, and draw-settlement breakdown. Add unique compound indexes for `(round_id, sequence)`, `(round_id, player_id)`, and `(game_id, player_id)`; index `owner_id`, `game_id`, `round_id`, `status`, and `created_at` where queried.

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
- Create: `uniCloud-aliyun/cloudfunctions/mahjong-game/hand-scoring.js`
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
    for (const _id of ['a','b','c','d']) await db.insert('mahjong_players', {_id, owner_id:'u1'})
    const service = createGameService({ db, uid:'u1' })
    const game = await service.createGame({ playerIds:['a','b','c','d'], gameMode:'bloody_battle', baseScore:'6', heavenlyExcludesAddOns:false })
    const round = await service.startRound({ gameId:game._id, dealerPlayerId:'a', missingSuits:{a:'s',b:'w',c:'s',d:'t'} })
    await service.recordAction({roundId:round._id, playerId:'a', actionType:'win', expectedVersion:0,
      tiles:['1w','2w','3w','4w','5w','6w','7w','8w','9w','1t','2t','3t','4t','5t'],
      scoreEvent:{type:'self_draw',winnerId:'a',activePlayerIds:['a','b','c','d'],winningHand:['1w','2w','3w','4w','5w','6w','7w','8w','9w','1t','2t','3t','4t','5t'],melds:[],declarations:{}}})
    const preview = await service.previewSettlement({roundId:round._id})
    expect(preview.lines.map(line => line.autoScore)).toEqual(['18','-6','-6','-6'])
    const result = await service.confirmSettlement({ roundId:round._id, requestId:'r1' })
    expect(result.status).toBe('settled')
    await expect(service.confirmSettlement({ roundId:round._id, requestId:'r2' }))
      .rejects.toMatchObject({ code:'ROUND_ALREADY_SETTLED' })
  })
})
```

- [ ] **Step 2: Verify failure**

Run: `npm test -- --run tests/cloud/mahjong-game.test.js`

Expected: FAIL because the cloud service and memory adapter are missing.

- [ ] **Step 3: Implement the adapter, validation, commands, and transaction boundary**

Create `tests/helpers/memory-db.js` with insert, find, update, and `transaction(callback)` that rolls back a cloned state on rejection. Implement exported `createGameService({ db, uid })` for unit tests; default-export the uniCloud object methods by binding the real database and authenticated uid. Validate ownership, four unique seats, action sequence/version, 13/14-tile hand limits, missing-suit rule, no-chi rule, active/eliminated player state, round state, and request idempotency. Persist factual score-event metadata (winning hand/melds, kong kind and actor/source, active player snapshot, ready state, and action context) but reject client-supplied fan totals, transfer amounts, or score lines. Preview and confirm must read non-undone actions and independently derive patterns, roots, event fan, kong payments/call transfers, and wall-draw flower-pig/ready-hand payments using the game's base score and locked heavenly/earthly option. Return exact decimal-string totals and reject any settlement not exactly zero-sum. Update stats from the calculated lines in the same settlement transaction.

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
  await api.createGame({ playerIds:['a','b','c','d'], baseScore:'6', heavenlyExcludesAddOns:false })
  expect(cloud.createGame).toHaveBeenCalledWith(expect.objectContaining({ gameMode:'bloody_battle' }))
})
```

- [ ] **Step 2: Verify failure**

Run: `npm test -- --run tests/features/game-api.test.js`

Expected: FAIL because `makeGameApi` is missing.

- [ ] **Step 3: Implement auth guard, player picker, and game form**

Use `uni-id-pages` for phone login and route unauthenticated users to its login page. `player-repository.js` performs owner-scoped JQL reads and creates. The game form requires four different players, a positive integer base score, and the user's heavenly/earthly add-on option; it always sends `gameMode: 'bloody_battle'`. On success navigate to `/pages/table/index?gameId=<id>`.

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

Render four seats, a 27-tile picker, current hand, missing-suit selector, visible discard counts, action buttons for draw/discard/pong/kong/win, undo, and the top three recommendation rows. Do not offer an eat action. Capture winning hand plus exposed melds for each win, and record kong kind, actor, source player, and triggering action. Mark each winner out of subsequent claims while continuing the round until three winners or wall exhaustion. Disable recording for invalid hand sizes. Preserve failed actions in `pendingActions`, show a retry button, and update the local snapshot only after cloud confirmation.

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
- Create: `src/features/games/components/score-summary.vue`
- Modify: `src/pages.json`
- Create: `tests/features/settlement-store.test.js`

**Interfaces:**
- Produces: `createSettlementStore(api)` with `preview(roundId)` and `confirm()`.
- Consumes: cloud `previewSettlement`/`confirmSettlement` server-calculated results.

- [ ] **Step 1: Write failing settlement-store tests**

```js
import { expect, it, vi } from 'vitest'
import { createSettlementStore } from '../../src/features/games/settlement-store.js'

it('confirms server-calculated scores without submitting score lines', async () => {
  const api = {
    previewSettlement: vi.fn().mockResolvedValue({lines:[
      {playerId:'a',autoScore:'18',finalScore:'18'},
      {playerId:'b',autoScore:'-6',finalScore:'-6'},
      {playerId:'c',autoScore:'-6',finalScore:'-6'},
      {playerId:'d',autoScore:'-6',finalScore:'-6'}
    ]}),
    confirmSettlement: vi.fn().mockResolvedValue({status:'settled'})
  }
  const store = createSettlementStore(api)
  await store.preview('r1')
  await store.confirm()
  expect(api.confirmSettlement).toHaveBeenCalledWith({roundId:'r1',requestId:expect.any(String)})
})
```

- [ ] **Step 2: Verify failure**

Run: `npm test -- --run tests/features/settlement-store.test.js`

Expected: FAIL because the store is missing.

- [ ] **Step 3: Implement read-only preview and one-time confirmation**

Display server-calculated automatic and final score (identical) for all four players. Show the running total; confirmation stays disabled until it equals zero. Scores are read-only. Generate one `requestId` when the page opens and reuse it on retries. Confirmation sends only `roundId` and `requestId`, never score lines. After success replace the form with a locked result and navigate to statistics only on user action.

- [ ] **Step 4: Run settlement tests**

Run: `npm test -- --run tests/features/settlement-store.test.js tests/domain/scoring.test.js tests/cloud/mahjong-game.test.js`

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add src/pages/games/settlement.vue src/features/games src/pages.json tests/features/settlement-store.test.js
git commit -m "feat: add read-only round settlement"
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

`README.md` must describe HBuilderX import, uniCloud environment association, database schema upload, uni-id-pages setup, cloud object upload, H5 run, and WeChat Developer Tools run. `docs/testing/manual-acceptance.md` must list the nine acceptance scenarios from the design spec with checkboxes and exact expected results. `.gitignore` must exclude `node_modules/`, `.hbuilderx/`, `.superpowers/`, local environment files, and mini-program build output.

- [ ] **Step 4: Run manual acceptance in HBuilderX**

Create four players, create a bloody-battle game, enter a 14-tile hand with missing suit, verify three ranked recommendations, record and undo an action, exercise self-draw, discard-win, multi-win, each kong type, 杠上炮 transfer, rob-kong, and wall-exhaustion花猪/大叫 scenarios, review the server-calculated unlimited-fan zero-sum settlement without editing scores, confirm updated statistics, open history detail, and verify the AI button says `AI 推荐接口尚未配置`. Repeat launch on H5 and WeChat Mini Program.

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
# 清爽牌桌绿 UI 实施计划

> 按已确认的 UI 视觉设计在当前会话逐步执行。每项先补充可验证的 UI 合同测试，再更新页面，并运行专项及完整测试。

**目标：** 将现有 uni-app 功能原型统一为清爽牌桌绿视觉，同时保留全部业务流程和交互。

**方案：** 在 `src/App.vue` 提供共享色彩/排版 tokens 和全局基础控件样式；逐个页面沿用局部布局类并统一成卡片、层级、状态的视觉语言。用轻量 Vitest 检查全局主题 tokens 与页面主题挂接，不引入新依赖。

**技术栈：** uni-app Vue 3、普通 CSS、自有 Vitest。

## 全局约束

- 视觉方向为清爽牌桌绿：淡暖灰绿背景、深竹绿主色、暖白内容/牌面，少量朱红强调。
- 不改变现有计分、状态管理、云端接口或按钮行为。
- 所有提示状态均保留文字，不以颜色单独传达信息。
- 不增加依赖，不删除既有功能入口。

---

### 任务 1：全局色彩与基础视觉合同

**文件：** 修改 `src/App.vue`；新增 `tests/ui/theme-contract.test.js`。

- [x] 测试先断言全局样式包含确认的背景、主色、卡片和正文 token，初次运行因 tokens 尚不存在而失败。
- [x] 在 `App.vue` 定义主题 CSS 自定义属性及页面默认背景/文字颜色。
- [x] 运行主题合同测试及现有完整测试。

### 任务 2：牌桌与牌局页面

**文件：** 修改 `src/pages/table/index.vue`、`src/pages/games/index.vue`；扩展 UI 合同测试。

- [x] 测试断言牌桌页面仍有主屏容器、手牌区域、动作区，牌局页仍含创建及历史区。
- [x] 调整卡片、手牌牌面、动作网格、表单和历史项的层级与间距，突出当前玩家和主要操作。
- [x] 运行专项测试与 Vue SFC 编译检查。

### 任务 3：详情、结算、统计与个人页面

**文件：** 修改 `src/pages/games/detail.vue`、`src/pages/games/settlement.vue`、`src/pages/stats/index.vue`、`src/pages/profile/index.vue`；扩展 UI 合同测试。

- [x] 测试检查这四页均保持主题挂接和内容容器。
- [x] 结算突出总分/正负分且只读；详情/统计/个人页统一指标卡片、列表和状态提示。
- [x] 运行专项测试与 Vue SFC 编译检查。

### 任务 4：全局验收

**文件：** 无新增文件。

- [x] 运行 `npm test -- --run`。
- [x] 编译所有页面 Vue 单文件组件。
- [x] 运行 `git diff --check`，人工检查所有业务入口仍在、修改仅限 UI 展示。
