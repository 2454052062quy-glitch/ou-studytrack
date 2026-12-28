import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      devOptions: {
        enabled: true,
        type: 'module',
      },
      manifest: {
        id: '/',
        name: 'OUMate — Trợ lý sinh viên OU',
        short_name: 'OUMate',
        description:
          'Trợ lý học tập & đời sống sinh viên OU: TKB, Lịch thi, Chuyên cần, LMS, GPA, ĐRL, Pomodoro, Thời tiết & Kẹt xe — chạy offline 0đ trên Android, iPhone và máy tính.',
        theme_color: '#0f172a',
        background_color: '#0b1120',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'any',
        categories: ['education', 'productivity'],
        scope: '/',
        start_url: '/',
        lang: 'vi',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-1024.png',
            sizes: '1024x1024',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
        shortcuts: [
          {
            name: 'Lịch học (TKB)',
            short_name: 'Lịch học',
            description: 'Xem thời khóa biểu tuần và xếp lịch ĐKMH',
            url: '/?tab=schedule',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Deadlines & Tasks',
            short_name: 'Tasks',
            description: 'Theo dõi bài tập LMS và tiến độ deadline',
            url: '/?tab=tasks',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Bảng điểm & GPA',
            short_name: 'GPA',
            description: 'Phân tích bảng điểm và giả lập điểm cuối kỳ',
            url: '/?tab=grades',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Điểm rèn luyện',
            short_name: 'ĐRL',
            description: 'Theo dõi điểm rèn luyện Điều 1–5 và săn sự kiện',
            url: '/?tab=drl',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,woff2}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
});
