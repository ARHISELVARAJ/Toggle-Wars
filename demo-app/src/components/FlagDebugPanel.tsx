import type { DemoFlagKey, FlagsmithSnapshot } from '../lib/flagsmith';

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

  return (
    <section id="debug" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <h2 className="section-title">Flagsmith SDK Telemetry &amp; Debug Panel</h2>
            <p className="section-subtitle">
              Real-time state from <code>flagsmith</code> JS SDK via{' '}
              <code>{snapshot.apiUrl}</code> (polling every {snapshot.pollIntervalMs}ms).
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onRefresh}
            disabled={snapshot.isFetching || !snapshot.hasEnvKey}
          >
            {snapshot.isFetching ? 'Refreshing...' : 'Refresh Now'}
          </button>
        </div>

        <div className="debug-panel">
          <div className="debug-meta-grid">
            <div className="debug-stat">
              <div className="debug-stat-label">Current Persona</div>
              <div className="debug-stat-value">
                {snapshot.persona === 'pro' ? 'demo_pro_user (plan=pro)' : 'Anonymous'}
              </div>
            </div>

            <div className="debug-stat">
              <div className="debug-stat-label">SDK Connection State</div>
              <div className="debug-stat-value">
                {snapshot.status} ({snapshot.source})
              </div>
            </div>

            <div className="debug-stat">
              <div className="debug-stat-label">Data Freshness</div>
              <div className="debug-stat-value">
                {snapshot.isFromServer ? (
                  <span className="flag-pill flag-pill-on">Fresh Server Response</span>
                ) : (
                  <span className="flag-pill flag-pill-stale">Stale / Fallback Cache</span>
                )}
              </div>
            </div>

            <div className="debug-stat">
              <div className="debug-stat-label">Last Successful Refresh</div>
              <div className="debug-stat-value">{formattedRefresh}</div>
            </div>
          </div>

          <div className="legacy-table-wrap">
            <table className="legacy-table">
              <thead>
                <tr>
                  <th>Flag Key</th>
                  <th>Enabled</th>
                  <th>Value</th>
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
                        <span className={`flag-pill ${enabled ? 'flag-pill-on' : 'flag-pill-off'}`}>
                          {enabled ? 'ON' : 'OFF'}
                        </span>
                      </td>
                      <td>{value}</td>
                      <td>{snapshot.isFromServer ? 'Live' : 'Fallback / Cached'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
