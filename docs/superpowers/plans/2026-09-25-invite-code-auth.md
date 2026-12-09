# 邀请码与手机号双入口登录实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在登录入口提供长期独立邀请码登录和现有手机号短信验证码登录；两类账号各自签发 Uni-ID token，互不绑定且数据隔离。

**Architecture:** 管理员通过本地密码学安全工具生成邀请码和对应预建 Uni-ID 用户；明文邀请码只显示一次，云数据库只存 SHA-256 摘要。`mahjong-auth.loginWithInvite({ code })` 在服务端验证邀请码并通过 `uni-id-common` 签发 token，客户端复用现有 Uni-ID token/session；短信登录继续走官方 `uni-id-pages`/`uni-id-co` 流程。登录入口页只负责分流，邀请码页和官方短信页保持独立。

**Tech Stack:** uni-app Vue 3, DCloud uniCloud Alipay, `uni-id-common`, uni-id-pages 1.1.27, Node.js `crypto`, Vitest, uni-app App build.

## Global Constraints

- 每位邀请码用户使用独立、可重复使用的长期凭据；每码只对应一个 uid。
- 邀请码仅由云端验证；不得在客户端或仓库提交有效明文邀请码。
- 邀请码用户与手机号短信用户是不同账号；不支持自动绑定或合并数据。
- 手机号短信验证码登录维持官方现有流程；短信未配置不能阻断邀请码登录。
- 两种方式成功后均使用现有 Uni-ID token；`mahjong-game` 仍仅从已验签 token 取得 uid。
- 不更改计分、牌局、统计 API 和现有用户所有权检查。
- 邀请码错误和禁用码返回统一提示；不在日志记录邀请码；错误尝试服务端限速。
- 本 worktree 有其他用户改动，严格不覆盖无关文件，不提交 Git commit。

---

## File Map

- `scripts/generate-invites.mjs`: 管理员本地批量生成工具；支持新 UID 发码及通过 `--uids` 为现有用户换码，生成仅本地的发放清单/导入种子。
- `.gitignore`: 忽略 CLI 的本地明文邀请码及待导入种子输出目录。
- `uniCloud-alipay/database/mahjong_invites.schema.json`, `mahjong_invites.index.json`: 只允许云端服务对象访问邀请码摘要的集合定义和唯一索引。
- `uniCloud-alipay/database/mahjong_invite_attempts.schema.json`: 仅云端可访问的登录节流计数器；文档 `_id` 是 IP 的 SHA-256 摘要，不保存原始 IP。
- `tests/features/invite-generator.test.js`, `tests/database/schema.test.js`: 邀请码生成、种子内容和集合权限合同。
- `uniCloud-alipay/cloudfunctions/mahjong-auth/index.obj.js`, `lib/invite-login.js`, `package.json`: 唯一的公开方法 `loginWithInvite({ code })`、限速和 Uni-ID token 签发。
- `tests/cloud/invite-login.test.js`: 成功、错码、禁用、限速、token 返回和不泄漏测试。
- `src/pages/account/login.vue`, `src/pages/account/invite-login.vue`, `src/pages.json`: 双入口页、邀请码输入页、路由和自动重新登录入口。
- `src/features/auth/invite-auth.js`, `tests/features/invite-auth.test.js`: 客户端登录 API、返回校验和会话同步。
- `src/features/auth/require-auth.js`, `src/pages/profile/index.vue`, `src/uni_modules/uni-id-pages/common/store.js`: 受保护页面/资料页/退出后回到双入口；仅做确有必要的改动。
- `tests/ui/invite-login.test.js`, `tests/features/login-integration.test.js`: 路由、UI 文案、短信入口保留和隔离合同。
- `scripts/check-unicloud-config.mjs`, `docs/deployment/alipay-login.md`, `docs/testing/manual-acceptance.md`: 支持检查 AppID/token 基础配置和短信可选状态，描述上传/种子导入与双账号验收。

## Task 1: Schema and Secure Invite Issuance

**Files:**
- Create `scripts/generate-invites.mjs`.
- Create `uniCloud-alipay/database/mahjong_invites.schema.json`, `mahjong_invites.index.json`, and `mahjong_invite_attempts.schema.json`.
- Modify `.gitignore` and `tests/database/schema.test.js`.
- Create `tests/features/invite-generator.test.js`.

**Interfaces:**
- `generateInviteBatch({ count, names, uids?, randomBytes, randomUUID, now })` returns `{ users, invites, issuedCodes }` for testability. Optional `uids` rotates codes for existing accounts without creating replacement user seeds. `issuedCodes` is the only structure containing plaintext codes and must never be serialized into the server seed file.
- Each issued code uses 16 random bytes encoded as 32 uppercase hex characters; normalize input by removing spaces/hyphens and uppercasing, then store only lowercase SHA-256 hex as `code_hash`.
- Each invite record is `{ _id: uid, uid, code_hash, display_name, enabled: true, created_at }`; each corresponding user seed has the same `_id: uid`, a bounded nickname, active status, and registration timestamp.
- CLI writes `issued-codes.txt` and importable `uni-id-users.init_data.json`/`mahjong_invites.init_data.json` under `.local-invites/<timestamp>/`; only the issued-code file contains plaintext. Print the output directory, never print hashes/secrets.

- [x] **Step 1: Write failing generator and schema tests.** Test that the code uses 16 random bytes, is 32 hex characters, names map to different UIDs, stored records contain only a digest, names/count are validated, and both invite and attempt schemas deny all client reads/writes.
- [x] **Step 2: Run red tests.** The missing generator and schema assertions failed as expected; corrected a test assertion to read the existing uniCloud index format.
- [x] **Step 3: Implement minimal generator/schema.** Use Node `node:crypto` `randomBytes(16)` and `randomUUID()`. Hash normalized code with SHA-256. Write private files using exclusive creation, restrictive permissions where supported, and add `.local-invites/` to `.gitignore`. Schema `mahjong_invites` requires `uid`, `code_hash`, `display_name`, `enabled`, `created_at`; permissions are `{ "read": false, "create": false, "update": false, "delete": false }`. Add unique indexes for `code_hash` and `uid`. Schema `mahjong_invite_attempts` stores only `_id` (SHA-256 IP/window bucket), `window_started_at`, `attempt_count`, and `updated_at`, with all client permissions false.
- [x] **Step 4: Verify generator/schema tests.** Generator/schema tests pass. A temp-directory test verifies plaintext appears only in `issued-codes.txt`; no real invite was generated. Existing-UID rotation is also tested and emits no user reseed.

## Task 2: Server Verification, Rate Limit and Uni-ID Token

**Files:**
- Create `uniCloud-alipay/cloudfunctions/mahjong-auth/index.obj.js`, `lib/invite-login.js`, `package.json`.
- Create `tests/cloud/invite-login.test.js`.

**Interfaces:**
- Public cloud method: `loginWithInvite({ code })`.
- Internal service: `createInviteLogin({ db, uniIdCommon, clientInfo, now, maxAttempts, windowMs })`; returns `{ errCode: 0, uid, newToken: { token, tokenExpired }, userInfo: { _id, nickname } }` on success.
- Service reads `mahjong_invites` and `uni-id-users` only through cloud-side database calls. `uni-id-common` dependency is declared as `file:../common/uni-id-common`.
- Rate-limit documents use SHA-256 of client IP as `_id`, never raw IP or invite code. Keep one counter per IP digest; use atomic counter updates and reset `window_started_at`/`attempt_count` after `windowMs`, avoiding unbounded per-window records. Return a retryable generic failure after the configured threshold.

- [x] **Step 1: Write failing cloud service tests.** Cover a valid code returning a token for the invite’s stored uid, normalized code lookup, malformed/unknown/disabled codes sharing the same public error, attempts being limited, missing user/token errors, and no raw code in captured logs/results.
- [x] **Step 2: Run red tests.** `npm test -- --run tests/cloud/invite-login.test.js` first failed because the service import was missing.
- [x] **Step 3: Implement isolated service and cloud object.** Keep method surface to `loginWithInvite`; reject missing/non-string/oversized input before DB work; do not accept uid from client. Hash the normalized code, query one enabled invite, load user nickname, call `uniIdCommon.createInstance({ clientInfo }).createToken({ uid })`, and return `newToken` in the same shape as existing cloud objects. Before invite lookup, derive `ipDigest = SHA256(clientInfo.clientIP || 'unknown')`, atomically create/increment the one-per-IP record in `mahjong_invite_attempts`, and reset the counter once `now - window_started_at >= windowMs`. Normalize all expected authentication failures to one code/message. Never log request parameters.
- [x] **Step 4: Verify cloud tests.** Targeted invite tests and existing cloud auth/auth-surface tests pass (34 tests).

## Task 3: Two Login Entrances and Client Session Integration

**Files:**
- Create `src/pages/account/login.vue`, `src/pages/account/invite-login.vue`, `src/features/auth/invite-auth.js`, `tests/features/invite-auth.test.js`, `tests/ui/invite-login.test.js`.
- Modify `src/pages.json`, `src/features/auth/require-auth.js`, `src/pages/profile/index.vue`, `tests/features/login-integration.test.js`, and `tests/features/table-session.test.js` only where imports/routes require it.

**Interfaces:**
- `login.vue` is the Uni-ID router landing page with two choices: “邀请码登录” navigates to `/pages/account/invite-login`; “手机号登录” navigates to the registered official `login-withoutpwd?type=smsCode` page and preserves any redirect URL.
- `invite-auth.js` exports `loginWithInvite(code)`: invokes `mahjong-auth.loginWithInvite({ code })`, validates `{ errCode, uid, newToken }`, stores only the returned user info through `uni-id-pages` store, emits the official login-success event, and returns a normalized result. It never persists the plaintext invite code.
- `pages.json.uniIdRouter.loginPage` and `UNI_ID_LOGIN_PATH` both point to `/pages/account/login`; official SMS step and consent pages remain registered.

- [x] **Step 1: Write failing UI/session integration tests.** Assert both login choices route correctly, automatic `requireAuth` and Uni-ID logout target the new chooser, the SMS page remains registered, bad invite errors do not create a session, and success stores the verified user and redirects. Existing App login-success handler clears a cached game when account UID changes.
- [x] **Step 2: Run red tests.** New UI/API tests first failed on their missing modules/pages as expected.
- [x] **Step 3: Add chooser and invite form.** Added validation, disabled/loading state, generic failures, and redirect support. Kept SMS fields and verification form on the official page.
- [x] **Step 4: Wire session and router.** Cloud returns Uni-ID `newToken`; client stores verified user data, emits login-success, and chooser is the automatic login redirect. Existing SMS URL and captcha behavior remain.
- [x] **Step 5: Verify targeted tests.** UI/auth/table-session tests pass; corrected an over-broad integration check that treated bundled uni-module cloud sources as leaked client config.

## Task 4: Configuration Checks and Operator Deployment Guide

**Files:**
- Modify `scripts/check-unicloud-config.mjs`, `docs/deployment/alipay-login.md`, `docs/testing/manual-acceptance.md`.
- Create/extend config checker tests in `tests/features/unicloud-config.test.js` and deployment assertions in `tests/features/login-integration.test.js`.

- [x] **Step 1: Add failing config-mode tests.** `--invite-only` must retain AppID/token/password checks but skip SMS; default continues requiring SMS settings.
- [x] **Step 2: Run red test.** The new test first failed because SMS fields were still required.
- [x] **Step 3: Implement config mode.** No-argument behavior stays; `--invite-only` skips SMS fields and reports that SMS checks were skipped while retaining AppID/token/dependency checks.
- [x] **Step 4: Document exact deployment sequence.** Docs cover code generation/import, HBuilderX deployment, separate accounts/data, SMS prerequisites, and disable/reissue preserving UID.
- [x] **Step 5: Verify configuration/docs tests.** Configuration, integration, cloud, UI, and generator tests pass; full test suite and App build pass. The invite-only checker skips SMS but reports the still-placeholder DCloud AppID.

## Task 5: Full Verification and Handoff

**Files:** all files in this plan; no unrelated changes.

- [x] Run `npm test`; 264 tests in 36 files pass.
- [x] Run `npm run build:app`; output is `DONE Build complete`.
- [x] Run `git diff --check`; no whitespace errors (only existing line-ending warnings). Scoped-file trailing-whitespace scan is clean; no `.local-invites` or `dist/build/app` artifacts are tracked/staged.
- [x] Report exact HBuilderX actions: upload invite schema/index and `mahjong-auth`, import only digest/user seeds, run the source project, test two invite accounts for isolation; SMS test needs separate DCloud configuration.
- [x] Do not commit; preserve the worktree's pre-existing user changes.

## Plan Self-Review

- Spec coverage: dual login entry and retained SMS flow are Task 3; invite generation, digest-only storage and per-uid mapping are Task 1; server token issuance, generic failures, and rate limiting are Task 2; separate account/data scopes are Tasks 1–3 and 5; SMS-optional invite deployment is Task 4; full verification/device handoff is Task 5.
- Placeholder scan: no TODO/TBD or unspecified implementation dependencies. CLI output names, code entropy/format, data fields, cloud API, routes, tests, and build commands are explicit.
- Type consistency: `loginWithInvite({ code })` returns `{ errCode, uid, newToken, userInfo }`; the client service consumes the same fields. Invite rows point to precreated Uni-ID users; `newToken` uses the standard DCloud cloud-object persistence contract already used in this repo.
- Scope: no phone/password login, identity linking, SMS flow rewrite, account admin website, scoring or game API changes.
- Worktree safety: no commits, no reset/checkout, and only scoped auth/schema/docs/test files are intended.
