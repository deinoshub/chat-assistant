import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useConversation } from '../api/hooks/useConversations';
import type { Message, Citation } from '@chat-assistant/contracts';

function formatDate(dateStr: string | undefined): string {
  if (!dateStr) return '—';
  try {
    return new Date(dateStr).toLocaleString();
  } catch {
    return dateStr;
  }
}

function MessageContent({ content }: { content: string }): JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const MAX_LEN = 500;
  const shouldCollapse = content.length > MAX_LEN;
  const displayed = expanded || !shouldCollapse ? content : content.slice(0, MAX_LEN) + '…';

  return (
    <div style={{ whiteSpace: 'pre-wrap' }}>
      {displayed}
      {shouldCollapse && (
        <button
          onClick={() => setExpanded((e) => !e)}
          style={{
            marginLeft: 8,
            background: 'none',
            border: 'none',
            color: '#0066cc',
            cursor: 'pointer',
            textDecoration: 'underline',
            padding: 0,
            fontSize: 'inherit',
          }}
        >
          {expanded ? 'Collapse' : 'Expand'}
        </button>
      )}
    </div>
  );
}

function CitationItem({ citation }: { citation: Citation }): JSX.Element {
  return (
    <li style={{ marginBottom: 8 }}>
      <div>
        <strong>Document:</strong> {citation.document_id}
      </div>
      <div>
        <strong>Score:</strong> {citation.score.toFixed(4)}
      </div>
      {citation.snippet && (
        <div style={{ fontStyle: 'italic', color: '#555' }}>{citation.snippet}</div>
      )}
    </li>
  );
}

function MessageItem({ message }: { message: Message }): JSX.Element {
  return (
    <div
      style={{
        marginBottom: 16,
        padding: 12,
        border: '1px solid #ddd',
        borderRadius: 4,
        background: message.role === 'assistant' ? '#f7f7f7' : '#fff',
      }}
    >
      <div style={{ fontWeight: 'bold', marginBottom: 8, textTransform: 'uppercase', fontSize: 12 }}>
        {message.role}
      </div>
      <MessageContent content={message.content} />
      {message.citations && message.citations.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontWeight: 'bold', fontSize: 12, marginBottom: 4 }}>Citations</div>
          <ul style={{ paddingLeft: 20, margin: 0 }}>
            {message.citations.map((citation) => (
              <CitationItem key={citation.chunk_id} citation={citation} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function ConversationDetailPage(): JSX.Element {
  const { id } = useParams<{ id: string }>();
  const { data, isLoading, error } = useConversation(id);

  if (isLoading) {
    return (
      <div>
        <h1>Conversation Detail</h1>
        <p>Loading…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <h1>Conversation Detail</h1>
        <p role="alert" style={{ color: 'crimson' }}>
          {error.message}
        </p>
        <Link to="/conversations">Back to conversations</Link>
      </div>
    );
  }

  if (!data) {
    return (
      <div>
        <h1>Conversation Detail</h1>
        <p>Conversation not found.</p>
        <Link to="/conversations">Back to conversations</Link>
      </div>
    );
  }

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <Link to="/conversations">← Back to conversations</Link>
      </div>

      <h1>Conversation Detail</h1>

      <div style={{ marginBottom: 24 }}>
        <div>
          <strong>ID:</strong> {data.id}
        </div>
        <div>
          <strong>External User ID:</strong> {data.external_user_id}
        </div>
        <div>
          <strong>Created:</strong> {formatDate(data.created_at)}
        </div>
      </div>

      <h2>Messages</h2>
      {data.messages.length === 0 ? (
        <p>No messages in this conversation.</p>
      ) : (
        <div>
          {data.messages.map((message) => (
            <MessageItem key={message.id} message={message} />
          ))}
        </div>
      )}
    </div>
  );
}
