export const STORAGE_KEYS = {
  baseUrl: 'chat-assistant.baseUrl',
  apiKey: 'chat-assistant.apiKey',
} as const;

function safeGetItem(key: string): string {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) ?? '' : '';
  } catch {
    return '';
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
    }
  } catch {
    // ignore
  }
}

function safeRemoveItem(key: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
}

export function loadBaseUrl(): string {
  return safeGetItem(STORAGE_KEYS.baseUrl);
}

export function saveBaseUrl(url: string): void {
  safeSetItem(STORAGE_KEYS.baseUrl, url);
}

export function clearBaseUrl(): void {
  safeRemoveItem(STORAGE_KEYS.baseUrl);
}

export function loadApiKey(): string {
  return safeGetItem(STORAGE_KEYS.apiKey);
}

export function saveApiKey(key: string): void {
  safeSetItem(STORAGE_KEYS.apiKey, key);
}

export function clearApiKey(): void {
  safeRemoveItem(STORAGE_KEYS.apiKey);
}

export function loadAuth(): { baseUrl: string; apiKey: string } {
  return {
    baseUrl: loadBaseUrl(),
    apiKey: loadApiKey(),
  };
}
