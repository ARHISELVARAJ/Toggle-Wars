import { useEffect, useRef, useState } from 'react';
import type { FlagsmithSnapshot } from '../lib/flagsmith';
import { CheckCircleIcon, CloseIcon, RefreshIcon, ShieldAlertIcon } from './Icons';

interface OutageBannerProps {
  snapshot: FlagsmithSnapshot;
  onRetry: () => void;
}

export function OutageBanner({ snapshot, onRetry }: OutageBannerProps) {
  const prevStatusRef = useRef(snapshot.status);
  const [showRecovered, setShowRecovered] = useState(false);

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = snapshot.status;

    if (prev === 'degraded' && snapshot.status === 'connected' && snapshot.isFromServer) {
      setShowRecovered(true);
      const timer = setTimeout(() => setShowRecovered(false), 5000);
      return () => clearTimeout(timer);
    }

    if (snapshot.status === 'degraded' || snapshot.status === 'config_error') {
      setShowRecovered(false);
    }
    return undefined;
  }, [snapshot.status, snapshot.isFromServer]);

  if (snapshot.status === 'config_error') {
    return (
      <div className="system-banner system-banner-config" role="alert">
        <div className="container system-banner-inner">
          <div className="system-banner-content">
            <ShieldAlertIcon className="system-banner-icon" size={18} />
            <div>
              <span className="system-banner-title">Configuration Required</span>
              <span>{snapshot.lastError}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (snapshot.status === 'degraded') {
    return (
      <div className="system-banner system-banner-degraded" role="alert">
        <div className="container system-banner-inner">
          <div className="system-banner-content">
            <ShieldAlertIcon className="system-banner-icon" size={18} />
            <div>
              <span className="system-banner-title">
                Flagsmith is temporarily unavailable. ToggleStore is continuing with its last-known
                feature configuration.
              </span>
              <span className="system-banner-meta">
                Stale / Fallback Cache active ({snapshot.lastError ?? 'Proxy unreachable'}) ·
                Auto-retrying every {Math.round(snapshot.pollIntervalMs / 1000)}s
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onRetry}
            disabled={snapshot.isFetching}
          >
            <RefreshIcon size={14} />
            <span>{snapshot.isFetching ? 'Retrying...' : 'Retry Now'}</span>
          </button>
        </div>
      </div>
    );
  }

  if (showRecovered && snapshot.status === 'connected' && snapshot.isFromServer) {
    return (
      <div className="system-banner system-banner-recovered" role="status" aria-live="polite">
        <div className="container system-banner-inner">
          <div className="system-banner-content">
            <CheckCircleIcon className="system-banner-icon" size={18} />
            <div>
              <span className="system-banner-title">Connection Restored</span>
              <span>Fresh feature flag data received from Flagsmith.</span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowRecovered(false)}
            aria-label="Dismiss recovery notice"
          >
            <CloseIcon size={14} />
          </button>
        </div>
      </div>
    );
  }

  return null;
}
