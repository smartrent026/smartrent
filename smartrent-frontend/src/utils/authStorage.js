// Safe storage helper supporting both localStorage (Remember me) and sessionStorage

export const IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes
const LAST_ACTIVITY_KEY = 'lastActivityAt';

const getStorageProviders = () => {
  const stores = [];
  try {
    if (typeof window !== 'undefined' && window.localStorage) stores.push(window.localStorage);
  } catch (_) {}
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) stores.push(window.sessionStorage);
  } catch (_) {}
  return stores;
};

const readValidToken = (storage) => {
  try {
    const token = storage.getItem('token');
    if (!token || token === 'undefined' || token === 'null') {
      if (token === 'undefined' || token === 'null') {
        try { storage.removeItem('token'); } catch (_) {}
      }
      return null;
    }
    return token;
  } catch (_) {
    try { storage.removeItem('token'); } catch (_) {}
    return null;
  }
};

const getStorageWithToken = () => {
  for (const storage of getStorageProviders()) {
    if (readValidToken(storage)) return storage;
  }
  return null;
};

export const getStoredUser = () => {
  const activeStorage = getStorageWithToken();
  const candidates = activeStorage ? [activeStorage] : getStorageProviders();

  for (const storage of candidates) {
    try {
      const raw = storage.getItem('user');
      if (!raw || raw === 'undefined' || raw === 'null' || raw === '[object Object]') {
        continue;
      }
      const parsed = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        return parsed;
      }
    } catch (e) {
      console.warn('[authStorage] Invalid user in storage, resetting:', e.message);
      try { storage.removeItem('user'); } catch (_) {}
    }
  }
  return {};
};

export const getStoredToken = () => {
  for (const storage of getStorageProviders()) {
    const token = readValidToken(storage);
    if (token) return token;
  }
  return null;
};

export const setStoredAuth = (token, user, options = {}) => {
  const remember = typeof options === 'boolean' ? options : options?.rememberMe !== false;
  try {
    const target = remember ? window.localStorage : window.sessionStorage;
    const other = remember ? window.sessionStorage : window.localStorage;

    try {
      other.removeItem('token');
      other.removeItem('user');
      other.removeItem(LAST_ACTIVITY_KEY);
    } catch (_) {}

    if (token && token !== 'undefined') {
      target.setItem('token', token);
      target.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
    } else {
      target.removeItem('token');
      target.removeItem(LAST_ACTIVITY_KEY);
    }

    if (user && typeof user === 'object') {
      target.setItem('user', JSON.stringify(user));
    } else {
      target.removeItem('user');
    }
    window.dispatchEvent(new Event('auth-user-updated'));
  } catch (e) {
    console.warn('[authStorage] Failed to store auth:', e.message);
  }
};

export const setStoredUser = (user) => {
  try {
    const target = getStorageWithToken() || window.localStorage;
    if (user && typeof user === 'object') {
      target.setItem('user', JSON.stringify(user));
    } else {
      target.removeItem('user');
    }
    window.dispatchEvent(new Event('auth-user-updated'));
  } catch (e) {
    console.warn('[authStorage] Failed to store user:', e.message);
  }
};

export const touchActivity = () => {
  try {
    const storage = getStorageWithToken();
    if (storage) {
      storage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
    }
  } catch (_) {}
};

export const isSessionIdleExpired = () => {
  try {
    const storage = getStorageWithToken();
    if (!storage) return false;
    const raw = storage.getItem(LAST_ACTIVITY_KEY);
    if (!raw) return false;
    const last = Number(raw);
    if (!Number.isFinite(last)) return false;
    return Date.now() - last >= IDLE_TIMEOUT_MS;
  } catch (_) {
    return false;
  }
};

export const clearStoredAuth = () => {
  for (const storage of getStorageProviders()) {
    try {
      storage.removeItem('token');
      storage.removeItem('user');
      storage.removeItem(LAST_ACTIVITY_KEY);
    } catch (_) {}
  }
  try {
    window.dispatchEvent(new Event('auth-user-updated'));
  } catch (_) {}
};
