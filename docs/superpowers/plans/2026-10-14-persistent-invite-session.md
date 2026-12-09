# Persistent Invite Session Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 邀请码用户关闭、重开 App 或超过两小时后可自动恢复同一账号，主动退出或管理员禁用后不能继续访问云端。

**Architecture:** `mahjong-auth` 为每次邀请码登录创建可撤销设备会话；客户端只持久化随机设备凭据，短期 Uni-ID token 仍用于日常请求。启动时单飞恢复；服务端对旧 token 的每条受保护路径再次检查邀请码启用状态。直接 ClientDB 路径必须在支付宝云验证拒绝行为，不能只凭本地字符串测试上线。

**Tech Stack:** uni-app / Vue 3、uniCloud 阿里云、Uni-ID、JQL Schema、Node.js `crypto`、Vitest。

**Execution status (2026-10-14):** 本地设备会话、云对象、客户端恢复、Schema 权限和部署说明已实现；完整本地回归为 44 个文件 / 310 项测试通过，`npm run build:app` 通过。支付宝云测试空间和安卓真机验收尚未执行，因此 Task 4 的线上权限探针与 Task 5 的设备验收仍未完成。工作树原本有大量未提交改动，未进行阶段性提交，以免把既有改动混入提交。

## Global Constraints

- 以 [已批准设计](../specs/2026-10-14-persistent-invite-session-design.md) 为准；不修改牌局、计分、统计数据模型。
- 手机号验证码登录保持现状，不自动改为永久登录；没有邀请码记录的 uid 沿用既有授权规则。
- 设备凭据不设固定到期日；客户端不得持久化邀请码明文；数据库仅存 SHA-256 秘密摘要。
- 设备会话集合仅云对象可读写；旧 Uni-ID token 在邀请码禁用后下一次联网请求也必须失效。
- 保留工作树中所有既有脏改动。仅提交当前任务确切文件；不得提交邀请码、设备凭据或真实账号数据。
- 每个任务先写失败测试并确认红灯，再做最小实现、确认绿灯、审查改动后提交。构建和云端实测不得被本地单测替代。

---

## File map and contracts

| File | Single responsibility |
| --- | --- |
| `uniCloud-alipay/cloudfunctions/mahjong-auth/lib/device-sessions.js` | 凭据生成、摘要比对、恢复、撤销、限速的纯服务逻辑 |
| `uniCloud-alipay/cloudfunctions/mahjong-auth/lib/invite-access.js` | 对邀请码 uid 的启用状态作统一云端判定，手机号 uid 无记录时放行 |
| `uniCloud-alipay/cloudfunctions/mahjong-auth/index.obj.js` | 持久层适配及 `restoreInviteSession`、`revokeInviteSession` 云对象入口 |
| `uniCloud-alipay/database/mahjong_device_sessions.*.json` | 仅云端访问的集合 Schema 与 `uid` 索引 |
| `src/features/auth/invite-auth.js` | 初次登录时先保存设备凭据再发布登录事件 |
| `src/features/auth/invite-session.js` | 单飞恢复、离线重试、退出与本地状态机 |
| `src/App.vue`、`src/features/auth/session.js`、`src/features/auth/require-auth.js` | 启动门禁与页面鉴权 |
| `uniCloud-alipay/cloudfunctions/mahjong-game/index.obj.js`、各 `mahjong_*.schema.json` | 禁用后的旧 token 访问拦截 |
| `docs/deployment/alipay-login.md` | 部署、禁用/撤销及真机验收 |

共享数据契约：`deviceCredential` 是 `64 位十六进制 selector.64 位十六进制 secret`；客户端存储键为 `mahjong_invite_device_credential`。`restoreInviteSession({ credential })` 成功返回 `{ errCode:0, uid, newToken:{token,tokenExpired}, userInfo, profileInitialized }`。确定性拒绝统一返回 `INVITE_SESSION_INVALID`；网络错误由 SDK 抛出，不清本地凭据。

### Task 1: Device-session storage and pure service

**Files:**
- Create: `uniCloud-alipay/cloudfunctions/mahjong-auth/lib/device-sessions.js`
- Create: `uniCloud-alipay/database/mahjong_device_sessions.schema.json`
- Create: `uniCloud-alipay/database/mahjong_device_sessions.index.json`
- Create: `tests/cloud/device-sessions.test.js`
- Modify: `uniCloud-alipay/cloudfunctions/mahjong-auth/index.obj.js`

**Interfaces:** Consumes DB adapter methods `insertDeviceSession(record)`, `findDeviceSession(selector)`, `touchDeviceSession(selector, at)`, `revokeDeviceSession(selector, at)`, `revokeDeviceSessionsByUid(uid, at)`, `incrementInviteAttempt({ipDigest,now,windowMs})`; produces `createDeviceSessions({db, now, randomBytes})` with `issue(uid)`, `verify(credential)`, `revoke(credential)`, `revokeAll(uid)`. `verify` returns `{uid}` or throws `INVITE_SESSION_INVALID`.

- [ ] **Step 1: Write failing tests** in `tests/cloud/device-sessions.test.js`:

```js
import { describe, expect, it, vi } from 'vitest'
import { createDeviceSessions } from '../../uniCloud-alipay/cloudfunctions/mahjong-auth/lib/device-sessions.js'

it('stores only a digest and verifies the same 256-bit secret', async () => {
  let record
  const db = {
    insertDeviceSession: vi.fn(async value => { record = value }),
    findDeviceSession: vi.fn(async () => record),
    touchDeviceSession: vi.fn(async () => {}),
  }
  const service = createDeviceSessions({ db, now: () => 100, randomBytes: size => Buffer.alloc(size, 7) })
  const credential = await service.issue('u1')
  expect(credential).toMatch(/^[a-f0-9]{64}\.[a-f0-9]{64}$/)
  expect(JSON.stringify(record)).not.toContain(credential.split('.')[1])
  await expect(service.verify(credential)).resolves.toEqual({ uid: 'u1' })
  await expect(service.verify(`${credential.slice(0, -1)}0`)).rejects.toMatchObject({ code: 'INVITE_SESSION_INVALID' })
})

it('rejects revoked and malformed credentials without exposing session state', async () => {
  const db = { findDeviceSession: vi.fn(async () => null) }
  const service = createDeviceSessions({ db })
  for (const value of ['', 'bad', 'a'.repeat(64) + '.' + 'b'.repeat(64)]) {
    await expect(service.verify(value)).rejects.toMatchObject({ code: 'INVITE_SESSION_INVALID' })
  }
})
```

- [ ] **Step 2: Confirm red.** Run `npx vitest run tests/cloud/device-sessions.test.js`; expected failure: cannot resolve `lib/device-sessions.js`.
- [ ] **Step 3: Implement pure service** using `randomBytes(32).toString('hex')` twice, `createHash('sha256')`, strict 64-hex parsing, and `timingSafeEqual(Buffer.from(storedHash,'hex'), Buffer.from(candidateHash,'hex'))` only after checking both digest lengths. Persist `{_id:selector,uid,secret_hash,created_at,last_used_at,revoked_at:null}`. `verify` checks `revoked_at == null`, touches `last_used_at`, and returns only `{uid}`. `revoke` updates the matching selector; `revokeAll` updates by uid. Every invalid path throws `Object.assign(new Error('登录状态无效，请重新登录'), {code:'INVITE_SESSION_INVALID'})`. Add the six adapter methods named in **Interfaces** to `createInviteDb()`; use `db.collection('mahjong_device_sessions')` only in the cloud object, never ClientDB.
- [ ] **Step 4: Add database contract.** `mahjong_device_sessions.schema.json` must require `uid`, `secret_hash`, `created_at`, `last_used_at`; all four client permissions are `false`, and `secret_hash` is a string. `mahjong_device_sessions.index.json` defines a non-unique ascending `uid` index. Extend `tests/database/schema.test.js` with a JSON parse assertion that every permission is `false` and the `uid` index exists.
- [ ] **Step 5: Confirm green.** Run `npx vitest run tests/cloud/device-sessions.test.js tests/database/schema.test.js`; expected all pass. Run `git diff --check`; expected no whitespace errors. Commit only these five files plus `tests/database/schema.test.js` with message `feat: add revocable invite device sessions`.

### Task 2: Cloud login, restore, revocation, and invite access

**Files:**
- Modify: `uniCloud-alipay/cloudfunctions/mahjong-auth/lib/invite-login.js`
- Create: `uniCloud-alipay/cloudfunctions/mahjong-auth/lib/invite-access.js`
- Modify: `uniCloud-alipay/cloudfunctions/mahjong-auth/index.obj.js`
- Modify: `tests/cloud/invite-login.test.js`
- Create: `tests/cloud/invite-session-auth.test.js`
- Modify: `tests/cloud/invite-profile.test.js`

**Interfaces:** `createInviteAccess({db})` returns `assertAllowed(uid)`; DB `findInviteByUidAnyStatus(uid)` returns `{enabled}` or `null`, while `findUser(uid)` returns Uni-ID record. `createInviteLogin` gains `deviceSessions`; successful login gains `deviceCredential`. `createRestoreInviteSession({db,deviceSessions,uniIdCommon,clientInfo})` returns the shared success contract. `createRevokeInviteSession({deviceSessions})` accepts `{credential}` and returns `{errCode:0}` without exposing record existence. `mahjong-auth` exports cloud methods `restoreInviteSession` and `revokeInviteSession`.

- [ ] **Step 1: Write failing tests.** Extend `tests/cloud/invite-login.test.js` to inject `deviceSessions.issue = vi.fn(async () => 'a'.repeat(64)+'.'+'b'.repeat(64))` and assert the login result includes that credential. In `tests/cloud/invite-session-auth.test.js`, assert: expired original token is irrelevant; `verify` uid plus enabled invite and `status:0` yields a new token; disabled invite, banned user, invalid secret each yields `INVITE_SESSION_INVALID`; repeated restore attempts from one IP hit `INVITE_TRY_LATER`; `revoke` is called for online logout. In `tests/cloud/invite-profile.test.js`, assert disabled invite cannot complete profile. Example central assertion:

```js
expect(await restore({ credential: 'selector.secret' })).toMatchObject({
  errCode: 0, uid: 'u1', newToken: { token: 'fresh', tokenExpired: 1800000000000 }
})
await expect(disabledRestore({ credential: 'selector.secret' }))
  .rejects.toMatchObject({ code: 'INVITE_SESSION_INVALID' })
```

- [ ] **Step 2: Confirm red.** Run `npx vitest run tests/cloud/invite-login.test.js tests/cloud/invite-session-auth.test.js tests/cloud/invite-profile.test.js`; expected assertions for missing credential and restore method fail.
- [ ] **Step 3: Implement cloud behavior.** In `invite-login.js`, after `createToken` succeeds call `await deviceSessions.issue(invite.uid)` and include `deviceCredential` in the existing result. In `invite-access.js`, implement `assertAllowed(uid)` by reading `findInviteByUidAnyStatus(uid)` and `findUser(uid)`: if invite exists and `enabled !== true`, reject; if user is missing or `status !== 0`, reject; if no invite exists, return `{kind:'phone'}`. Use `INVITE_SESSION_INVALID` for restore failures and `UNAUTHORIZED` for protected token calls. In `index.obj.js`, wire `createDeviceSessions` to the DB adapter; restore must increment the existing hashed-IP rate counter **before** `verify`, assert invite exists/enabled and user status 0, then call Uni-ID `createToken({uid})`; revoke must verify selector/secret before update but return a generic result for an already-invalid credential. Keep `_after`'s allowlist synchronized with the two public errors.
- [ ] **Step 4: Confirm green and commit.** Run the three focused test files; expected all pass. Run `git diff --check`; expected clean. Commit only this task's files with `feat: restore and revoke invite login on cloud`.

### Task 3: Client persistence and singleflight startup

**Files:**
- Create: `src/features/auth/invite-session.js`
- Modify: `src/features/auth/invite-auth.js`
- Modify: `src/features/auth/session.js`
- Modify: `src/features/auth/require-auth.js`
- Modify: `src/App.vue`
- Modify: `src/pages/profile/index.vue`
- Modify: `src/pages/account/invite-login.vue`
- Modify: `tests/features/invite-auth.test.js`
- Create: `tests/features/invite-session.test.js`
- Modify: `tests/features/session.test.js`

**Interfaces:** `createInviteSession({authCloud,getStorage,setStorage,removeStorage,setUserInfo,emit,logoutUniId})` returns `{restore(),logout(),state()}`; `restore()` is singleflight and resolves `{status:'authenticated'|'login-required'|'offline',uid?}`. `getInviteSession()` is a singleton. Store key is `mahjong_invite_device_credential`. `clearAuthSession({preserveInviteCredential=false})` keeps the device credential only when explicitly requested. Keep `requireAuth()` synchronous for existing call sites: it denies while restore is pending or offline; the startup controller retries/loading screens refresh after successful restore.

- [ ] **Step 1: Write failing tests.** In `tests/features/invite-auth.test.js`, assert `setStorage('mahjong_invite_device_credential', credential)` precedes login-success event. In new `tests/features/invite-session.test.js`, use deferred promises to call `restore()` twice and assert exactly one cloud request; assert offline error returns `offline` and retains the credential; `INVITE_SESSION_INVALID` clears it; success persists `newToken` and user info before emitting login success; logout revokes online and clears locally even if revocation fails. In `tests/features/session.test.js`, assert expired token plus saved credential does not delete that credential.
- [ ] **Step 2: Confirm red.** Run `npx vitest run tests/features/invite-auth.test.js tests/features/invite-session.test.js tests/features/session.test.js`; expected missing module/new assertions fail.
- [ ] **Step 3: Implement client state machine.** Save the server-returned credential synchronously before `setUserInfo`/emit in `invite-auth.js`. `invite-session.js` keeps a module-local `inflight` promise, reads the one storage key, calls `authCloud.restoreInviteSession({credential})`, validates result shape and uid, stores `uni_id_token` and `uni_id_token_expired`, updates user info, then emits `uni-id-pages-login-success`. Only `INVITE_SESSION_INVALID` clears credential; transport errors return `offline`. On logout: call `revokeInviteSession` if online/credential exists, then `logoutUniId`, finally clear token, user info and credential. Coordinate `App.vue` so it registers listeners before restoration, does not clear a saved credential when the short token is expired, and gates protected calls until restore settles. On successful restore, emit `auth:changed` so visible pages refresh. Show a non-destructive retry action for offline state on the invite-login page; ensure profile logout uses this helper so the uni-id-pages logout event cannot leave a credential behind. Preserve the nickname setup redirect after restoration if `profileInitialized === false`.
- [ ] **Step 4: Confirm green and commit.** Run the three focused tests, `npx vitest run tests/features/auth.test.js tests/features/login-integration.test.js`, then `npm run build:app` if this script exists (`npm run` to inspect). Expected all pass. Commit only this task's files with `feat: retain invite login across app restarts`.

### Task 4: Reject disabled invite users on old tokens

**Files:**
- Modify: `uniCloud-alipay/cloudfunctions/mahjong-game/index.obj.js`
- Modify: `uniCloud-alipay/cloudfunctions/mahjong-auth/index.obj.js`
- Modify: `uniCloud-alipay/database/mahjong_players.schema.json`
- Modify: `uniCloud-alipay/database/mahjong_settings.schema.json`
- Modify: `uniCloud-alipay/database/mahjong_recommendations.schema.json`
- Modify: `uniCloud-alipay/database/mahjong_games.schema.json`
- Modify: `uniCloud-alipay/database/mahjong_game_players.schema.json`
- Modify: `uniCloud-alipay/database/mahjong_rounds.schema.json`
- Modify: `uniCloud-alipay/database/mahjong_actions.schema.json`
- Modify: `uniCloud-alipay/database/mahjong_hands.schema.json`
- Modify: `uniCloud-alipay/database/mahjong_settlements.schema.json`
- Modify: `uniCloud-alipay/database/mahjong_player_stats.schema.json`
- Modify: `uniCloud-alipay/database/uni-id-users.schema.json` if the existing `uni-id-pages` user-info ClientDB read is retained
- Modify: `src/uni_modules/uni-id-pages/common/store.js` only if that user-info read must instead move behind a checked cloud method
- Modify: `src/pages/games/index.vue` only if the ClientDB fallback requires replacing its direct repository construction
- Modify: `tests/cloud/auth.test.js`
- Modify: `tests/database/schema.test.js`

**Interfaces:** Cloud object `_before()` calls Task 2's `assertAllowed(uid)` after `checkToken`; `completeProfile` uses the same check. ClientDB permission contract: each existing ownership predicate is additionally gated by `invite absent OR invite.enabled == true`, for read **and** each permitted write; no invite record retains previous phone behavior.

- [ ] **Step 1: Write failing tests.** In `tests/cloud/auth.test.js`, mock `mahjong_invites` by uid and assert an otherwise valid old token receives `UNAUTHORIZED` immediately after `enabled:false`; no-invite phone uid still succeeds. In `tests/database/schema.test.js`, enumerate the 11 `mahjong_*.schema.json` data schemas above and assert each non-`false` client permission has an invite-enabled gate; assert original owner/participant predicate remains present.
- [ ] **Step 2: Confirm red.** Run `npx vitest run tests/cloud/auth.test.js tests/database/schema.test.js`; expected revoked-token and schema-gate assertions fail.
- [ ] **Step 3: Implement cloud object gate.** In `mahjong-game/index.obj.js` and `mahjong-auth/index.obj.js`, after Uni-ID `checkToken` call `assertAllowed(result.uid)` using cloud-side DB reads. Check `mahjong_invites` by `_id`/uid regardless of `enabled`; do not use the existing `findInviteByUid()` because it filters disabled records out. Preserve current Uni-ID error codes for invalid tokens.
- [ ] **Step 4: Implement and verify ClientDB gate on Alipay cloud.** Add one JQL Schema helper expression to every non-`false` client permission **in addition to** its original predicate; use the exact syntax supported by the deployed uniCloud version, verified with a disposable disabled invite and a phone account. Probe direct ClientDB `get`, `add`, `update`, and `remove` for `mahjong_players`, `mahjong_settings`, `mahjong_recommendations`, and direct reads of games/rounds/actions/hands/settlements/stats and `uni-id-users` profile. Expected: disabled invite receives permission denial on every operation; phone user and enabled invite keep their old authorized behavior. If JQL Schema cannot reliably query another collection at permission time, replace those direct ClientDB calls in `src/features/players/player-repository.js`, `src/features/stats/stats-repository.js`, `src/uni_modules/uni-id-pages/common/store.js` and the `src/pages/games/index.vue` construction with a server-side checked cloud-object repository, set each affected schema's client permissions to `false`, and re-run the same probe. Do not release an unproven schema expression.
- [ ] **Step 5: Confirm green and commit.** Run `npx vitest run tests/cloud/auth.test.js tests/database/schema.test.js tests/features/player-repository.test.js tests/features/stats-repository.test.js`; expected all pass. Commit only files actually changed in this task with `fix: deny disabled invites on every cloud data path`.

### Task 5: Deployment, end-to-end acceptance, and final regression

**Files:**
- Modify: `docs/deployment/alipay-login.md`
- Modify: `README.md`
- Modify: `tests/smoke/no-secrets.test.js`

**Interfaces:** No new runtime API. Deployment procedure must upload both new database files and `mahjong-auth`/`mahjong-game`, and must disable invites in the order `enabled=false` then revoke all device sessions for that uid.

- [ ] **Step 1: Add failing documentation/security assertions** to `tests/smoke/no-secrets.test.js`: deployment guide mentions `mahjong_device_sessions`, `restoreInviteSession`, server-side disable order, and does not contain literal issued credentials. Run `npx vitest run tests/smoke/no-secrets.test.js`; expected guide assertions fail.
- [ ] **Step 2: Update documentation.** Add exact HBuilderX upload steps for Schema/index and both cloud objects. Add operator procedure: look up invite uid, set `mahjong_invites.enabled=false`, then in the uniCloud database console update every `mahjong_device_sessions` row matching that uid to `revoked_at=<current timestamp>`; confirm the changed count and test all devices. The server's `revokeAll(uid)` helper can be used only from a trusted cloud admin context; never ship an admin revoke endpoint in the App. Document offline logout limitation, app-data-clearing behavior, phone-login exception, and rollback conditions.
- [ ] **Step 3: Run local verification.** Run `npm test`, `npm run build:app` if available, `git diff --check`, and `git status --short`. Expected all tests and build pass; inspect any unrelated dirty files without staging them.
- [ ] **Step 4: Run cloud/device acceptance.** On a test Alipay cloud space: login invite A on two devices; restart immediately and after >2 hours (or expire only the Uni-ID token in test storage); disconnect network and restart, verify credential remains but cloud data is inaccessible, reconnect and retry; logout one device and verify it does not restore; disable invite A and verify second device's old token is denied by game object and **every** direct ClientDB operation; re-enable and verify revoked credentials remain invalid; verify invite B isolation and phone login unchanged. Record actual results in the deployment guide; do not claim acceptance if no test space/device is available.
- [ ] **Step 5: Commit and hand off.** Commit only `docs/deployment/alipay-login.md`, `README.md`, `tests/smoke/no-secrets.test.js` with `docs: deploy and verify persistent invite sessions`. Report local test counts and cloud/device tests separately, including any unverified gate.
