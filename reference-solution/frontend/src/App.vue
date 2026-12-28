<template>
  <section class="console">
    <h1>云岚照片云 · 归档控制台</h1>
    <p class="status-line">部署自检：{{ diagStatus }}</p>
    <button type="button" @click="archiveAlbum">归档相册 1</button>
    <p v-if="message" class="message">{{ message }}</p>
  </section>
</template>

<script>
import { apiGet, apiPost } from '../api/client.js';

export default {
  name: 'App',
  data() {
    return { diagStatus: '未检测', message: '' };
  },
  mounted() {
    this.loadDiag();
  },
  methods: {
    async loadDiag() {
      try {
        const data = await apiGet('/diag');
        this.diagStatus = data.status === 'healthy' ? '全部通过' : '存在故障项';
      } catch (err) {
        this.diagStatus = '后端不可达';
      }
    },
    async archiveAlbum() {
      try {
        const data = await apiPost('/tasks', { type: 'album_archive', album_id: 1 });
        this.message = '归档任务已提交，任务 #' + data.item.id;
      } catch (err) {
        this.message = '提交失败：' + (err && err.message);
      }
    },
  },
};
</script>
