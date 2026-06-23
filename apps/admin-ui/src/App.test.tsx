import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App';

describe('App', () => {
  it('renders the routed shell', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: /API Keys/i })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: /Sidebar navigation/i })).toBeInTheDocument();
  });
});
