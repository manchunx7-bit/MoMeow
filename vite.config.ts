import { defineConfig } from 'vite';

// Tauri 期望固定端口；开发时 `npm run dev` 也可直接在浏览器里预览宠物（Web 回退模式）
export default defineConfig({
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_*'],
  build: {
    target: 'es2021',
    minify: 'esbuild',
    sourcemap: false,
    rollupOptions: {
      // 主窗口 + 全屏特效层窗口（激光红点、飞行的小鱼干）
      input: { main: 'index.html', panel: 'panel.html', overlay: 'overlay.html' },
    },
  },
});
