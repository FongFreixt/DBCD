import { createSSRApp } from 'vue'
import App from './App.vue'

export function createApp() {
  const app = createSSRApp(App)
  if (typeof globalThis.window?.__mahjongAppReady === 'function') {
    setTimeout(() => globalThis.window.__mahjongAppReady(), 0)
  }
  return { app }
}
