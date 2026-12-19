import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'

/** git 에서 값을 읽는다. git 이 없거나(zip 으로 받음) 이력이 얕으면 빈 값 */
const git = (cmd: string) => {
  try {
    return execSync('git ' + cmd, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return ''
  }
}
/** 버전은 1.0.<커밋 개수>: 커밋할 때마다 자동으로 올라간다. git 정보를 못 읽으면 0 */
const count = git('rev-list --count HEAD') || '0'

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(`1.0.${count}`),
    __APP_COMMIT__: JSON.stringify(git('rev-parse --short HEAD')),
    __APP_BUILT__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png', 'og-image.png'],
      manifest: {
        name: '팀 달력',
        short_name: '팀달력',
        description: '팀 공유 업무·일정 캘린더',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        lang: 'ko',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
    }),
  ],
})
