---
version: "1.0"
name: "ChuanMa Tea-House Jade & Parchment"
description: "Design system for 川麻血战到底 (Sichuan Mahjong Tracker), synthesized from awesome-design-md references: Starbucks (calibrated four-tier green system + warm cream canvas + full-pill CTAs), Oura (warm parchment earth surfaces + restrained editorial serif display), Claude (humanist warmth + crisp hairline cards), and Apple (translucent dark-glass game HUD + tabular-nums discipline)."
references:
  - "awesome-design-md/design-md/starbucks/DESIGN.md"
  - "awesome-design-md/design-md/oura/DESIGN.md"
  - "awesome-design-md/design-md/claude/DESIGN.md"
  - "awesome-design-md/design-md/apple/DESIGN.md"
---

# Design System · 山城茶馆 · 玉白雅致（ChuanMa Tea-House Jade & Parchment）

## 1. Visual Theme & Atmosphere

**川麻血战到底** pairs a **warm tea-house parchment vertical experience** with an **immersive dark jade felt landscape game table**:

- **Vertical shell (牌桌 / 牌局 / 统计 / 我的 / 联机大厅 / 账号)**: Shifts away from cold clinical mint toward warm tea-paper parchment (`#F4F1EA`), ceramic secondary wells (`#ECE7DC`), and pure warm ivory cards (`#FFFDF9`) framed by quiet warm hairlines (`#E2DCCF`). The visual rhythm alternates warm paper → crisp ivory cards → deep House-Jade (`#123B2B`) signature bands (room ticket, friend banner, scoreboard).
- **Four-Tier Jade Brand System (inspired by Starbucks)**: Never overload one flat green for every role. Calibrate four distinct greens (`House`, `Brand`, `Action`, `Wash`) so dark bands, display headlines, primary pill buttons, and quiet status tags each have clear optical weight.
- **Ceremonial Tea Gold (`#C8963E`)**: Reserved strictly for honor and ceremony — room ticket codes, friend-invite alerts, win medallions, and turn rings. Never used as a generic neutral accent.
- **Landscape Game Table HUD (inspired by Apple)**: Three selectable dark atmospheric felt themes (`山城茶馆` / `竹林清风` / `青花夜宴`), topped with frosted dark-glass pills, specular `1px` top-edge highlights (`inset 0 1px 0 rgba(255, 248, 230, .14)`), high-contrast ivory copy (`#FAF6EE`), and tactile bone-white mahjong tiles.

## 2. Color Palette & Roles

### Four-Tier Jade Brand Ladder
| Token | Hex | Role |
|---|---|---|
| `--jade-house` | `#123B2B` | Deep espresso-jade hero bands (`room-ticket`, `profile-banner`, `scoreboard`, account header) |
| `--jade-brand` / `--mahjong-felt` | `#175940` | Primary brand voice, display accents, positive scores, win-rate emphasis |
| `--jade-action` / `--mahjong-primary` | `#1D6E50` | Luminous primary full-pill CTA fill, active focus ring, active nav indicator |
| `--jade-action-dark` / `--mahjong-primary-dark` | `#124834` | Pressed state on primary CTA, dark text inside light jade tags |
| `--jade-wash` / `--mahjong-soft` | `#E3EFE8` | Quiet mint-jade wash for status tags, connected chips, highlight pills |

### Warm Parchment Surfaces & Neutrals
| Token | Hex | Role |
|---|---|---|
| `--mahjong-bg` / `--mahjong-mist` | `#F4F1EA` | Primary warm tea-paper page canvas |
| `--mahjong-ceramic` | `#ECE7DC` | Secondary recessed surface (metric strips, result wells, empty containers) |
| `--mahjong-surface` / `--mahjong-ivory` | `#FFFDF9` | Primary elevated content card & modal surface |
| `--mahjong-input-bg` | `#F7F4EE` | Default form input well (transitions to `#FFFFFF` on focus) |
| `--mahjong-line` | `#E2DCCF` | Warm hairline border for cards, dividers, and inputs |
| `--mahjong-ink` / `--mahjong-text` | `#1E2B24` | Primary warm charcoal-jade ink (never harsh `#000000`) |
| `--mahjong-muted` | `#5F6E65` | Secondary metadata, labels, hints (WCAG AA on both `#F4F1EA` and `#FFFDF9`) |

### Ceremony & Semantic Accents
| Token | Hex | Role |
|---|---|---|
| `--mahjong-gold` | `#C8963E` | Ceremonial tea gold — room ticket highlights, focus-visible ring, honor accents |
| `--mahjong-gold-soft` | `#FBF5E8` | Warm gold wash strictly for friend-invite boxes & ceremonial callouts |
| `--mahjong-gold-line` | `#DFC896` | Hairline border for ceremonial invite cards |
| `--mahjong-bamboo` | `#8EA86C` | Botanical secondary dot / timeline indicator |
| `--mahjong-cinnabar` / `--mahjong-danger` | `#B84237` | Strict semantic red — negative scores, errors, destructive buttons ONLY (never win rate!) |
| `--mahjong-danger-wash` | `#FDF0EE` | Error banner & destructive ghost button background |

## 3. Typography Rules

- **Editorial Display Accent (Brand & Hero Headlines)**: `'Songti SC', 'Noto Serif SC', 'STSong', Georgia, serif` — applied sparingly to ceremonial titles (`今晚，开一桌川麻`, `欢迎入桌`, `一桌好牌，等你入座`, room banner names) to evoke refined tea-house print craft.
- **UI Sans Primary**: `'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', -apple-system, BlinkMacSystemFont, sans-serif` — all controls, cards, lists, labels, and HUD pills.
- **Tabular Numerals Mandate**: Every score, win rate, countdown timer, room code, round count, and timestamp MUST declare `font-variant-numeric: tabular-nums`.
- **Optical Scale & Legibility Floor**:
  - Page Display (`H1`): `48rpx`, weight `800`, line-height `1.22`, letter-spacing `-0.02em`
  - Section Title (`H2`): `32rpx`, weight `800`, line-height `1.3`
  - Card Title (`H3`): `28–30rpx`, weight `800`, line-height `1.35`
  - Body / Action Copy: `26–28rpx`, weight `400–700`, line-height `1.55`
  - Eyebrow Label: `21–22rpx`, weight `800`, uppercase, letter-spacing `2.5rpx`
  - Caption / Metadata Floor: **`>= 22rpx`** (never sub-`20rpx` micro text on mobile vertical screens)

## 4. Component Stylings

- **Buttons (Unified Full-Pill Geometry)**:
  - Primary CTA: `border-radius: 999rpx`, solid/subtle luminous `--jade-action` (`#1D6E50`), `#FFFDF9` text, whisper elevation `0 8rpx 20rpx rgba(18, 59, 43, .20)`, active `transform: scale(0.965)`.
  - Secondary / Outlined Pill: `border-radius: 999rpx`, `#FFFDF9` surface, `1.5rpx solid #CBD5CC` border, `--jade-brand` text.
  - Destructive Ghost Pill: `border-radius: 999rpx`, `--mahjong-danger-wash`, `1.5rpx solid #E5C1BC`, `--mahjong-danger` text.
- **Content Cards**:
  - Pure warm ivory (`#FFFDF9`) — NO muddy decorative interior gradients.
  - Radius: `24rpx` (`12px`), hairline border `1rpx solid #E2DCCF`.
  - Whisper two-layer elevation: `0 1rpx 2rpx rgba(24, 39, 30, .06), 0 8rpx 24rpx rgba(24, 39, 30, .06)`.
- **Signature Dark Bands (`room-ticket`, `profile-banner`, `scoreboard`, `account-header`)**:
  - Deep House Jade (`linear-gradient(145deg, #103526, #174E39 72%, #1D5E45)`), subtle gold hairline `rgba(223, 200, 150, .34)`, warm cream text `#FAF5E8`, gold ceremonial numerals `#F5D68E`.
- **Form Inputs**:
  - Warm ceramic well `#F7F4EE`, `16rpx` radius, `88rpx` touch height, `1rpx solid #DDD6C8`.
  - Focus state: pure `#FFFFFF` surface + `border-color: var(--jade-action)` + `0 0 0 5rpx rgba(29, 110, 80, .14)`.
- **Floating Bottom Navigation (`FloatingPillNav`)**:
  - Translucent warm parchment glass `rgba(255, 253, 249, .92)` with `backdrop-filter: blur(22px) saturate(1.25)`, hairline `rgba(226, 220, 207, .9)`, smooth sliding `--jade-action` active pill.

## 5. Layout, Spacing & Elevation

- Vertical pages cap cleanly at `max-width: 960rpx; margin: 0 auto` (auth forms at `820rpx`) with consistent horizontal gutter `28rpx` and bottom clearance `176rpx` above the floating nav pill.
- Spacing follows an `8rpx` rhythm (`8 / 16 / 24 / 32 / 40rpx`).
- **Elevation Ladder**:
  - Level 0 (Canvas): `#F4F1EA` flat
  - Level 1 (Card): `--mahjong-shadow` (`0 1rpx 2rpx rgba(24, 39, 30, .06), 0 8rpx 24rpx rgba(24, 39, 30, .06)`)
  - Level 2 (Hero / Dark Band): `0 18rpx 40rpx rgba(16, 53, 38, .18)`
  - Level 3 (Floating Nav / Modal): `0 14px 36px rgba(16, 48, 34, .18), 0 2px 8px rgba(16, 48, 34, .08)`

## 6. Dark Landscape Table HUD Rules

- Three themes (`山城茶馆` / `竹林清风` / `青花夜宴`) share unified frosted glass geometry:
  - Top-edge specular highlight `inset 0 1px 0 rgba(255, 248, 230, .14)` on toolbar pills, seat captions, chat drawer, and modals.
  - Minimum secondary text contrast on dark jade panels: `#C4D7CA` (no dim muted greens below AA).
  - Strictly preserve non-overlapping three-zone top bar (left controls, centered top-seat caption, right social/theme/sound tools).

## 7. Do's & Don'ts

- **DO** keep positive/honor metrics (win rate, positive score, active room) in Jade or Ceremonial Gold, and reserve Cinnabar Red strictly for losses, errors, and destructive actions.
- **DO** respect `prefers-reduced-motion: reduce` on every transition and keyframe.
- **DO NOT** wash every card in pale green gradients — let warm ivory `#FFFDF9` cards rest crisply on warm parchment `#F4F1EA`.
- **DO NOT** render mobile labels or metric captions smaller than `22rpx`.
