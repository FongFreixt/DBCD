# Shared Invite Username Authentication Implementation Plan

> **For agentic workers:** Implement each task with a failing test first, then production code, then focused verification. Preserve unrelated working-tree edits.

**Goal:** Replace the new-user invite-login flow with shared-invite username registration and password login while preserving per-user data and restart persistence.

**Architecture:** A private registration-invite record gates a custom `uni-id-co` method. Uni-ID handles username normalization, password hashing and login. The existing device-session mechanism expands to registered accounts.

**Tech Stack:** uni-app Vue, uniCloud Alipay, Uni-ID, Vitest.

## Global Constraints

- One reusable 32-hex invite is checked server-side only and never embedded in the App.
- Distinct registrations receive distinct UIDs.
- Existing invite accounts and data remain intact during migration.
- Do not upload secrets or deploy without the operator's actual cloud space.

---

### Task 1: Registration gate and Uni-ID method

**Files:** `uniCloud-alipay/cloudfunctions/uni-id-co/index.obj.js`, `uniCloud-alipay/cloudfunctions/uni-id-co/module/register/register-with-shared-invite.js`, `uniCloud-alipay/database/mahjong_registration_invites.schema.json`, `scripts/generate-shared-invite.mjs`, `tests/cloud/shared-invite-registration.test.js`, `tests/cloud/auth-surface.test.js`.

- [x] Test missing, wrong and disabled code, repeated valid code, duplicate username, password validation and method allowlist; observe failures.
- [x] Add private schema and local one-code generator. Gate registration before Uni-ID password registration helper; expose only custom method and `loginUsername`.
- [x] Run focused tests and confirm green.

### Task 2: Device session and profile compatibility

**Files:** `uniCloud-alipay/cloudfunctions/mahjong-auth/index.obj.js`, `lib/invite-session-auth.js`, `lib/invite-profile.js`, `tests/cloud/invite-session-auth.test.js`, `tests/cloud/invite-profile.test.js`.

- [x] Test registered-user session start, restore, revoked/disabled account rejection and profile setup; observe failures.
- [x] Extend existing session flow to `mahjong_account` users without weakening legacy invite checks.
- [x] Run focused tests and confirm green.

### Task 3: Username UI and storage

**Files:** `src/pages/account/login.vue`, `src/pages/account/register.vue`, `src/pages/account/setup-name.vue`, `src/pages.json`, `src/features/auth/password-auth.js`, `src/pages/profile/index.vue`, `tests/features/password-auth.test.js`, `tests/ui/username-auth.test.js`.

- [x] Test token/session persistence, registration/login results and UI route; observe failures.
- [x] Build username login and invite-gated registration pages, remove visible SMS/legacy-invite entry and route new accounts through name setup.
- [x] Run focused tests and confirm green.

### Task 4: Documentation and release gate

**Files:** `docs/deployment/alipay-login.md`, `README.md`, `scripts/check-unicloud-config.mjs`, `tests/features/unicloud-config.test.js`.

- [x] Update local config checks for username mode and document generation, import, deploy, rollback and manual device tests.
- [x] Run complete Vitest suite, App build and diff check; report cloud deployment as unverified until tested on the actual Alipay space.

Local result: 59 Vitest files and 459 tests passed; App build passed; `git diff --check` passed. `npm run check:cloud` reports the known placeholder DCloud AppID and mismatched private config. The generated shared code and import digest matched locally. No cloud upload or phone registration test has been performed.
