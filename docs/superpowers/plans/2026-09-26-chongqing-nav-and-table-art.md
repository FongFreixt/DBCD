# 川渝牌桌主视觉与底栏图标实施计划

> **For agentic workers:** 使用 executing-plans 按任务逐步实施。步骤用 checkbox 跟踪；本次直接在当前 worktree 内联完成。

**Goal:** 用 ImageGen 生成的川渝麻将主视觉替换牌桌空状态插画，并为四个原生底栏入口增加一组地标主题默认/选中图标。

**Architecture:** 图片作为项目内静态 PNG 随 App 打包。牌桌空状态只替换原插画组件；四个现有原生 tabBar route/text/顺序不变，仅配置 `iconPath` 和 `selectedIconPath`。选中图标较默认态上移约 9 个图像像素，并轻微偏牌桌绿。

**Tech Stack:** uni-app Vue 3, pages.json tabBar, ImageGen, Vitest, uni-app App build.

## Global Constraints

- 保留清爽牌桌绿配色：深绿 `#195D43`、未选中灰绿 `#718077`、竹绿 `#91A96E`、米白 `#FFFCF5`、朱砂 `#B94D42`。
- 牌桌主视觉无文字、商标和水印；麻将桌为主体，重庆山城地标、熊猫和竹子作为克制背景元素。
- 底栏四项图标为解放碑+牌桌、洪崖洞、江水+上升战绩线、熊猫+竹叶；选中态较默认态上移并轻微偏牌桌绿。
- 不改变 tabBar 文字、路径、顺序、交互或游戏业务；不删除仍被牌局/统计页使用的 `ChuanYuBrandArt`。
- 不提交更改，不覆盖其他预存的工作区改动。

## Task 1: 验收合同与生成素材

**Files:**
- Create `tests/ui/table-art-navigation.test.js`.
- Create `src/static/brand/mahjong-table-chongqing.png`.
- Create `src/static/tabbar/{table,table-selected,games,games-selected,stats,stats-selected,profile,profile-selected}.png`.

- [x] **Step 1: Write failing asset/config test.** Assert the table SFC references the new local hero and no longer renders `ChuanYuBrandArt`; assert each tab has default/selected local icon paths, all eight files exist, route/text ordering is unchanged, and selected artwork assets are distinct.
- [x] **Step 2: Run red.** Ran `npm test -- --run tests/ui/table-art-navigation.test.js`; it failed as expected before the image/config integration.
- [x] **Step 3: Generate the table hero.** Generated a wide photorealistic scene with a realistic green-felt mahjong table and ivory tiles in the foreground, Chongqing hillside skyline with Hongyadong/Jiefangbei, subtle panda/bamboo details, and no text/logo/watermark.
- [x] **Step 4: Generate four paired icon assets.** Generated transparent realistic miniature/product-photography sources for Jiefangbei+table, Hongyadong, river+score trend, panda+bamboo. Cropped and optimized them to 81x81 PNGs; selected icons use a subtle green grade and lift artwork 9 source pixels.
- [x] **Step 5: Inspect assets.** Verified transparent icon sources, cropped silhouettes, realistic materials, and consistent 81x81 canvases.

## Task 2: Wire and verify UI

**Files:**
- Modify `src/pages/table/index.vue`.
- Modify `src/pages.json`.
- Test `tests/ui/table-art-navigation.test.js`.

- [x] **Step 1: Replace only the table empty-state art.** Use a local `<image>` with `mode="widthFix"` and meaningful accessibility description; preserve heading, supporting copy, and create button. Keep other `ChuanYuBrandArt` consumers unchanged.
- [x] **Step 2: Configure native tabBar images.** Assign `iconPath` and `selectedIconPath` for each existing route without changing labels or order; keep `color`, `selectedColor`, and background colors intact.
- [x] **Step 3: Verify UI tests.** Targeted UI checks passed (7 tests); full suite passed (266 tests).
- [x] **Step 4: Build and review.** `npm run build:app` completed; confirmed generated hero and all eight tab icons in `dist/build/app`, and `git diff --check` passed. No commit created.

## Plan Self-Review

- Spec coverage: hero generation, all four generated nav glyphs, selected lift, preservation of routes/theme/other pages, and build verification are covered by Tasks 1–2.
- No placeholders: output paths, compositions, colors, component scope, test command, and expected UI behavior are specified.
- Type consistency: all image paths resolve under `src/static`; tabBar entries remain the same four route strings and add only image fields.
