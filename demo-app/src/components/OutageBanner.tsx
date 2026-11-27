import type { FlagsmithSnapshot } from '../lib/flagsmith';

interface OutageBannerProps {
  snapshot: FlagsmithSnapshot;
  onRetry: () => void;
}

export function OutageBanner({ snapshot, onRetry }: OutageBannerProps) {
  if (snapshot.status === 'config_error') {
    return (
      <div className="system-banner system-banner-config" role="alert">
        <div>
          <span className="system-banner-title">Configuration Required:</span>
          <span>{snapshot.lastError}</span>
        </div>
      </div>
    );
  }

  if (snapshot.status !== 'degraded') {
    return null;
  }

  return (
    <div className="system-banner system-banner-degraded" role="alert">
      <div>
        <span className="system-banner-title">Chaos Outage Detected:</span>
        <span>
          Flagsmith proxy unreachable or returning errors ({snapshot.lastError ?? 'Network error'}).
          Serving last-known fallback values — not fresh server data. Auto-retrying every{' '}
          {Math.round(snapshot.pollIntervalMs / 1000)}s.
        </span>
      </div>
      <button type="button" className="btn btn-secondary" onClick={onRetry}>
        Retry Now
      </button>
    </div>
  );
}
