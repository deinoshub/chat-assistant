import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useRequest } from '../api/RequestContext';
import { useChatStream } from '../api/hooks/useChatStream';
import type { Citation } from '@chat-assistant/contracts';
import './ChatPage.css';

export default function ChatPage(): JSX.Element {
  const { ready } = useRequest();
  const { start, abort, state } = useChatStream();

  const [externalUserId, setExternalUserId] = useState('admin-test-user');
  const [conversationId, setConversationId] = useState('');
  const [message, setMessage] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!message.trim()) return;
    await start({
      external_user_id: externalUserId.trim(),
      conversation_id: conversationId.trim() || undefined,
      message: message.trim(),
    });
  }

  function handleClear() {
    abort();
    setMessage('');
  }

  const isStreaming = state.status === 'streaming';

  if (!ready) {
    return (
      <div className="chat-page">
        <h1>Chat Playground</h1>
        <p>
          Set your API key to use the playground.{' '}
          <Link to="/keys">Go to Settings</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="chat-page">
      <h1>Chat Playground</h1>

      <form onSubmit={handleSubmit} className="chat-form">
        <div className="form-group">
          <label htmlFor="external-user-id">External user ID</label>
          <input
            id="external-user-id"
            type="text"
            value={externalUserId}
            onChange={(e) => setExternalUserId(e.target.value)}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="conversation-id">Conversation ID (optional)</label>
          <input
            id="conversation-id"
            type="text"
            value={conversationId}
            onChange={(e) => setConversationId(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label htmlFor="message">Message</label>
          <textarea
            id="message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            required
            rows={4}
          />
        </div>

        <div className="form-actions">
          <button type="submit" disabled={isStreaming}>
            {isStreaming ? 'Streaming…' : 'Send'}
          </button>
          {isStreaming && (
            <button type="button" onClick={abort} className="stop-button">
              Stop
            </button>
          )}
          <button type="button" onClick={handleClear} disabled={isStreaming}>
            Clear
          </button>
        </div>
      </form>

      {(state.tokens || state.status === 'done' || state.status === 'error') && (
        <div className="chat-output">
          {state.tokens && (
            <div className="chat-tokens">
              <h2>Response</h2>
              <pre>{state.tokens}</pre>
            </div>
          )}

          {state.status === 'done' && (
            <div className="chat-meta">
              {state.finishReason && (
                <p className="finish-reason">
                  <strong>Finish reason:</strong> {state.finishReason}
                </p>
              )}
              {state.citations.length > 0 && (
                <div className="citations">
                  <h3>Citations</h3>
                  <ul>
                    {state.citations.map((c: Citation, i: number) => (
                      <li key={`${c.document_id}-${c.chunk_id}-${i}`}>
                        <strong>{c.document_title}</strong>{' '}
                        <span className="citation-score">
                          (score: {c.score.toFixed(2)})
                        </span>
                        <p className="citation-snippet">{c.snippet}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {state.status === 'error' && state.error && (
            <p role="alert" className="alert">
              {state.error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
