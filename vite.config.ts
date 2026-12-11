import { defineConfig } from 'vite';
import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Tauri 期望固定端口；开发时 `npm run dev` 也可直接在浏览器里预览宠物（Web 回退模式）
export default defineConfig({
  clearScreen: false,
  plugins: [{
    name: 'clean-generated-windows-assets',
    apply(config, { command }) {
      return process.platform === 'win32' && command === 'build' &&
        (config.build?.outDir ?? 'dist') === 'dist' &&
        config.build?.write !== false && config.build?.emptyOutDir !== false;
    },
    async buildEnd(error) {
      // Node 24 on Windows can leave a directory behind after Vite's synchronous
      // recursive removal on a Unicode path. Tauri embeds every file left there.
      if (!error) await rm(fileURLToPath(new URL('./dist/assets', import.meta.url)), { recursive: true, force: true });
    },
  }],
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
