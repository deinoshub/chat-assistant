import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from './router';
import { RequestProvider } from '../api/RequestContext';
import { AppProviders } from '../api/queryClient';

describe('router', () => {
  it('redirects / to /keys', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <RequestProvider>
          <AppRoutes />
        </RequestProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /API Keys/i })).toBeInTheDocument();
  });

  it('shows ConversationsPage at /conversations', () => {
    render(
      <MemoryRouter initialEntries={['/conversations']}>
        <RequestProvider>
          <AppProviders>
            <AppRoutes />
          </AppProviders>
        </RequestProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /Conversations/i })).toBeInTheDocument();
  });

  it('redirects unknown routes to /keys', () => {
    render(
      <MemoryRouter initialEntries={['/unknown-route']}>
        <RequestProvider>
          <AppRoutes />
        </RequestProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /API Keys/i })).toBeInTheDocument();
  });
});
