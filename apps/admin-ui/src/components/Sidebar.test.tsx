import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import Sidebar from './Sidebar';

describe('Sidebar', () => {
  it('renders navigation links', () => {
    render(
      <MemoryRouter initialEntries={['/keys']}>
        <Sidebar />
      </MemoryRouter>
    );

    expect(screen.getByText('API Keys')).toBeInTheDocument();
    expect(screen.getByText('Conversations')).toBeInTheDocument();
  });

  it('highlights the active link', () => {
    render(
      <MemoryRouter initialEntries={['/keys']}>
        <Sidebar />
      </MemoryRouter>
    );

    const activeLink = screen.getByText('API Keys');
    expect(activeLink).toHaveClass('active');
  });

  it('navigates when a link is clicked', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/keys']}>
        <Sidebar />
      </MemoryRouter>
    );

    await user.click(screen.getByText('Conversations'));
    const conversationsLink = screen.getByText('Conversations');
    expect(conversationsLink).toHaveClass('active');
  });
});
