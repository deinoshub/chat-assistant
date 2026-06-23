import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TestRequestProvider } from '../api/TestRequestProvider';
import HealthPage from './HealthPage';

const BASE_URL = 'http://localhost:3000';

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
    },
  });
}

function Wrapper({
  children,
  ready = true,
  apiKey = 'ca_test_abc',
}: {
  children: React.ReactNode;
  ready?: boolean;
  apiKey?: string;
}): JSX.Element {
  const [queryClient] = useState(() => createQueryClient());
  return (
    <TestRequestProvider
      value={{
        baseUrl: BASE_URL,
        apiKey,
        ready,
      }}
    >
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    </TestRequestProvider>
  );
}

function mockResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('HealthPage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders all three services with green badges', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockImplementation(() =>
      Promise.resolve(mockResponse({ status: 'ok' }))
    );

    render(<HealthPage />, {
      wrapper: ({ children }) => <Wrapper>{children}</Wrapper>,
    });

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'chat-api' })
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole('heading', { name: 'retrieval-service' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'ingestion-worker' })
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getAllByText('Healthy')).toHaveLength(6);
    });
  });

  it('renders red badge with failure reason when service returns 500', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockImplementation((input) => {
      const url = String(input);
      if (url.includes('localhost:3001')) {
        return Promise.resolve(
          mockResponse({ message: 'Postgres unreachable' }, 500)
        );
      }
      return Promise.resolve(mockResponse({ status: 'ok' }));
    });

    render(<HealthPage />, {
      wrapper: ({ children }) => <Wrapper>{children}</Wrapper>,
    });

    await waitFor(() => {
      expect(screen.getAllByText('Postgres unreachable').length).toBeGreaterThanOrEqual(1);
    });

    const downBadges = screen.getAllByText('Down');
    expect(downBadges.length).toBeGreaterThanOrEqual(1);

    // 6 total endpoints, at least 1 is down
    expect(screen.getAllByText('Healthy').length).toBeLessThan(6);
  });

  it('renders yellow badge for degraded status', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockImplementation((input) => {
      const url = String(input);
      if (url.includes('localhost:3000') && url.endsWith('/ready')) {
        return Promise.resolve(mockResponse({ status: 'degraded' }));
      }
      return Promise.resolve(mockResponse({ status: 'ok' }));
    });

    render(<HealthPage />, {
      wrapper: ({ children }) => <Wrapper>{children}</Wrapper>,
    });

    await waitFor(() => {
      expect(screen.getByText('Degraded')).toBeInTheDocument();
    });

    expect(screen.getAllByText('Healthy')).toHaveLength(5);
  });

  it('shows "Set API key" CTA when no apiKey', () => {
    render(<HealthPage />, {
      wrapper: ({ children }) => (
        <Wrapper ready={false} apiKey="">
          {children}
        </Wrapper>
      ),
    });

    expect(screen.getByText(/an api key is required/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /set api key/i })).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'chat-api' })
    ).not.toBeInTheDocument();
  });

  it('refresh now button triggers refetch', async () => {
    let callCount = 0;
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockImplementation(() => {
      callCount++;
      return Promise.resolve(mockResponse({ status: 'ok' }));
    });

    render(<HealthPage />, {
      wrapper: ({ children }) => <Wrapper>{children}</Wrapper>,
    });

    await waitFor(() => {
      expect(screen.getAllByText('Healthy')).toHaveLength(6);
    });

    const initialCount = callCount;
    expect(initialCount).toBeGreaterThanOrEqual(6);

    const refreshBtn = screen.getByRole('button', { name: /refresh now/i });
    await userEvent.click(refreshBtn);

    await waitFor(() => {
      expect(callCount).toBe(initialCount + 6);
    });
  });
});
