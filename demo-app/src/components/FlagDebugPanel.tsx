import type { DemoFlagKey, FlagsmithSnapshot } from '../lib/flagsmith';
import { RefreshIcon, TerminalIcon } from './Icons';

interface FlagDebugPanelProps {
  snapshot: FlagsmithSnapshot;
  onRefresh: () => void;
}

const TRACKED_FLAGS: DemoFlagKey[] = [
  'new_pricing_ui',
  'promo_banner_text',
  'ai_smart_search',
  'legacy_checkout_v1',
];

export function FlagDebugPanel({ snapshot, onRefresh }: FlagDebugPanelProps) {
  const formattedRefresh = snapshot.lastSuccessAt
    ? new Date(snapshot.lastSuccessAt).toLocaleTimeString()
    : 'Never';
  const personaDisplay =
    snapshot.persona === 'pro' ? 'demo_pro_user' : 'Anonymous';
  const traitDisplay = snapshot.persona === 'pro' ? 'plan=pro' : 'None';

  return (
    <section id="debug" className="section section-subtle">
      <div className="container">
        <div className="section-header">
          <div>
            <div className="section-eyebrow">Developer Inspection Console</div>
            <h2 className="section-title">Flag Debug &amp; SDK Telemetry</h2>
            <p className="section-subtitle">
              Live state synchronized directly from <code>FlagsmithStoreController</code> with zero
              client-side overrides.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onRefresh}
            disabled={snapshot.isFetching || !snapshot.hasEnvKey}
          >
            <RefreshIcon size={14} />
            <span>{snapshot.isFetching ? 'Refreshing...' : 'Refresh Now'}</span>
          </button>
        </div>

        <div className="debug-panel">
          <div className="debug-panel-bar">
            <span className="console-title">
              <TerminalIcon size={14} />
              <span>Endpoint: {snapshot.apiUrl}</span>
            </span>
            <span className="mono">Poll Cadence: {snapshot.pollIntervalMs}ms</span>
          </div>

          <div className="debug-panel-body">
            <div className="debug-meta-grid">
              <div className="debug-stat">
                <div className="debug-stat-label">Persona &amp; Traits</div>
                <div className="debug-stat-value">
                  {personaDisplay}{' '}
                  <span className={snapshot.persona === 'pro' ? 'chip chip-violet mono' : 'chip chip-neutral mono'}>
                    {traitDisplay}
                  </span>
                </div>
              </div>

              <div className="debug-stat">
                <div className="debug-stat-label">Connection State</div>
                <div className="debug-stat-value">
                  {snapshot.status} <span className="mono">({snapshot.source})</span>
                </div>
              </div>

              <div className="debug-stat">
                <div className="debug-stat-label">Data Freshness</div>
                <div className="debug-stat-value">
                  {snapshot.isFromServer ? (
                    <span className="chip chip-ok">Fresh Server Response</span>
                  ) : (
                    <span className="chip chip-warn">Stale / Fallback Cache</span>
                  )}
                </div>
              </div>

              <div className="debug-stat">
                <div className="debug-stat-label">Last Successful Refresh</div>
                <div className="debug-stat-value mono">{formattedRefresh}</div>
              </div>
            </div>

            <div className="table-wrap debug-desktop-table">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Flag Key</th>
                    <th>State</th>
                    <th>Evaluated Value</th>
                    <th>Persona</th>
                    <th>Traits</th>
                    <th>Freshness</th>
                  </tr>
                </thead>
                <tbody>
                  {TRACKED_FLAGS.map((key) => {
                    const flag = snapshot.flags[key];
                    const enabled = Boolean(flag?.enabled);
                    const value =
                      flag?.value !== undefined && flag?.value !== null && flag?.value !== ''
                        ? String(flag.value)
                        : '—';
                    return (
                      <tr key={key}>
                        <td>
                          <code>{key}</code>
                        </td>
                        <td>
                          <span className={enabled ? 'chip chip-ok' : 'chip chip-neutral'}>
                            {enabled ? 'ON' : 'OFF'}
                          </span>
                        </td>
                        <td className="mono">{value}</td>
                        <td>{personaDisplay}</td>
                        <td className="mono">{traitDisplay}</td>
                        <td>
                          <span className={snapshot.isFromServer ? 'chip chip-ok' : 'chip chip-warn'}>
                            {snapshot.isFromServer ? 'Live' : 'Fallback / Cached'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="debug-table-cards">
              {TRACKED_FLAGS.map((key) => {
                const flag = snapshot.flags[key];
                const enabled = Boolean(flag?.enabled);
                const value =
                  flag?.value !== undefined && flag?.value !== null && flag?.value !== ''
                    ? String(flag.value)
                    : '—';
                return (
                  <div key={key} className="debug-mobile-card">
                    <div className="flag-card-top">
                      <code>{key}</code>
                      <span className={enabled ? 'chip chip-ok' : 'chip chip-neutral'}>
                        {enabled ? 'ON' : 'OFF'}
                      </span>
                    </div>
                    <div className="console-row">
                      <span className="console-key">Value</span>
                      <span className="console-val mono">{value}</span>
                    </div>
                    <div className="console-row">
                      <span className="console-key">Persona</span>
                      <span className="console-val">
                        {personaDisplay} ({traitDisplay})
                      </span>
                    </div>
                    <div className="console-row">
                      <span className="console-key">Freshness</span>
                      <span className="console-val">
                        {snapshot.isFromServer ? 'Live' : 'Fallback / Cached'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
