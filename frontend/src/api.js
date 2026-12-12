import axios from 'axios';

// Live site never falls back to localhost: if VITE_API_URL is missing, use the deployed backend.
const LIVE_API = 'https://cite-hack-api.vercel.app/api';
export const BASE_URL = import.meta.env.VITE_API_URL
  || (['localhost', '127.0.0.1'].includes(window.location.hostname) ? 'http://localhost:5050/api' : LIVE_API);

const api = axios.create({ baseURL: BASE_URL, timeout: 15000 });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Every failure becomes a readable message: server text if any, otherwise a friendly network message.
api.interceptors.response.use(
  (r) => r,
  (error) => {
    const status = error.response?.status;
    if (status === 401 && !error.config?.url?.includes('/auth/')) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (window.location.pathname !== '/login') window.location.href = '/login?expired=1';
    }
    error.message = error.response?.data?.error
      || (error.code === 'ECONNABORTED' ? 'The server is taking too long. Please retry.' : `Cannot reach the server (${BASE_URL}). Check your connection and retry.`);
    error.code2 = error.response?.data?.code;
    error.data = error.response?.data;
    return Promise.reject(error);
  }
);

// Authenticated CSV download (a plain <a href> cannot send the JWT header)
export async function downloadCsv(path, filename) {
  const { data } = await api.get(path, { responseType: 'blob' });
  const url = URL.createObjectURL(data);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

export default api;
