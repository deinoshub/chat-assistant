import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { TestRequestProvider } from '../api/TestRequestProvider';
import { apiFetch } from '../api/client';
import ChatPage from './ChatPage';

const BASE_URL = 'http://localhost:3000';
const API_KEY = 'ca_test_abc';

function createQueryClient() {
  return {};
}

function wrapper({ children }: { children: React.ReactNode }) {
  const boundApiFetch = async <T,>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    init?: { body?: unknown; signal?: AbortSignal }
  ): Promise<T> => {
    return apiFetch<T>(method, path, { ...init, baseUrl: BASE_URL, apiKey: API_KEY });
  };

  return (
    <TestRequestProvider
      value={{
        apiFetch: boundApiFetch as never,
        baseUrl: BASE_URL,
        apiKey: API_KEY,
        ready: true,
      }}
    >
      <MemoryRouter>{children}</MemoryRouter>
    </TestRequestProvider>
  );
}

function makeSseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream' },
  });
}

describe('ChatPage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  it('renders form with default external_user_id', () => {
    render(<ChatPage />, { wrapper });

    const externalUserInput = screen.getByLabelText('External user ID') as HTMLInputElement;
    expect(externalUserInput.value).toBe('admin-test-user');

    expect(screen.getByLabelText('Conversation ID (optional)')).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /send/i })).toBeInTheDocument();
  });

  it('streams tokens on send and accumulates them in the output', async () => {
    const mockFetch = vi.mocked(fetch);

    mockFetch.mockResolvedValueOnce(
      makeSseResponse([
        'event: start\ndata: {"type":"start","conversation_id":"conv-123","message_id":"msg-1","model":"gpt-4o-mini"}\n\n',
        'event: token\ndata: {"type":"token","delta":"Hello"}\n\n',
        'event: token\ndata: {"type":"token","delta":" world"}\n\n',
        'event: done\ndata: {"type":"done","finish_reason":"stop","citations":[],"token_count":2}\n\n',
      ])
    );

    render(<ChatPage />, { wrapper });

    await userEvent.type(screen.getByLabelText('Message'), 'Say hello');
    await userEvent.click(screen.getByRole('button', { name: /send/i }));

    await waitFor(() => {
      expect(screen.getByText('Hello world')).toBeInTheDocument();
    });

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(`${BASE_URL}/v1/chat`);
    expect(init!.method).toBe('POST');
    const headers = init!.headers as Record<string, string>;
    expect(headers['Accept']).toBe('text/event-stream');
    expect(headers['Content-Type']).toBe('application/json');
    expect(headers['Authorization']).toBe(`Bearer ${API_KEY}`);

    const body = JSON.parse(init!.body as string);
    expect(body.stream).toBe(true);
    expect(body.external_user_id).toBe('admin-test-user');
    expect(body.message).toBe('Say hello');

    expect(screen.getByText('Hello world')).toBeInTheDocument();
    expect(screen.getByText(/finish reason:/i)).toBeInTheDocument();
  });

  it('aborts stream when stop is clicked and returns to idle', async () => {
    const mockFetch = vi.mocked(fetch);

    let readCallCount = 0;
    const slowStream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode(
            'event: start\ndata: {"type":"start","conversation_id":"conv-123","message_id":"msg-1","model":"gpt-4o-mini"}\n\n'
          )
        );
        controller.enqueue(
          new TextEncoder().encode(
            'event: token\ndata: {"type":"token","delta":"Hello"}\n\n'
          )
        );
        // Don't close — let the abort happen
      },
      pull() {
        readCallCount++;
        return Promise.resolve();
      },
    });

    mockFetch.mockResolvedValueOnce(
      new Response(slowStream, {
        headers: { 'content-type': 'text/event-stream' },
      })
    );

    render(<ChatPage />, { wrapper });

    await userEvent.type(screen.getByLabelText('Message'), 'Say hello');
    await userEvent.click(screen.getByRole('button', { name: /send/i }));

    await waitFor(() => {
      expect(screen.getByText('Hello')).toBeInTheDocument();
    });

    const stopButton = screen.getByRole('button', { name: /stop/i });
    expect(stopButton).toBeInTheDocument();

    await userEvent.click(stopButton);

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /stop/i })).not.toBeInTheDocument();
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [, init] = mockFetch.mock.calls[0];
    expect(init!.signal).toBeInstanceOf(AbortSignal);
    expect((init!.signal as AbortSignal).aborted).toBe(true);
  });
});
