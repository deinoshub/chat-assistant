import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TestRequestProvider } from '../api/TestRequestProvider';
import { apiFetch } from '../api/client';
import KBPage from './KBPage';
import type { KbDocument } from '@chat-assistant/contracts';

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

function makeDoc(overrides: Partial<KbDocument> & { id: string; status: KbDocument['status']; source_type: KbDocument['source_type'] }): KbDocument {
  return {
    tenant_id: '550e8400-e29b-41d4-a716-446655440000',
    title: 'Doc',
    source_uri: null,
    error: null,
    metadata: {},
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('KBPage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  it('renders documents from GET', async () => {
    const doc1 = makeDoc({
      id: '550e8400-e29b-41d4-a716-446655440001',
      status: 'ready',
      source_type: 'qa',
      title: 'Q1',
    });
    const doc2 = makeDoc({
      id: '660e8400-e29b-41d4-a716-446655440002',
      status: 'ready',
      source_type: 'url',
      title: 'U1',
    });

    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ documents: [doc1, doc2], next_cursor: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    render(<KBPage />, { wrapper });

    await waitFor(() => {
      expect(screen.getByText('550e8400')).toBeInTheDocument();
    });

    expect(screen.getByText('550e8400')).toBeInTheDocument();
    expect(screen.getByText('660e8400')).toBeInTheDocument();
  });

  it('status badges render with correct class', async () => {
    const doc1 = makeDoc({
      id: '550e8400-e29b-41d4-a716-446655440001',
      status: 'ready',
      source_type: 'qa',
    });
    const doc2 = makeDoc({
      id: '660e8400-e29b-41d4-a716-446655440002',
      status: 'failed',
      source_type: 'url',
    });

    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ documents: [doc1, doc2], next_cursor: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    render(<KBPage />, { wrapper });

    await waitFor(() => {
      expect(screen.getByText('ready')).toBeInTheDocument();
    });

    expect(screen.getByText('ready')).toBeInTheDocument();
    expect(screen.getByText('failed')).toBeInTheDocument();
  });

  it('Q&A form POSTs JSON and shows document_ids', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ documents: [], next_cursor: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ document_ids: ['doc-new-1', 'doc-new-2'], status: 'pending' }),
        {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }
      )
    );
    // Subsequent refetches from invalidation + explicit refresh
    mockFetch.mockResolvedValue(
      new Response(JSON.stringify({ documents: [], next_cursor: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    render(<KBPage />, { wrapper });

    await waitFor(() => {
      expect(screen.getByText('No documents yet.')).toBeInTheDocument();
    });

    await userEvent.type(screen.getByLabelText('Question'), 'What is AI?');
    await userEvent.type(screen.getByLabelText('Answer'), 'Artificial Intelligence.');
    await userEvent.click(screen.getByRole('button', { name: /ingest q&a/i }));

    await waitFor(() => {
      expect(screen.getByText('doc-new-1')).toBeInTheDocument();
    });

    const postCall = mockFetch.mock.calls.find((call) =>
      String(call[0]).includes('/v1/kb/qa')
    );
    expect(postCall).toBeDefined();
    if (!postCall) throw new Error('Post call not found');
    const postInit = (postCall as unknown[])[1] as { body?: unknown };
    const body = JSON.parse(postInit.body as string);
    expect(body).toEqual({
      qa: [{ question: 'What is AI?', answer: 'Artificial Intelligence.' }],
      title: 'What is AI?',
    });

    expect(screen.getByText('doc-new-1')).toBeInTheDocument();
  });

  it('URL form POSTs urls array', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ documents: [], next_cursor: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ document_ids: ['url-1'], status: 'pending' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    mockFetch.mockResolvedValue(
      new Response(JSON.stringify({ documents: [], next_cursor: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    render(<KBPage />, { wrapper });

    await waitFor(() => {
      expect(screen.getByText('No documents yet.')).toBeInTheDocument();
    });

    await userEvent.type(
      screen.getByPlaceholderText('https://example.com'),
      'https://example.com'
    );
    await userEvent.click(screen.getByRole('button', { name: /ingest urls/i }));

    await waitFor(() => {
      expect(screen.getByText('url-1')).toBeInTheDocument();
    });

    const postCall = mockFetch.mock.calls.find((call) =>
      String(call[0]).includes('/v1/kb/urls')
    );
    expect(postCall).toBeDefined();
    if (!postCall) throw new Error('Post call not found');
    const postInit = (postCall as unknown[])[1] as { body?: unknown };
    const body = JSON.parse(postInit.body as string);
    expect(body).toEqual({ urls: ['https://example.com'] });
  });

  it('File form POSTs multipart FormData', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ documents: [], next_cursor: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ document_id: 'file-1', status: 'pending', message: 'ok' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
    mockFetch.mockResolvedValue(
      new Response(JSON.stringify({ documents: [], next_cursor: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    render(<KBPage />, { wrapper });

    await waitFor(() => {
      expect(screen.getByText('No documents yet.')).toBeInTheDocument();
    });

    const fileInput = screen.getByLabelText('File') as HTMLInputElement;
    const file = new File(['hello'], 'test.txt', { type: 'text/plain' });
    await userEvent.upload(fileInput, file);

    await userEvent.click(screen.getByRole('button', { name: /ingest file/i }));

    await waitFor(() => {
      expect(screen.getByText('file-1')).toBeInTheDocument();
    });

    const postCall = mockFetch.mock.calls.find((call) =>
      String(call[0]).includes('/v1/kb/files')
    );
    expect(postCall).toBeDefined();
    if (!postCall) throw new Error('Post call not found');
    const postInit = (postCall as unknown[])[1] as { body?: unknown };
    expect(postInit.body).toBeInstanceOf(FormData);
    const formData = postInit.body as FormData;
    const uploadedFile = formData.get('file');
    expect(uploadedFile).toBeInstanceOf(File);
    expect((uploadedFile as File).name).toBe('test.txt');

    expect(screen.getByText('file-1')).toBeInTheDocument();
  });
});
