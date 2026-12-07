import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('knowsphere_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    if (!config.url?.startsWith('/auth/')) {
      const departmentId = localStorage.getItem('knowsphere_department_id');
      if (departmentId) {
        config.headers['X-Department-Id'] = departmentId;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      // Clear token on 401 Unauthorized
      localStorage.removeItem('knowsphere_token');
    }
    return Promise.reject(error);
  }
);

export default api;
export { api };
