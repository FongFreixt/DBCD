<template>
  <view class="floating-nav" role="navigation" aria-label="主导航">
    <view class="brand" aria-hidden="true"><text>川</text></view>
    <view class="divider" aria-hidden="true" />
    <view class="nav-links" :style="{ '--active-index': activeIndex }">
      <view class="nav-indicator" aria-hidden="true" />
      <button v-for="item in items" :key="item.path" class="nav-link" :class="{ active: active === item.path }"
        :aria-label="item.label" :aria-current="active === item.path ? 'page' : undefined" @click="open(item.path)">
        <image class="nav-icon" :src="active === item.path ? item.selectedIcon : item.icon" mode="aspectFit" alt="" aria-hidden="true" />
        <text class="nav-label">{{ item.label }}</text>
      </button>
    </view>
  </view>
</template>

<script setup>
import { computed } from 'vue'
const props = defineProps({ active: { type: String, required: true } })

const items = [
  { path: 'pages/table/index', label: '牌桌', icon: '/static/tabbar/table.png', selectedIcon: '/static/tabbar/table-selected.png' },
  { path: 'pages/games/index', label: '牌局', icon: '/static/tabbar/games.png', selectedIcon: '/static/tabbar/games-selected.png' },
  { path: 'pages/stats/index', label: '统计', icon: '/static/tabbar/stats.png', selectedIcon: '/static/tabbar/stats-selected.png' },
  { path: 'pages/profile/index', label: '我的', icon: '/static/tabbar/profile.png', selectedIcon: '/static/tabbar/profile-selected.png' },
]

const activeIndex = computed(() => Math.max(0, items.findIndex(item => item.path === props.active)))
function open(path) { if (path !== props.active) uni.switchTab({ url: `/${path}` }) }
</script>

<style scoped>
.floating-nav {
  position: fixed;
  z-index: 99;
  left: 50%;
  bottom: calc(10px + env(safe-area-inset-bottom));
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 5px;
  width: calc(100vw - 28px);
  max-width: 480px;
  padding: 6px;
  border: 1px solid rgba(226, 220, 207, .92);
  border-radius: 999px;
  background: rgba(255, 253, 249, .92);
  -webkit-backdrop-filter: blur(22px) saturate(1.25);
  backdrop-filter: blur(22px) saturate(1.25);
  box-shadow: 0 14px 36px rgba(16, 48, 34, .16), 0 2px 8px rgba(16, 48, 34, .06), inset 0 1px 0 rgba(255, 255, 255, .9);
  transform: translateX(-50%);
}
.brand {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin-left: 4px;
  color: #F4D591;
  background: linear-gradient(155deg, #1E6A4D, #123B2B);
  border-radius: 50%;
  font-size: 16px;
  font-weight: 900;
  box-shadow: inset 0 1px 0 rgba(255, 244, 211, .32);
}
.divider { flex: none; width: 1px; height: 22px; margin: 0 3px; background: #E2DCCF; }
.nav-links { position: relative; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); flex: 1; min-width: 0; align-items: center; }
.nav-indicator {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 2px;
  width: calc(25% - 4px);
  border-radius: 28px;
  background: linear-gradient(155deg, #217D5B, #175940);
  box-shadow: 0 6px 14px rgba(18, 59, 43, .24), inset 0 1px 0 rgba(255, 248, 225, .28);
  transform: translateX(calc(var(--active-index, 0) * (100% + 4px)));
  transition: transform .32s cubic-bezier(.16, 1, .3, 1);
  pointer-events: none;
  z-index: 0;
}
.nav-link {
  position: relative;
  z-index: 1;
  min-height: 0;
  margin: 0;
  padding: 0;
  border: 0;
  line-height: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  height: 54px;
  color: #52685A;
  background: transparent;
  border-radius: 28px;
  box-shadow: none;
  transition: color .2s ease, transform .18s cubic-bezier(.16, 1, .3, 1);
}
.nav-link:hover:not(.active) { color: #195D43; }
.nav-link:active { transform: scale(.94); }
.nav-link.active { color: #FFFFFF; }
.nav-link.active .nav-icon { animation: nav-icon-pop .34s cubic-bezier(.16, 1, .3, 1) both; }
.nav-icon { display: block; width: 26px; height: 26px; }
.nav-label { display: block; font-size: 12px; font-weight: 700; line-height: 1.1; }
.nav-link:focus-visible { outline: 2px solid #DDAE5F; outline-offset: 2px; }

@keyframes nav-icon-pop {
  0% { transform: scale(.86) translateY(2px); }
  60% { transform: scale(1.08) translateY(-2px); }
  100% { transform: scale(1) translateY(0); }
}
@media (max-width: 390px) {
  .floating-nav { gap: 3px; }
  .brand, .floating-nav > .divider { display: none; }
}
@media (max-width: 330px) {
  .nav-label { font-size: 11px; }
}
@media (prefers-reduced-motion: reduce) {
  .nav-indicator, .nav-link { transition: none; }
  .nav-link.active .nav-icon { animation: none; }
}
</style>
