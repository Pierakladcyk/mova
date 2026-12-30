import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Запрет, который выполняет сам браузер: страница берёт файлы только со своего адреса и не может незаметно
 * отправить что-то на чужой, даже если в библиотеке интерфейса окажется вредный код. Чужие программы, рамки
 * и отправка форм тоже запрещены. Только в собранном приложении: серверу разработки нужны встроенные скрипты.
 * На отдельные потоки (поиск по словарю, офлайн) запрет страницы не действует: там чужие адреса ищет tools/check-build.ts.
 */
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "worker-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');
const policy = (): Plugin => ({
  name: 'mova-policy',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' }],
});

// PWA: работает офлайн, ставится на главный экран. Данные курса и словаря кэшируются service worker'ом.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    policy(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/mova-48.png', 'icons/mova-96.png', 'icons/mova-apple-180.png'],
      manifest: {
        name: 'Мова — тарашкевіца',
        short_name: 'Мова',
        description: 'Вывучэнне беларускай мовы: тарашкевіца ў спрошчаным напісанні',
        lang: 'be',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#FBF8F2',
        theme_color: '#C3192D',
        icons: [
          { src: 'icons/mova-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/mova-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/mova-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,json,txt}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        // напоминания, когда приложение закрыто: public/reminder-sw.js
        importScripts: ['reminder-sw.js'],
      },
    }),
  ],
  server: { port: 5173, strictPort: true },
  // установленное приложение (ярлык на рабочем столе) открывается с http://localhost:1918 (1918 — год учебника).
  // Порт НЕ МЕНЯТЬ: прогресс в браузере привязан к адресу. Слушает только этот компьютер (не сеть).
  preview: { port: 1918, strictPort: true },
  build: { outDir: 'dist', sourcemap: false },
});
