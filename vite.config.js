import { defineConfig } from 'vite'
import uniModule from '@dcloudio/vite-plugin-uni'

const uni = uniModule.default

export default defineConfig({
  plugins: [uni()],
})
