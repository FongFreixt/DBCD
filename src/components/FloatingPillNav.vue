<template>
  <view class="floating-nav" role="navigation" aria-label="主导航">
    <view class="brand" aria-hidden="true"><text>川</text></view>
    <view class="divider" aria-hidden="true" />
    <view class="nav-links">
      <button v-for="item in items" :key="item.path" class="nav-link" :class="{ active: active === item.path }"
        :aria-label="item.label" :aria-current="active === item.path ? 'page' : undefined" @click="open(item.path)">
        <image class="nav-icon" :src="active === item.path ? item.selectedIcon : item.icon" mode="aspectFit" alt="" aria-hidden="true" />
        <text class="nav-label">{{ item.label }}</text>
      </button>
    </view>
  </view>
</template>

<script setup>
const props = defineProps({ active: { type: String, required: true } })

const items = [
  { path: 'pages/table/index', label: '牌桌', icon: '/static/tabbar/table.png', selectedIcon: '/static/tabbar/table-selected.png' },
  { path: 'pages/games/index', label: '牌局', icon: '/static/tabbar/games.png', selectedIcon: '/static/tabbar/games-selected.png' },
  { path: 'pages/stats/index', label: '统计', icon: '/static/tabbar/stats.png', selectedIcon: '/static/tabbar/stats-selected.png' },
  { path: 'pages/profile/index', label: '我的', icon: '/static/tabbar/profile.png', selectedIcon: '/static/tabbar/profile-selected.png' },
]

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
  border: 1px solid rgba(255, 255, 255, .82);
  border-radius: 999px;
  background: rgba(255, 252, 245, .94);
  -webkit-backdrop-filter: blur(18px);
  backdrop-filter: blur(18px);
  box-shadow: 0 12px 34px rgba(22, 62, 44, .18), 0 2px 8px rgba(22, 62, 44, .08);
  transform: translateX(-50%);
}
.brand { display: flex; flex: none; align-items: center; justify-content: center; width: 31px; height: 31px; margin-left: 4px; color: #F4D591; background: #195D43; border-radius: 50%; font-size: 16px; font-weight: 900; }
.divider { flex: none; width: 1px; height: 26px; margin: 0 3px; background: #D6E1D3; }
.nav-links { display: flex; flex: 1; min-width: 0; align-items: center; gap: 6px; }
.nav-link { min-height: 0; margin: 0; padding: 0; border: 0; line-height: 1; }
.nav-link { display: flex; flex: 1; min-width: 0; flex-direction: column; align-items: center; justify-content: center; gap: 3px; height: 56px; color: #52685A; background: transparent; border-radius: 28px; transition: background .18s ease, transform .18s ease, box-shadow .18s ease; }
.nav-link:hover { background: rgba(25, 93, 67, .09); }
.nav-link:active { background: rgba(25, 93, 67, .16); }
.nav-link.active { color: #fff; background: linear-gradient(160deg, #328360, #195D43); box-shadow: 0 5px 12px rgba(25, 93, 67, .2), inset 0 1px rgba(255, 244, 211, .28); transform: translateY(-4px); }
.nav-link.active:active { background: #195D43; }
.nav-icon { display: block; width: 27px; height: 27px; }
.nav-label { display: block; font-size: 12px; font-weight: 700; line-height: 1.1; }
.nav-link:focus-visible { outline: 2px solid #DDAE5F; outline-offset: 2px; }
@media (max-width: 390px) {
  .floating-nav { gap: 3px; }
  .brand, .floating-nav > .divider { display: none; }
}
@media (max-width: 330px) {
  .nav-label { font-size: 11px; }
}
@media (prefers-reduced-motion: reduce) { .nav-link { transition: none; } }
</style>
