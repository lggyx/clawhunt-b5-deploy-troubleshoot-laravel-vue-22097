import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// Vue 3 + Vite 配置（部署排障契约 F3）：
//   开发模式把 /api 代理到本机 Laravel（8000 端口），生产构建由
//   .env.production 的 VITE_API_BASE_URL 决定接口地址。
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
  },
});
