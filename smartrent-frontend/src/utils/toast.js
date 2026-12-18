const listeners = new Set();
let nextId = 1;

export function showToast(message, type = 'info', durationMs = 4000) {
  const toast = {
    id: nextId++,
    message: String(message || ''),
    type,
    durationMs
  };
  listeners.forEach((fn) => fn(toast));
  return toast.id;
}

export function subscribeToToasts(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

