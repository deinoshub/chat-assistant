import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useRequest } from '../api/RequestContext';
import { useHealthCheck } from '../api/hooks/useHealthCheck';
import './HealthPage.css';

/**
 * Service health endpoints can be configured at build time via Vite env vars:
 *   VITE_RETRIEVAL_BASE_URL  -> defaults to window.__RETRIEVAL_BASE_URL or http://localhost:3001
 *   VITE_INGESTION_BASE_URL  -> defaults to window.__INGESTION_BASE_URL or http://localhost:3002
 */
const retrievalServiceBaseUrl: string =
  import.meta.env.VITE_RETRIEVAL_BASE_URL ||
  window.__RETRIEVAL_BASE_URL ||
  'http://localhost:3001';

const ingestionWorkerBaseUrl: string =
  import.meta.env.VITE_INGESTION_BASE_URL ||
  window.__INGESTION_BASE_URL ||
  'http://localhost:3002';

interface ServiceConfig {
  name: string;
  baseUrl: string;
}

function ServiceHealthCard({ service }: { service: ServiceConfig }): JSX.Element {
  const health = useHealthCheck(service.baseUrl, service.name, 'health');
  const ready = useHealthCheck(service.baseUrl, service.name, 'ready');

  return (
    <div className="health-card" data-service={service.name}>
      <h2>{service.name}</h2>
      <HealthBadge label="/health" result={health.data} isLoading={health.isLoading} />
      <HealthBadge label="/ready" result={ready.data} isLoading={ready.isLoading} />
    </div>
  );
}

function HealthBadge({
  label,
  result,
  isLoading,
}: {
  label: string;
  result?: import('../api/health').HealthCheckResult;
  isLoading: boolean;
}): JSX.Element {
  const status = isLoading ? undefined : result?.status;

  let badgeClass = 'health-badge';
  let dotClass = 'health-dot';
  let text = 'Loading…';

  if (status === 'green') {
    badgeClass += ' health-badge--green';
    dotClass += ' health-dot--green';
    text = 'Healthy';
  } else if (status === 'yellow') {
    badgeClass += ' health-badge--yellow';
    dotClass += ' health-dot--yellow';
    text = 'Degraded';
  } else if (status === 'red') {
    badgeClass += ' health-badge--red';
    dotClass += ' health-dot--red';
    text = 'Down';
  }

  return (
    <div className="health-endpoint">
      <div className="health-endpoint-label">{label}</div>
      <div>
        <span className={badgeClass}>
          {status && <span className={dotClass} />}
          {text}
        </span>
      </div>
      {result?.message && <div className="health-message">{result.message}</div>}
      {result?.latencyMs !== undefined && (
        <div className="health-latency">{result.latencyMs}ms</div>
      )}
    </div>
  );
}

export default function HealthPage(): JSX.Element {
  const { baseUrl, ready } = useRequest();
  const queryClient = useQueryClient();

  const services: ServiceConfig[] = [
    { name: 'chat-api', baseUrl: baseUrl || '' },
    { name: 'retrieval-service', baseUrl: retrievalServiceBaseUrl },
    { name: 'ingestion-worker', baseUrl: ingestionWorkerBaseUrl },
  ];

  const handleRefresh = async () => {
    await queryClient.refetchQueries({ queryKey: ['health'] });
  };

  if (!ready) {
    return (
      <div className="health-page">
        <h1>Service Health</h1>
        <div className="health-cta">
          <p>An API key is required to view service health.</p>
          <Link to="/keys" className="health-cta-button">
            Set API key
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="health-page">
      <div className="health-header">
        <h1>Service Health</h1>
        <button type="button" onClick={handleRefresh}>
          Refresh now
        </button>
      </div>
      <div className="health-grid">
        {services.map((service) => (
          <ServiceHealthCard key={service.name} service={service} />
        ))}
      </div>
    </div>
  );
}
