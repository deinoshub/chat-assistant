import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useRequest } from '../api/RequestContext';
import {
  useKbDocuments,
  useIngestQa,
  useIngestUrls,
  useIngestFile,
  useDeleteKbDocument,
} from '../api/hooks/useKbDocuments';
import type { KbDocument } from '@chat-assistant/contracts';
import './KBPage.css';

function truncateId(id: string): string {
  return id.length > 8 ? id.slice(0, 8) : id;
}

function formatDate(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleString();
  } catch {
    return dateStr;
  }
}

function getStatusBadgeClass(status: string): string {
  return `badge badge-status badge-status--${status}`;
}

function getSourceBadgeClass(sourceType: string): string {
  return `badge badge-source badge-source--${sourceType}`;
}

export default function KBPage(): JSX.Element {
  const { ready } = useRequest();

  const [statusFilter, setStatusFilter] = useState('');
  const [sourceTypeFilter, setSourceTypeFilter] = useState('');

  const { documents, isLoading, error, refresh } = useKbDocuments({
    status: statusFilter || undefined,
    source_type: sourceTypeFilter || undefined,
    limit: 20,
  });

  const { ingest: ingestQa, isLoading: isIngestingQa } = useIngestQa();
  const { ingest: ingestUrls, isLoading: isIngestingUrls } = useIngestUrls();
  const { ingest: ingestFile, isLoading: isIngestingFile } = useIngestFile();
  const { deleteDoc, isLoading: isDeleting } = useDeleteKbDocument();

  const [qaQuestion, setQaQuestion] = useState('');
  const [qaAnswer, setQaAnswer] = useState('');
  const [qaMetadata, setQaMetadata] = useState('');
  const [qaSuccess, setQaSuccess] = useState<string[] | null>(null);
  const [qaError, setQaError] = useState<string | null>(null);

  const [urlInputs, setUrlInputs] = useState<string[]>(['']);
  const [urlSuccess, setUrlSuccess] = useState<string[] | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileSuccess, setFileSuccess] = useState<string[] | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  if (!ready) {
    return (
      <div className="kb-page">
        <h1>Knowledge Base</h1>
        <p>
          Set your API key to manage documents.{' '}
          <Link to="/keys">Go to Settings</Link>
        </p>
      </div>
    );
  }

  async function handleQaSubmit(e: FormEvent) {
    e.preventDefault();
    setQaSuccess(null);
    setQaError(null);
    try {
      const metadata = qaMetadata.trim() ? JSON.parse(qaMetadata) : undefined;
      const result = await ingestQa({ question: qaQuestion, answer: qaAnswer, metadata });
      setQaSuccess(result.document_ids);
      setQaQuestion('');
      setQaAnswer('');
      setQaMetadata('');
      await refresh();
    } catch (err) {
      setQaError(err instanceof Error ? err.message : 'Failed to ingest Q&A');
    }
  }

  async function handleUrlSubmit(e: FormEvent) {
    e.preventDefault();
    setUrlSuccess(null);
    setUrlError(null);
    const urls = urlInputs.map((u) => u.trim()).filter((u) => u.length > 0);
    if (urls.length === 0) {
      setUrlError('Enter at least one URL');
      return;
    }
    try {
      const result = await ingestUrls({ urls });
      setUrlSuccess(result.document_ids);
      setUrlInputs(['']);
      await refresh();
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Failed to ingest URLs');
    }
  }

  async function handleFileSubmit(e: FormEvent) {
    e.preventDefault();
    setFileSuccess(null);
    setFileError(null);
    if (!selectedFile) {
      setFileError('Select a file');
      return;
    }
    try {
      const result = await ingestFile({ file: selectedFile });
      setFileSuccess(result.document_ids);
      setSelectedFile(null);
      await refresh();
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Failed to ingest file');
    }
  }

  function handleAddUrl() {
    setUrlInputs((prev) => [...prev, '']);
  }

  function handleRemoveUrl(index: number) {
    setUrlInputs((prev) => prev.filter((_, i) => i !== index));
  }

  function handleUrlChange(index: number, value: string) {
    setUrlInputs((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  }

  async function handleDelete(doc: KbDocument) {
    if (!window.confirm(`Delete document ${truncateId(doc.id)}?`)) return;
    try {
      await deleteDoc(doc.id);
      await refresh();
    } catch {
      // Error handling is implicit via refresh or could be shown in UI.
    }
  }

  return (
    <div className="kb-page">
      <h1>Knowledge Base</h1>

      <section className="kb-section">
        <h2>Ingest Q&amp;A</h2>
        <form onSubmit={handleQaSubmit}>
          <div className="form-group">
            <label htmlFor="qa-question">Question</label>
            <textarea
              id="qa-question"
              value={qaQuestion}
              onChange={(e) => setQaQuestion(e.target.value)}
              required
              rows={3}
            />
          </div>
          <div className="form-group">
            <label htmlFor="qa-answer">Answer</label>
            <textarea
              id="qa-answer"
              value={qaAnswer}
              onChange={(e) => setQaAnswer(e.target.value)}
              required
              rows={5}
            />
          </div>
          <div className="form-group">
            <label htmlFor="qa-metadata">Metadata (JSON, optional)</label>
            <textarea
              id="qa-metadata"
              value={qaMetadata}
              onChange={(e) => setQaMetadata(e.target.value)}
              rows={3}
              placeholder='{"category":"faq"}'
            />
          </div>
          <button type="submit" disabled={isIngestingQa}>
            {isIngestingQa ? 'Ingesting…' : 'Ingest Q&A'}
          </button>
          {qaError && <p className="alert">{qaError}</p>}
          {qaSuccess && (
            <div className="callout callout--success">
              <p>Ingested successfully:</p>
              <ul>
                {qaSuccess.map((id) => (
                  <li key={id}>{id}</li>
                ))}
              </ul>
            </div>
          )}
        </form>
      </section>

      <section className="kb-section">
        <h2>Ingest URLs</h2>
        <form onSubmit={handleUrlSubmit}>
          {urlInputs.map((url, index) => (
            <div key={index} className="form-group flex-row">
              <input
                type="url"
                value={url}
                onChange={(e) => handleUrlChange(index, e.target.value)}
                placeholder="https://example.com"
                style={{ flex: 1 }}
              />
              {urlInputs.length > 1 && (
                <button type="button" onClick={() => handleRemoveUrl(index)}>
                  Remove
                </button>
              )}
            </div>
          ))}
          <div className="form-group">
            <button type="button" onClick={handleAddUrl}>
              Add URL
            </button>
          </div>
          <button type="submit" disabled={isIngestingUrls}>
            {isIngestingUrls ? 'Ingesting…' : 'Ingest URLs'}
          </button>
          {urlError && <p className="alert">{urlError}</p>}
          {urlSuccess && (
            <div className="callout callout--success">
              <p>Ingested successfully:</p>
              <ul>
                {urlSuccess.map((id) => (
                  <li key={id}>{id}</li>
                ))}
              </ul>
            </div>
          )}
        </form>
      </section>

      <section className="kb-section">
        <h2>Ingest File</h2>
        <form onSubmit={handleFileSubmit}>
          <div className="form-group">
            <label htmlFor="kb-file">File</label>
            <input
              id="kb-file"
              type="file"
              accept=".pdf,.txt,.md,.html,.csv"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <button type="submit" disabled={isIngestingFile}>
            {isIngestingFile ? 'Ingesting…' : 'Ingest File'}
          </button>
          {fileError && <p className="alert">{fileError}</p>}
          {fileSuccess && (
            <div className="callout callout--success">
              <p>Ingested successfully:</p>
              <ul>
                {fileSuccess.map((id) => (
                  <li key={id}>{id}</li>
                ))}
              </ul>
            </div>
          )}
        </form>
      </section>

      <section className="kb-section">
        <h2>Documents</h2>
        <div className="filters">
          <div className="form-group">
            <label htmlFor="status-filter">Status</label>
            <select
              id="status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All</option>
              <option value="pending">Pending</option>
              <option value="processing">Processing</option>
              <option value="ready">Ready</option>
              <option value="failed">Failed</option>
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="source-type-filter">Source type</label>
            <select
              id="source-type-filter"
              value={sourceTypeFilter}
              onChange={(e) => setSourceTypeFilter(e.target.value)}
            >
              <option value="">All</option>
              <option value="qa">Q&A</option>
              <option value="url">URL</option>
              <option value="file">File</option>
            </select>
          </div>
        </div>

        {isLoading && <p>Loading…</p>}

        {error && (
          <p role="alert" className="alert">
            {error.message}
          </p>
        )}

        {!isLoading && !error && (!documents || documents.length === 0) && (
          <p>No documents yet.</p>
        )}

        {!isLoading && !error && documents && documents.length > 0 && (
          <table className="kb-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Source</th>
                <th>Status</th>
                <th>Created</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {documents.map((doc) => (
                <tr key={doc.id}>
                  <td>
                    <button
                      className="id-button"
                      title="Click to copy"
                      onClick={() => navigator.clipboard.writeText(doc.id)}
                    >
                      {truncateId(doc.id)}
                    </button>
                  </td>
                  <td>
                    <span className={getSourceBadgeClass(doc.source_type)}>
                      {doc.source_type}
                    </span>
                  </td>
                  <td>
                    <span className={getStatusBadgeClass(doc.status)}>
                      {doc.status}
                    </span>
                  </td>
                  <td>{formatDate(doc.created_at)}</td>
                  <td>
                    <button
                      onClick={() => handleDelete(doc)}
                      disabled={isDeleting}
                      className="delete-button"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
