import { useCallback, useRef, useState } from 'react';
import { useRequest } from '../RequestContext';
import { ApiError } from '../errors';
import { parseSseStream } from '../sse';
import type { Citation } from '@chat-assistant/contracts';

export interface ChatStreamState {
  status: 'idle' | 'streaming' | 'done' | 'error';
  tokens: string;
  citations: Citation[];
  finishReason: string | null;
  error: string | null;
  conversationId: string | null;
}

export interface StartChatOptions {
  external_user_id: string;
  conversation_id?: string;
  message: string;
}

export function useChatStream(): {
  start: (options: StartChatOptions) => Promise<void>;
  abort: () => void;
  state: ChatStreamState;
} {
  const { baseUrl, apiKey } = useRequest();
  const abortControllerRef = useRef<AbortController | null>(null);

  const [state, setState] = useState<ChatStreamState>({
    status: 'idle',
    tokens: '',
    citations: [],
    finishReason: null,
    error: null,
    conversationId: null,
  });

  const start = useCallback(
    async (options: StartChatOptions) => {
      if (!apiKey) {
        throw new ApiError(
          'No API key configured. Open Settings to set your chat-assistant API key.',
          0,
          'NO_API_KEY'
        );
      }
      if (!baseUrl) {
        throw new ApiError(
          'No base URL configured. Open Settings to set the chat-api base URL.',
          0,
          'NO_BASE_URL'
        );
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setState({
        status: 'streaming',
        tokens: '',
        citations: [],
        finishReason: null,
        error: null,
        conversationId: null,
      });

      const url = `${baseUrl.replace(/\/$/, '')}/v1/chat`;

      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            external_user_id: options.external_user_id,
            conversation_id: options.conversation_id,
            channel: null,
            message: options.message,
            stream: true,
            metadata: {},
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          let message = `HTTP ${response.status}`;
          try {
            const ct = response.headers.get('content-type') || '';
            if (ct.includes('application/json')) {
              const json = (await response.json()) as { message?: string; code?: string };
              message = json.message || message;
            } else {
              message = (await response.text()) || message;
            }
          } catch {
            // ignore parse errors
          }
          throw new ApiError(message, response.status, 'HTTP_ERROR');
        }

        await parseSseStream(
          response,
          (event) => {
            if (event.event === 'start') {
              const data = event.data as { conversation_id?: string };
              setState((prev) => ({
                ...prev,
                conversationId: data.conversation_id ?? null,
              }));
            } else if (event.event === 'token') {
              const data = event.data as { delta?: string };
              setState((prev) => ({
                ...prev,
                tokens: prev.tokens + (data.delta ?? ''),
              }));
            } else if (event.event === 'done') {
              const data = event.data as {
                finish_reason?: string;
                citations?: Citation[];
              };
              setState((prev) => ({
                ...prev,
                status: 'done',
                finishReason: data.finish_reason ?? null,
                citations: data.citations ?? [],
              }));
            } else if (event.event === 'error') {
              const data = event.data as { message?: string; code?: string };
              setState((prev) => ({
                ...prev,
                status: 'error',
                error: data.message || data.code || 'Stream error',
              }));
            }
          },
          controller.signal
        );
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          setState((prev) => ({
            ...prev,
            status: 'idle',
            error: null,
          }));
          return;
        }

        const message = err instanceof Error ? err.message : 'Stream failed';
        setState((prev) => ({
          ...prev,
          status: 'error',
          error: message,
        }));
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [baseUrl, apiKey]
  );

  const abort = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setState((prev) => ({
      ...prev,
      status: 'idle',
      error: null,
    }));
  }, []);

  return { start, abort, state };
}
