import { getStoredToken } from './authStorage';

export const API_BASE =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

export const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

export { getStoredToken };

export function getAuthHeaders(extra = {}) {
  const token = getStoredToken();
  return token
    ? { ...extra, Authorization: `Bearer ${token}` }
    : { ...extra };
}

