const memoryFallback = new Map();

export function safeGetItem(key) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Fall back to in-memory storage when localStorage is blocked
  }
  return memoryFallback.has(key) ? memoryFallback.get(key) : null;
}

export function safeSetItem(key, value) {
  const serialized = String(value);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, serialized);
      return;
    }
  } catch {
    // Fall back to in-memory storage when localStorage is blocked
  }
  memoryFallback.set(key, serialized);
}
