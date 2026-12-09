# Sichuan Mahjong UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade every app screen to the approved mobile-first “川江竹影” visual direction, while preserving all game and authentication behavior.

**Architecture:** Keep the existing uni-app Vue 3 pages and replace only presentation structure/styles. Centralize palette/type/spacing tokens in `src/App.vue` and `src/uni.scss`, add one lightweight local brand illustration component for the panda/hotpot/river motif, and reshape each existing page in small independently testable groups.

**Tech Stack:** uni-app Vue 3, Vue SFC, Sass, Vitest, existing App build.

## Global Constraints

- Preserve the approved six colors exactly: mist `#EDF3EC`, felt `#195D43`, bamboo `#91A96E`, ivory `#FFFCF5`, ink `#23372D`, cinnabar `#B94D42`.
- Do not change scoring, authentication, API calls, database access, route destinations, or action ordering.
- Keep all existing actions reachable; on narrow screens group secondary actions without deleting them.
- Use platform system fonts and local lightweight vector/CSS artwork; add no image/network/font/UI-library dependency.
- Keep loading, empty, error, retry, and success states readable; do not communicate status using color alone.
- Keep reduced motion in mind and add only user-triggered feedback, never autoplay or continuous animation.
- Do not commit changes; the worktree already contains unrelated user changes.
- Stitch MCP is unavailable in this runtime; do not claim a Stitch-generated screen or upload a design system.

---

## File Map

- `src/App.vue`, `src/uni.scss`: shared app-wide color and control tokens.
- `src/components/ChuanYuBrandArt.vue`: small local vector-style panda, hotpot steam, bamboo, and river-city silhouette; presentational only.
- `src/pages/table/index.vue`: game setup, current player, tile hand, recommendation, action area and history layout.
- `src/pages/games/index.vue`: create-game form, history rows and no-history invitation.
- `src/pages/games/detail.vue`, `src/pages/games/settlement.vue`: read-only detail hierarchy and settlement confirmation hierarchy.
- `src/pages/stats/index.vue`, `src/features/stats/components/player-summary.vue`, `src/features/stats/components/recent-trend.vue`: win-rate and recent-trend presentation.
- `src/pages/profile/index.vue`, `src/uni_modules/uni-id-pages/pages/login/login-withoutpwd.vue`, `src/uni_modules/uni-id-pages/pages/login/login-smscode.vue`: account and login visual consistency.
- `tests/ui/theme-contract.test.js` and new `tests/ui/brand-art.test.js`: guard design tokens and motif placement without coupling tests to incidental CSS ordering.

## Task 1: Align Shared Tokens

**Files:** modify `src/App.vue`, `src/uni.scss`; test `tests/ui/theme-contract.test.js`.

- [x] Update the theme contract to assert the approved color roles before changing implementation.
- [x] Run `npm test -- --run tests/ui/theme-contract.test.js`; confirmed the new `mist` assertion failed against the old palette.
- [x] Set shared CSS variables to the approved six values and align uni-app Sass theme variables; keep existing selectors and navigation colors connected to the shared roles.
- [x] Run `npm test -- --run tests/ui/theme-contract.test.js`; all 3 theme contract tests pass.

## Task 2: Brand Art and Table-First Screen

**Files:** create `src/components/ChuanYuBrandArt.vue`; modify `src/pages/table/index.vue`; create `tests/ui/brand-art.test.js`.

- [x] Write tests that assert the brand component names panda, bamboo, hotpot steam, and river-city silhouette as accessible text labels/elements, and assert the no-current-game state uses the component.
- [x] Run the red-phase brand-art test before the component was created.
- [x] Create a presentational component using only local Vue `view`/`text` nodes and scoped CSS: a panda face silhouette, small steaming hotpot, bamboo-leaf marks, and low-contrast layered river/city strokes. Give the root `role="img"` and a concise Chinese `aria-label`; do not add click behavior.
- [x] Restructure the no-game state to use the brand art and a direct “去牌局创建” button; keep the current game header compact.
- [x] Make the current player and suit status visually distinct, render hand tiles as warm ivory tile-shaped controls, and keep local discard recommendations close to the hand.
- [x] Group the existing draw/discard/pung/kong/win/wall-draw/undo actions into a thumb-reachable bottom action area that respects the app tab bar and safe area; retain each existing handler and provide scroll bottom padding so content is not obscured.
- [x] Move action log, pending-sync details, and the disabled online-AI notice below primary play controls without changing their state logic.
- [x] Run brand-art and theme UI checks successfully.

## Task 3: Game Creation and History

**Files:** modify `src/pages/games/index.vue`; add assertions to `tests/ui/theme-contract.test.js`.

- [x] Add structural assertions for a compact four-player create area, a visually clear primary create button, whole-row history detail affordance, and a meaningful illustrated empty state.
- [x] Run the targeted UI test red phase before reshaping the page.
- [x] Reshape the existing form into a concise “新建牌局” section with visible field labels, aligned base-score control, and one primary CTA; preserve the four inputs, validation, loading state and `create()` call.
- [x] Restyle history entries as status-first rows with score/time secondary text and an explicit detail affordance; keep error/retry/empty states intact.
- [x] Add `ChuanYuBrandArt` only to the no-history/empty guidance state; the create form remains immediately above it on the same tab.
- [x] Run targeted UI tests and the App build successfully.

## Task 4: Detail, Settlement and Statistics

**Files:** modify `src/pages/games/detail.vue`, `src/pages/games/settlement.vue`, `src/pages/stats/index.vue`, `src/features/stats/components/player-summary.vue`, `src/features/stats/components/recent-trend.vue`; test existing `tests/ui/theme-contract.test.js` and add `tests/ui/results-layout.test.js`.

- [x] Add layout contract tests for score sections, win-rate hierarchy, brand empty state and explicitly labeled positive trend values.
- [x] Run targeted tests red before implementing layouts.
- [x] Make game detail lead with game status and four-player score summary, followed by round/action timeline; preserve all source fields and navigation.
- [x] Make settlement lead with read-only final scores; visually separate win score and kong transfers, show zero-sum status, and keep the existing one-time confirm control and disabled state.
- [x] Make statistics lead with win-rate/played count, then net points and recent trend; preserve account-scoped loading and query behavior.
- [x] Use explicit positive signs and existing negative signs plus labels/colors for recent trend values.
- [x] Run UI tests and App build successfully.

## Task 5: Profile, Login and Final Visual QA

**Files:** modify `src/pages/profile/index.vue`, official login page scoped styles, `src/pages.json` only if tab colors need token alignment; test `tests/ui/theme-contract.test.js`.

- [x] Add contract assertions for logged-out/login, logged-in/logout, and disabled-AI hierarchy.
- [x] Run targeted UI tests red before aligning the page styles.
- [x] Align profile and official uni-id-pages login surfaces with shared palette and field/button hierarchy; keep masked phone, consent links, login routes, logout confirmation and AI-unavailable copy unchanged.
- [ ] Verify actual tap reach, narrow-screen wrapping, tab-bar overlap and contrast on an HBuilderX device screenshot.
- [x] Run all tests, App build, and `git diff --check`; 32 test files and 241 tests pass; App build completes; diff check has no whitespace errors (only expected LF/CRLF notices).
- [x] Device/screenshot access is unavailable here; report that visual device acceptance remains outstanding.

## Plan Self-Review

- Spec coverage: color/type tokens (Task 1); panda/bamboo/hotpot/river-landmark motif and table-first play (Task 2); create/history (Task 3); detail/settlement/stats (Task 4); profile/login and final device-fit checks (Task 5); preserved rules and API behavior are explicit global constraints.
- Placeholder scan: no `TBD`, `TODO`, or unspecified asset source. The illustration is explicitly local, vector/CSS based, and presentational.
- Interface consistency: `ChuanYuBrandArt` has no props or business dependencies; pages only render it in empty states, so introducing the component does not couple page logic.
- Tool limit: actual Stitch screen generation and remote design-system upload are excluded because this runtime exposes no Stitch MCP tools.
