import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RequestProvider } from '../api/RequestContext';
import KeysPage from './KeysPage';

function mockResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function Wrapper({ children }: { children: React.ReactNode }): JSX.Element {
  return (
    <MemoryRouter>
      <RequestProvider>{children}</RequestProvider>
    </MemoryRouter>
  );
}

describe('KeysPage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('first-visit form renders when no apiKey is in localStorage', () => {
    render(
      <Wrapper>
        <KeysPage />
      </Wrapper>
    );

    expect(screen.getByLabelText(/base url/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/api key/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /test connection/i })).toBeInTheDocument();
  });

  it('test connection success persists auth and shows manage view', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(mockResponse({ keys: [] })); // test call
    mockFetch.mockResolvedValueOnce(mockResponse({ keys: [] })); // list after connect

    render(
      <Wrapper>
        <KeysPage />
      </Wrapper>
    );

    fireEvent.change(screen.getByLabelText(/base url/i), {
      target: { value: 'http://localhost:3000' },
    });
    fireEvent.change(screen.getByLabelText(/api key/i), {
      target: { value: 'ca_test_abc123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /test connection/i }));

    await waitFor(() => {
      expect(screen.getByText(/api keys for current tenant/i)).toBeInTheDocument();
    });

    expect(localStorage.getItem('chat-assistant.baseUrl')).toBe('http://localhost:3000');
    expect(localStorage.getItem('chat-assistant.apiKey')).toBe('ca_test_abc123');
  });

  it('test connection failure shows error and does not persist auth', async () => {
    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(
      mockResponse({ message: 'bad key' }, 401)
    );

    render(
      <Wrapper>
        <KeysPage />
      </Wrapper>
    );

    fireEvent.change(screen.getByLabelText(/base url/i), {
      target: { value: 'http://localhost:3000' },
    });
    fireEvent.change(screen.getByLabelText(/api key/i), {
      target: { value: 'ca_test_bad' },
    });
    fireEvent.click(screen.getByRole('button', { name: /test connection/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/unauthorized/i);
    });

    expect(localStorage.getItem('chat-assistant.baseUrl')).toBeNull();
    expect(localStorage.getItem('chat-assistant.apiKey')).toBeNull();
  });

  it('revoke flow removes key from list', async () => {
    localStorage.setItem('chat-assistant.baseUrl', 'http://localhost:3000');
    localStorage.setItem('chat-assistant.apiKey', 'ca_test_abc123');

    const key1 = {
      id: '550e8400-e29b-41d4-a716-446655440001',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      label: 'Key One',
      scopes: ['read'],
      expires_at: null,
      last_used_at: null,
      created_at: '2024-01-01T00:00:00Z',
    };
    const key2 = {
      id: '550e8400-e29b-41d4-a716-446655440002',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      label: 'Key Two',
      scopes: ['write'],
      expires_at: null,
      last_used_at: null,
      created_at: '2024-01-02T00:00:00Z',
    };

    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(mockResponse({ keys: [key1, key2] })); // initial list
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 204 })); // delete
    mockFetch.mockResolvedValueOnce(mockResponse({ keys: [key2] })); // refreshed list

    vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(
      <Wrapper>
        <KeysPage />
      </Wrapper>
    );

    await waitFor(() => {
      expect(screen.getByText('Key One')).toBeInTheDocument();
    });
    expect(screen.getByText('Key Two')).toBeInTheDocument();

    const rows = screen.getAllByRole('row');
    const row1 = rows.find((r) => r.textContent?.includes('Key One'))!;
    const revokeBtn = within(row1).getByRole('button', { name: /revoke/i });
    fireEvent.click(revokeBtn);

    await waitFor(() => {
      expect(screen.queryByText('Key One')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Key Two')).toBeInTheDocument();
  });

  it('create key shows plaintext once in a copy panel', async () => {
    localStorage.setItem('chat-assistant.baseUrl', 'http://localhost:3000');
    localStorage.setItem('chat-assistant.apiKey', 'ca_test_abc123');

    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn(() => Promise.resolve()),
      },
    });

    const mockFetch = vi.mocked(fetch);
    mockFetch.mockResolvedValueOnce(mockResponse({ keys: [] })); // initial list

    const created = {
      id: '550e8400-e29b-41d4-a716-446655440003',
      tenant_id: '550e8400-e29b-41d4-a716-446655440000',
      label: 'New Key',
      scopes: ['read'],
      expires_at: null,
      last_used_at: null,
      created_at: '2024-01-03T00:00:00Z',
      plaintext_key: 'ca_test_xxx',
    };
    mockFetch.mockResolvedValueOnce(mockResponse(created)); // create
    mockFetch.mockResolvedValueOnce(mockResponse({ keys: [created] })); // refreshed list

    render(
      <Wrapper>
        <KeysPage />
      </Wrapper>
    );

    await waitFor(() => {
      expect(screen.getByText(/no api keys found/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /new key/i }));

    fireEvent.change(screen.getByLabelText(/label/i), {
      target: { value: 'New Key' },
    });

    fireEvent.click(screen.getByRole('button', { name: /^create$/i }));

    await waitFor(() => {
      expect(screen.getByText(/copy this key now/i)).toBeInTheDocument();
    });

    expect(screen.getByText('ca_test_xxx')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /copy/i }));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('ca_test_xxx');

    fireEvent.click(screen.getByRole('button', { name: /i've saved it/i }));
    await waitFor(() => {
      expect(screen.queryByText('ca_test_xxx')).not.toBeInTheDocument();
    });
  });
});
