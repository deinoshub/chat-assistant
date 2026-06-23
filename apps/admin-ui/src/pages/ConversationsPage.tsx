import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useConversations } from '../api/hooks/useConversations';

function truncateId(id: string): string {
  return id.length > 8 ? id.slice(0, 8) : id;
}

function formatLastActivity(dateStr: string | undefined): string {
  if (!dateStr) return '—';
  try {
    return new Date(dateStr).toLocaleString();
  } catch {
    return dateStr;
  }
}

export default function ConversationsPage(): JSX.Element {
  const [externalUserId, setExternalUserId] = useState('');
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const { data, isLoading, error } = useConversations({
    externalUserId: externalUserId || undefined,
    limit: 20,
    cursor,
  });

  const handleNextPage = () => {
    if (data?.nextCursor) {
      setCursor(data.nextCursor);
    }
  };

  const handleFilterChange = (value: string) => {
    setExternalUserId(value);
    setCursor(undefined);
  };

  return (
    <div>
      <h1>Conversations</h1>

      <div style={{ marginBottom: 16 }}>
        <label htmlFor="external-user-filter" style={{ marginRight: 8 }}>
          External user ID:
        </label>
        <input
          id="external-user-filter"
          type="text"
          value={externalUserId}
          onChange={(e) => handleFilterChange(e.target.value)}
          placeholder="Filter by external_user_id"
          style={{ minWidth: 240 }}
        />
      </div>

      {isLoading && <p>Loading…</p>}

      {error && (
        <p role="alert" className="alert" style={{ color: 'crimson' }}>
          {error.message}
        </p>
      )}

      {!isLoading && !error && data?.items.length === 0 && <p>No conversations yet.</p>}

      {!isLoading && !error && data && data.items.length > 0 && (
        <>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid #ccc' }}>
                  ID
                </th>
                <th style={{ textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid #ccc' }}>
                  External User ID
                </th>
                <th style={{ textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid #ccc' }}>
                  Message count
                </th>
                <th style={{ textAlign: 'left', padding: '8px 12px', borderBottom: '1px solid #ccc' }}>
                  Last activity
                </th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((conv) => (
                <tr key={conv.id}>
                  <td style={{ padding: '8px 12px', borderBottom: '1px solid #eee' }}>
                    <Link to={`/conversations/${conv.id}`}>{truncateId(conv.id)}</Link>
                  </td>
                  <td style={{ padding: '8px 12px', borderBottom: '1px solid #eee' }}>
                    {conv.external_user_id}
                  </td>
                  <td style={{ padding: '8px 12px', borderBottom: '1px solid #eee' }}>—</td>
                  <td style={{ padding: '8px 12px', borderBottom: '1px solid #eee' }}>
                    {formatLastActivity(conv.updated_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div style={{ marginTop: 16 }}>
            <button onClick={handleNextPage} disabled={!data.nextCursor}>
              Next page
            </button>
          </div>
        </>
      )}
    </div>
  );
}
