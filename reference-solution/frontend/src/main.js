import { createApp } from 'vue';
import App from './App.vue';
import { apiGet } from './api/client.js';

createApp(App).mount('#app');

// 启动即探测一次健康检查，失败时在控制台给出部署排障提示。
apiGet('/health').catch((err) => {
  console.error('[yunlan] /api/health 探测失败：', err && err.message);
});
