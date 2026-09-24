<template>
  <view class="app-shell">
    <slot />
  </view>
</template>

<style>
page {
  min-height: 100%;
  background: #f5f7f5;
  color: #202820;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

.app-shell {
  min-height: 100vh;
}
</style>
