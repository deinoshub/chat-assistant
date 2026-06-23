import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import TopBar from './TopBar';
import { TestRequestProvider } from '../api/TestRequestProvider';
import KeysPage from '../pages/KeysPage';

describe('TopBar', () => {
  it('displays the current baseUrl', () => {
    render(
      <MemoryRouter>
        <TestRequestProvider value={{ baseUrl: 'http://example.com' }}>
          <TopBar />
        </TestRequestProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('http://example.com')).toBeInTheDocument();
  });

  it('shows "No backend configured" when baseUrl is empty', () => {
    render(
      <MemoryRouter>
        <TestRequestProvider value={{ baseUrl: '' }}>
          <TopBar />
        </TestRequestProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('No backend configured')).toBeInTheDocument();
  });

  it('calls clearAuth and navigates to /keys on sign out', async () => {
    const user = userEvent.setup();
    const clearAuth = vi.fn();

    render(
      <MemoryRouter initialEntries={['/chat']}>
        <TestRequestProvider
          value={{ baseUrl: 'http://example.com', clearAuth }}
        >
          <Routes>
            <Route path="/keys" element={<KeysPage />} />
            <Route path="/chat" element={<TopBar />} />
          </Routes>
        </TestRequestProvider>
      </MemoryRouter>
    );

    await user.click(screen.getByText('Sign out'));
    expect(clearAuth).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: /API Keys/i })).toBeInTheDocument();
  });
});
