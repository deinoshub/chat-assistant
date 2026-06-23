import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TestRequestProvider } from '../api/TestRequestProvider';
import { apiFetch } from '../api/client';
import type { Conversation } from '@chat-assistant/contracts';
import ConversationsPage from './ConversationsPage';

const BASE_URL = 'http://localhost:3000';
const API_KEY = 'ca_test_abc';

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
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
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    </TestRequestProvider>
  );
}

describe('ConversationsPage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  it('renders conversation list', async () => {
    const conv1: Conversation = {
      id: '550e8400-e29b-41d4-a716-446655440001',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      external_user_id: 'user_1',
      channel: null,
      title: null,
      summary: null,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T01:00:00Z',
    };

    const conv2: Conversation = {
      id: '660e8400-e29b-41d4-a716-446655440002',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      external_user_id: 'user_2',
      channel: null,
      title: null,
      summary: null,
      created_at: '2024-01-02T00:00:00Z',
      updated_at: '2024-01-02T01:00:00Z',
    };

    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ conversations: [conv1, conv2], next_cursor: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    render(<ConversationsPage />, { wrapper });

    await waitFor(() => {
      expect(screen.getByText(conv1.external_user_id)).toBeInTheDocument();
    });

    expect(screen.getByText(conv1.external_user_id)).toBeInTheDocument();
    expect(screen.getByText(conv2.external_user_id)).toBeInTheDocument();
    expect(screen.getByText('550e8400')).toBeInTheDocument();
    expect(screen.getByText('660e8400')).toBeInTheDocument();
  });

  it('pagination: clicking "Next page" advances cursor', async () => {
    const conv1: Conversation = {
      id: '550e8400-e29b-41d4-a716-446655440001',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      external_user_id: 'user_1',
      channel: null,
      title: null,
      summary: null,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T01:00:00Z',
    };

    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ conversations: [conv1], next_cursor: '660e8400-e29b-41d4-a716-446655440003' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    render(<ConversationsPage />, { wrapper });

    await waitFor(() => {
      expect(screen.getByText(conv1.external_user_id)).toBeInTheDocument();
    });

    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ conversations: [], next_cursor: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    const nextButton = screen.getByRole('button', { name: /next page/i });
    await userEvent.click(nextButton);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });

    const [, secondInit] = mockFetch.mock.calls[1];
    const secondUrl = String(secondInit === undefined ? mockFetch.mock.calls[1][0] : mockFetch.mock.calls[1][0]);
    expect(secondUrl).toContain('cursor=660e8400-e29b-41d4-a716-446655440003');
  });

  it('shows empty state when no conversations', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ conversations: [], next_cursor: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    render(<ConversationsPage />, { wrapper });

    await waitFor(() => {
      expect(screen.getByText('No conversations yet.')).toBeInTheDocument();
    });
  });
});
