import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: (process.env.VITE_TEMPLE_NAME || '精舍') + '報名系統',
        short_name: '精舍報名',
        description: (process.env.VITE_TEMPLE_NAME || '精舍') + '活動刷卡報名',
        theme_color: '#1e40af',
        background_color: '#f8fafc',
        display: 'fullscreen',
        orientation: 'portrait',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }
        ]
      },
      workbox: {
        // 快取所有靜態資源，讓 PWA 在弱網環境也能運作
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        // 推動看板／分享看板與圖表工具包不預先下載（刷卡平板用不到；點進看板時再線上載入）
        // 檔名規則見下方 build.rollupOptions.output.manualChunks 與 App.jsx 的 React.lazy
        globIgnores: [
          '**/assets/DashboardPage-*.js',
          '**/assets/PublicDashboardPage-*.js',
          '**/assets/DashboardView-*.js',
          '**/assets/chartjs-*.js',
        ],
        // 新版 SW 安裝後立刻接管，不等舊頁面關閉
        skipWaiting: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            // Supabase API 一律走網路，不快取（確保報名狀態即時）
            urlPattern: ({ url }) => url.hostname.includes('supabase.co'),
            handler: 'NetworkOnly',
          }
        ]
      }
    })
  ],
  build: {
    rollupOptions: {
      output: {
        // 圖表工具包固定切成 chartjs-*.js（只有看板頁用到；PWA 預存清單排除這個檔名）
        // 只放 chart.js 本體與它的依賴 @kurkle；react-chartjs-2 不放進來——它依賴 react，
        // 放進來會把 react 一起拉進這個 chunk，變成主程式（刷卡頁）也要靜態載入它（第 3 批曾發生）。
        manualChunks(id) {
          if (/node_modules[\\/](chart\.js|@kurkle)[\\/]/.test(id)) return 'chartjs'
        },
      },
    },
  },
})
