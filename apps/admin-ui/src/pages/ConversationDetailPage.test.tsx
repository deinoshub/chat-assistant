import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TestRequestProvider } from '../api/TestRequestProvider';
import { apiFetch } from '../api/client';
import type { ConversationWithMessages, Message } from '@chat-assistant/contracts';
import ConversationDetailPage from './ConversationDetailPage';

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
        <MemoryRouter initialEntries={['/conversations/conv_123']}>
          <Routes>
            <Route path="/conversations/:id" element={children} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </TestRequestProvider>
  );
}

describe('ConversationDetailPage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  it('renders message thread', async () => {
    const message1: Message = {
      id: '660e8400-e29b-41d4-a716-446655440001',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      conversation_id: 'conv_123',
      role: 'user',
      content: 'Hello, can you help me?',
      citations: null,
      token_count: 12,
      created_at: '2024-01-01T00:00:00Z',
    };

    const message2: Message = {
      id: '660e8400-e29b-41d4-a716-446655440002',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      conversation_id: 'conv_123',
      role: 'assistant',
      content: 'Sure, I would be happy to help.',
      citations: [
        {
          document_id: '770e8400-e29b-41d4-a716-446655440001',
          chunk_id: '880e8400-e29b-41d4-a716-446655440001',
          document_title: 'Help Guide',
          snippet: 'We are here to help you with your questions.',
          score: 0.95,
        },
      ],
      token_count: 18,
      created_at: '2024-01-01T00:01:00Z',
    };

    const message3: Message = {
      id: '660e8400-e29b-41d4-a716-446655440003',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      conversation_id: 'conv_123',
      role: 'user',
      content: 'Thank you!',
      citations: null,
      token_count: 5,
      created_at: '2024-01-01T00:02:00Z',
    };

    const conversation: ConversationWithMessages = {
      id: 'conv_123',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      external_user_id: 'user_42',
      channel: null,
      title: null,
      summary: null,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:02:00Z',
      messages: [message1, message2, message3],
    };

    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify(conversation), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    render(<ConversationDetailPage />, { wrapper });

    await waitFor(() => {
      expect(screen.getByText('Hello, can you help me?')).toBeInTheDocument();
    });

    expect(screen.getByText('Hello, can you help me?')).toBeInTheDocument();
    expect(screen.getByText('Sure, I would be happy to help.')).toBeInTheDocument();
    expect(screen.getByText('Thank you!')).toBeInTheDocument();
  });

  it('shows citations', async () => {
    const message: Message = {
      id: '660e8400-e29b-41d4-a716-446655440002',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      conversation_id: 'conv_123',
      role: 'assistant',
      content: 'Here is the answer.',
      citations: [
        {
          document_id: '770e8400-e29b-41d4-a716-446655440001',
          chunk_id: '880e8400-e29b-41d4-a716-446655440001',
          document_title: 'Reference Doc',
          snippet: 'This is the relevant snippet.',
          score: 0.92,
        },
      ],
      token_count: 10,
      created_at: '2024-01-01T00:01:00Z',
    };

    const conversation: ConversationWithMessages = {
      id: 'conv_123',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      external_user_id: 'user_42',
      channel: null,
      title: null,
      summary: null,
      created_at: '2024-01-01T00:00:00Z',
      updated_at: '2024-01-01T00:01:00Z',
      messages: [message],
    };

    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify(conversation), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    render(<ConversationDetailPage />, { wrapper });

    await waitFor(() => {
      expect(screen.getByText('Here is the answer.')).toBeInTheDocument();
    });

    expect(screen.getByText('770e8400-e29b-41d4-a716-446655440001')).toBeInTheDocument();
    expect(screen.getByText('0.9200')).toBeInTheDocument();
  });

  it('shows error state on 404', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Conversation not found' }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      })
    );

    render(<ConversationDetailPage />, { wrapper });

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    expect(screen.getByText(/conversation not found/i)).toBeInTheDocument();
  });
});
