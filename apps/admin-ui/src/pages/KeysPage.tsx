import { useState } from 'react';
import { useRequest } from '../api/RequestContext';
import { apiFetch, ApiError } from '../api';
import { useApiKeys } from '../api/hooks/useApiKeys';
import './KeysPage.css';

const AVAILABLE_SCOPES = ['read', 'write', 'admin'] as const;

function SetupForm(): JSX.Element {
  const { setAuth } = useRequest();
  const [baseUrl, setBaseUrl] = useState('http://localhost:3000');
  const [apiKey, setApiKey] = useState('');
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [testSuccess, setTestSuccess] = useState(false);

  const handleTest = async () => {
    setTesting(true);
    setTestError(null);
    setTestSuccess(false);
    try {
      await apiFetch('GET', '/v1/tenants/me/keys', { baseUrl, apiKey });
      setAuth(baseUrl, apiKey);
      setTestSuccess(true);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Connection failed';
      setTestError(message);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div>
      <h2>Connect to chat-assistant API</h2>
      <div style={{ maxWidth: 480 }}>
        <div className="form-group">
          <label htmlFor="base-url">Base URL</label>
          <input
            id="base-url"
            type="text"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            disabled={testing}
          />
        </div>
        <div className="form-group">
          <label htmlFor="api-key">API Key</label>
          <input
            id="api-key"
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            disabled={testing}
          />
        </div>
        <button onClick={handleTest} disabled={testing || !baseUrl || !apiKey}>
          {testing ? 'Testing…' : 'Test connection'}
        </button>
        {testError && (
          <p role="alert" className="alert">
            {testError}
          </p>
        )}
        {testSuccess && (
          <p role="status" className="status">
            Connected. Loading keys…
          </p>
        )}
      </div>
    </div>
  );
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return 'never';
  try {
    return new Date(dateStr).toLocaleString();
  } catch {
    return dateStr;
  }
}

function ManageKeys(): JSX.Element {
  const { keys, isLoading, error, refresh, createKey, revokeKey } = useApiKeys();
  const [showCreate, setShowCreate] = useState(false);
  const [label, setLabel] = useState('');
  const [scopes, setScopes] = useState<string[]>(['read']);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newPlaintext, setNewPlaintext] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const toggleScope = (scope: string) => {
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleCreate = async () => {
    setCreating(true);
    setCreateError(null);
    setNewPlaintext(null);
    try {
      const response = await createKey(label, scopes);
      setNewPlaintext(response.plaintextKey);
      setLabel('');
      setScopes(['read']);
      await refresh();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Failed to create key';
      setCreateError(message);
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    // eslint-disable-next-line no-alert
    if (!window.confirm('Revoke this API key?')) return;
    try {
      await revokeKey(id);
    } catch {
      // errors are surfaced by the refresh hook state; ignore here
    }
  };

  const handleCopy = async () => {
    if (!newPlaintext) return;
    try {
      await navigator.clipboard.writeText(newPlaintext);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h1>API Keys for current tenant</h1>
        <button onClick={() => setShowCreate((s) => !s)}>{showCreate ? 'Cancel' : '+ New key'}</button>
      </div>

      {showCreate && (
        <div className="panel">
          <h3>Create new API key</h3>
          <div className="form-group">
            <label htmlFor="key-label">Label</label>
            <input
              id="key-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. CI deployment"
              style={{ width: '100%' }}
            />
          </div>
          <div className="form-group checkbox-group">
            <span>Scopes</span>
            <div>
              {AVAILABLE_SCOPES.map((scope) => (
                <label key={scope}>
                  <input
                    type="checkbox"
                    checked={scopes.includes(scope)}
                    onChange={() => toggleScope(scope)}
                  />{' '}
                  {scope}
                </label>
              ))}
            </div>
          </div>
          <button onClick={handleCreate} disabled={creating}>
            {creating ? 'Creating…' : 'Create'}
          </button>
          {createError && (
            <p role="alert" className="alert">
              {createError}
            </p>
          )}
        </div>
      )}

      {newPlaintext && (
        <div className="panel">
          <p>
            <strong>Copy this key now — it won&apos;t be shown again</strong>
          </p>
          <div className="flex-row">
            <code className="key-code">{newPlaintext}</code>
            <button onClick={handleCopy}>{copied ? 'Copied!' : 'Copy'}</button>
          </div>
          <button style={{ marginTop: 8 }} onClick={() => setNewPlaintext(null)}>
            I&apos;ve saved it
          </button>
        </div>
      )}

      {isLoading && <p>Loading…</p>}
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}

      {!isLoading && keys.length === 0 && !error && <p>No API keys found.</p>}

      {keys.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Label</th>
              <th>Scopes</th>
              <th>Created</th>
              <th>Last used</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => (
              <tr key={key.id}>
                <td>{key.label ?? '—'}</td>
                <td>{key.scopes.join(', ')}</td>
                <td>{formatDate(key.created_at)}</td>
                <td>{formatDate(key.last_used_at)}</td>
                <td>
                  <button onClick={() => handleRevoke(key.id)}>Revoke</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default function KeysPage(): JSX.Element {
  const { apiKey } = useRequest();

  return (
    <div className="keys-page">
      <h1>API Keys</h1>
      {!apiKey ? <SetupForm /> : <ManageKeys />}
    </div>
  );
}
