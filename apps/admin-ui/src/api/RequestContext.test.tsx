import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RequestProvider, useRequest } from './RequestContext';

const TestConsumer: React.FC = () => {
  const { baseUrl, apiKey, setAuth, clearAuth, ready } = useRequest();
  return (
    <div>
      <span data-testid="baseUrl">{baseUrl}</span>
      <span data-testid="apiKey">{apiKey}</span>
      <span data-testid="ready">{ready ? 'yes' : 'no'}</span>
      <button onClick={() => setAuth('http://example.com', 'ca_test_xyz')}>Set Auth</button>
      <button onClick={clearAuth}>Clear Auth</button>
    </div>
  );
};

describe('RequestContext', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('useRequest throws outside provider', () => {
    const BadComponent: React.FC = () => {
      useRequest();
      return null;
    };

    expect(() => render(<BadComponent />)).toThrow('useRequest must be used within a <RequestProvider>');
  });

  it('setAuth persists to localStorage', () => {
    render(
      <RequestProvider>
        <TestConsumer />
      </RequestProvider>
    );

    fireEvent.click(screen.getByText('Set Auth'));
    expect(localStorage.getItem('chat-assistant.baseUrl')).toBe('http://example.com');
    expect(localStorage.getItem('chat-assistant.apiKey')).toBe('ca_test_xyz');
    expect(screen.getByTestId('baseUrl').textContent).toBe('http://example.com');
    expect(screen.getByTestId('apiKey').textContent).toBe('ca_test_xyz');
    expect(screen.getByTestId('ready').textContent).toBe('yes');
  });

  it('clearAuth wipes storage', () => {
    localStorage.setItem('chat-assistant.baseUrl', 'http://old.com');
    localStorage.setItem('chat-assistant.apiKey', 'old_key');

    render(
      <RequestProvider>
        <TestConsumer />
      </RequestProvider>
    );

    expect(screen.getByTestId('ready').textContent).toBe('yes');

    fireEvent.click(screen.getByText('Clear Auth'));
    expect(localStorage.getItem('chat-assistant.baseUrl')).toBeNull();
    expect(localStorage.getItem('chat-assistant.apiKey')).toBeNull();
    expect(screen.getByTestId('baseUrl').textContent).toBe('');
    expect(screen.getByTestId('ready').textContent).toBe('no');
  });
});
