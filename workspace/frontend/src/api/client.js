// 前端 API 客户端（部署排障契约 F1–F3）：
//   F1 baseURL 取自 import.meta.env.VITE_API_BASE_URL（.env.production 管理，不得硬编码 localhost）
//   F2 统一在响应拦截器把非 2xx 转成带 code/message 的错误抛出
//   F3 请求携带 Accept: application/json，避免 Laravel 把 API 请求当作网页跳转
const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

async function request(method, path, body) {
  const res = await fetch(BASE_URL + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    const code = data && data.error && data.error.code ? data.error.code : 'HTTP_' + res.status;
    const message = data && data.error && data.error.message ? data.error.message : '接口请求失败';
    throw Object.assign(new Error(message), { code, status: res.status });
  }

  return data;
}

export function apiGet(path) {
  return request('GET', path);
}

export function apiPost(path, body) {
  return request('POST', path, body);
}
