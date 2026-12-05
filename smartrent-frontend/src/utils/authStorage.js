// Safe localStorage helper for user authentication state

export const IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes
const LAST_ACTIVITY_KEY = 'lastActivityAt';

export const getStoredUser = () => {
  try {
    const raw = localStorage.getItem('user');
    if (!raw || raw === 'undefined' || raw === 'null' || raw === '[object Object]') {
      return {};
    }
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch (e) {
    console.warn('[authStorage] Invalid user in localStorage, resetting:', e.message);
    try { localStorage.removeItem('user'); } catch (_) {}
    return {};
  }
};

export const getStoredToken = () => {
  try {
    const token = localStorage.getItem('token');
    if (!token || token === 'undefined' || token === 'null') {
      return null;
    }
    return token;
  } catch (e) {
    try { localStorage.removeItem('token'); } catch (_) {}
    return null;
  }
};

export const setStoredAuth = (token, user) => {
  try {
    if (token && token !== 'undefined') {
      localStorage.setItem('token', token);
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
    } else {
      localStorage.removeItem('token');
      localStorage.removeItem(LAST_ACTIVITY_KEY);
    }

    if (user && typeof user === 'object') {
      localStorage.setItem('user', JSON.stringify(user));
    } else {
      localStorage.removeItem('user');
    }
    window.dispatchEvent(new Event('auth-user-updated'));
  } catch (e) {
    console.warn('[authStorage] Failed to store auth:', e.message);
  }
};

export const setStoredUser = (user) => {
  try {
    if (user && typeof user === 'object') {
      localStorage.setItem('user', JSON.stringify(user));
    } else {
      localStorage.removeItem('user');
    }
    window.dispatchEvent(new Event('auth-user-updated'));
  } catch (e) {
    console.warn('[authStorage] Failed to store user:', e.message);
  }
};

export const touchActivity = () => {
  try {
    if (getStoredToken()) {
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
    }
  } catch (_) {}
};

export const isSessionIdleExpired = () => {
  try {
    if (!getStoredToken()) return false;
    const raw = localStorage.getItem(LAST_ACTIVITY_KEY);
    if (!raw) return false;
    const last = Number(raw);
    if (!Number.isFinite(last)) return false;
    return Date.now() - last >= IDLE_TIMEOUT_MS;
  } catch (_) {
    return false;
  }
};

export const clearStoredAuth = () => {
  try {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem(LAST_ACTIVITY_KEY);
    window.dispatchEvent(new Event('auth-user-updated'));
  } catch (_) {}
};
