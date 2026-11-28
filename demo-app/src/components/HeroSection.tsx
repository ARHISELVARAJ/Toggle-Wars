import type { FlagsmithSnapshot } from '../lib/flagsmith';
import { ArrowRightIcon, RefreshIcon, TerminalIcon } from './Icons';

interface HeroSectionProps {
  snapshot: FlagsmithSnapshot;
  onRefresh: () => void;
}

function getConnectionChip(snapshot: FlagsmithSnapshot): { className: string; label: string } {
  switch (snapshot.status) {
    case 'connected':
      return snapshot.isFromServer
        ? { className: 'chip chip-ok', label: 'Connected · Fresh' }
        : { className: 'chip chip-warn', label: 'Connected · Cached' };
    case 'degraded':
      return { className: 'chip chip-err', label: 'Degraded · Outage Fallback' };
    case 'config_error':
      return { className: 'chip chip-warn', label: 'Missing Config' };
    case 'initializing':
    default:
      return { className: 'chip chip-neutral', label: 'Initializing...' };
  }
}

export function HeroSection({ snapshot, onRefresh }: HeroSectionProps) {
  const connectionChip = getConnectionChip(snapshot);
  const lastUpdatedText = snapshot.lastSuccessAt
    ? new Date(snapshot.lastSuccessAt).toLocaleTimeString()
    : 'Awaiting first response';

  return (
    <section className="hero">
      <div className="container hero-grid">
        <div>
          <div className="hero-eyebrow">The Chaos-Resilient Developer Storefront</div>
          <h1>Your storefront. Your flags. Zero panic during outages.</h1>
          <p className="hero-lead">
            Experience real-time feature delivery, persona-based experiences, and graceful
            degradation powered by Flagsmith.
          </p>
          <div className="hero-actions">
            <a href="#catalog" className="btn btn-primary">
              <span>Explore Storefront</span>
              <ArrowRightIcon size={15} />
            </a>
            <a href="#debug" className="btn btn-secondary">
              <TerminalIcon size={15} />
              <span>Inspect Live Flags</span>
            </a>
          </div>
          <div className="hero-tech-strip" aria-label="Platform capabilities">
            <span className="hero-tech-item">
              <span className="hero-tech-dot" aria-hidden="true" />
              Flagsmith JS SDK v7
            </span>
            <span className="hero-tech-item">
              <span className="hero-tech-dot" aria-hidden="true" />
              Chaos Relay Proxy
            </span>
            <span className="hero-tech-item">
              <span className="hero-tech-dot" aria-hidden="true" />
              {Math.round(snapshot.pollIntervalMs / 1000)}s Serialized Polling
            </span>
          </div>
        </div>

        <aside className="console-card" aria-label="Live System Overview">
          <div className="console-header">
            <span className="console-title">
              <TerminalIcon size={14} />
              <span>System Telemetry</span>
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className={connectionChip.className}>{connectionChip.label}</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onRefresh}
                disabled={snapshot.isFetching || !snapshot.hasEnvKey}
                aria-label="Refresh feature flags"
                title="Refresh feature flags"
              >
                <RefreshIcon size={13} />
              </button>
            </div>
          </div>

          <div className="console-body">
            <div className="console-row">
              <span className="console-key">Connection State</span>
              <span className="console-val">
                {snapshot.status} <span className="mono">({snapshot.source})</span>
              </span>
            </div>
            <div className="console-row">
              <span className="console-key">Active Persona</span>
              <span className="console-val">
                {snapshot.persona === 'pro' ? (
                  <span>
                    demo_pro_user <span className="chip chip-violet mono">plan=pro</span>
                  </span>
                ) : (
                  'Anonymous (Environment Default)'
                )}
              </span>
            </div>
            <div className="console-row">
              <span className="console-key">SDK Endpoint</span>
              <code className="console-val">{snapshot.apiUrl}</code>
            </div>
            <div className="console-row">
              <span className="console-key">Polling Interval</span>
              <span className="console-val">
                Every {Math.round(snapshot.pollIntervalMs / 1000)}s ({snapshot.pollIntervalMs}ms)
              </span>
            </div>
            <div className="console-row">
              <span className="console-key">Flag Data Freshness</span>
              <span className="console-val">
                {snapshot.isFromServer ? (
                  <span className="chip chip-ok">Fresh Server Data</span>
                ) : (
                  <span className="chip chip-warn">Stale / Fallback Cache</span>
                )}
              </span>
            </div>
            <div className="console-row">
              <span className="console-key">Last Successful Update</span>
              <span className="console-val mono">{lastUpdatedText}</span>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
