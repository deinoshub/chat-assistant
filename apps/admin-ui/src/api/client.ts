import { ApiError } from './errors';
import { loadAuth } from './storage';

export async function apiFetch<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  init?: { body?: unknown; signal?: AbortSignal; baseUrl?: string; apiKey?: string }
): Promise<T> {
  const { baseUrl, apiKey } = init?.baseUrl !== undefined || init?.apiKey !== undefined
    ? { baseUrl: init.baseUrl ?? '', apiKey: init.apiKey ?? '' }
    : loadAuth();

  if (!baseUrl) {
    throw new ApiError(
      'No base URL configured. Open Settings to set the chat-api base URL.',
      0,
      'NO_BASE_URL'
    );
  }

  if (!apiKey) {
    throw new ApiError(
      'No API key configured. Open Settings to set your chat-assistant API key.',
      0,
      'NO_API_KEY'
    );
  }

  const url = `${baseUrl.replace(/\/$/, '')}${path}`;
  const headers = new Headers();
  headers.set('Authorization', `Bearer ${apiKey}`);

  const hasBody = init?.body !== undefined;
  const isFormData = hasBody && init.body instanceof FormData;

  if (hasBody && !isFormData) {
    headers.set('Content-Type', 'application/json');
  }

  const requestInit: RequestInit = {
    method,
    headers,
    signal: init?.signal,
  };

  if (hasBody) {
    requestInit.body = isFormData ? (init.body as FormData) : JSON.stringify(init.body);
  }

  try {
    const response = await fetch(url, requestInit);

    if (response.ok) {
      const data = (await response.json()) as T;
      return data;
    }

    let parsed: { message?: string; code?: string; [key: string]: unknown } = {};
    const contentType = response.headers.get('content-type') ?? '';
    const isJson = contentType.includes('application/json');

    try {
      if (isJson) {
        parsed = (await response.json()) as typeof parsed;
      } else {
        const text = await response.text();
        parsed = { message: text || response.statusText };
      }
    } catch {
      parsed = { message: response.statusText };
    }

    if (response.status === 401) {
      throw new ApiError(
        'Unauthorized — check your API key.',
        401,
        'UNAUTHORIZED',
        parsed
      );
    }

    throw new ApiError(
      parsed.message || response.statusText,
      response.status,
      parsed.code,
      parsed
    );
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    const message = error instanceof Error ? error.message : 'Network error';
    throw new ApiError(message, 0, 'NETWORK_ERROR');
  }
}

export class ApiClient {
  constructor(
    private baseUrl: string,
    private apiKey: string
  ) {}

  fetch<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, init?: { body?: unknown; signal?: AbortSignal }): Promise<T> {
    return apiFetch<T>(method, path, { ...init, baseUrl: this.baseUrl, apiKey: this.apiKey });
  }
}
