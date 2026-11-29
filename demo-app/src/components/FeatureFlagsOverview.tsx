import type { DemoFlagKey, FlagsmithSnapshot } from '../lib/flagsmith';
import { ArrowRightIcon, CheckCircleIcon, FlagIcon } from './Icons';

interface FeatureFlagsOverviewProps {
  snapshot: FlagsmithSnapshot;
}

interface FlagMetadata {
  key: DemoFlagKey;
  title: string;
  description: string;
  targetHref: string;
  targetLabel: string;
}

const FLAG_CATALOG: FlagMetadata[] = [
  {
    key: 'new_pricing_ui',
    title: 'Modern Pricing Grid',
    description:
      'Switches the membership section between the modern multi-tier card layout and the legacy comparison table.',
    targetHref: '#pricing',
    targetLabel: 'View Pricing',
  },
  {
    key: 'promo_banner_text',
    title: 'Remote Announcement Config',
    description:
      'Delivers dynamic string configuration from Flagsmith into the top storefront announcement bar.',
    targetHref: '#top',
    targetLabel: 'View Banner',
  },
  {
    key: 'ai_smart_search',
    title: 'AI Semantic Catalog Search',
    description:
      'Unlocks multi-term semantic tag ranking in the hardware catalog for identities carrying plan=pro.',
    targetHref: '#catalog',
    targetLabel: 'Test Search',
  },
  {
    key: 'legacy_checkout_v1',
    title: 'Legacy Checkout Branch',
    description:
      'Controls deprecated checkout branching targeted by FlagGuard CLI and VS Code AST stale-flag cleanup.',
    targetHref: '#checkout',
    targetLabel: 'View Checkout',
  },
];

export function FeatureFlagsOverview({ snapshot }: FeatureFlagsOverviewProps) {
  const personaLabel =
    snapshot.persona === 'pro' ? 'demo_pro_user (plan=pro)' : 'Anonymous';

  return (
    <section id="flags" className="section section-subtle">
      <div className="container">
        <div className="section-header">
          <div>
            <div className="section-eyebrow">Live SDK Evaluation</div>
            <h2 className="section-title">Feature Flag Matrix</h2>
            <p className="section-subtitle">
              Real-time read-only evaluation from the Flagsmith SDK controller. Toggle flags in
              Flagsmith or switch personas in the header to observe instant state changes.
            </p>
          </div>
          <span className={snapshot.isFromServer ? 'chip chip-ok' : 'chip chip-warn'}>
            {snapshot.isFromServer ? 'Fresh Server Evaluation' : 'Serving Cached Fallback'}
          </span>
        </div>

        <div className="flag-grid">
          {FLAG_CATALOG.map((meta) => {
            const flagState = snapshot.flags[meta.key];
            const isEnabled = Boolean(flagState?.enabled);
            const rawVal = flagState?.value;
            const formattedValue =
              rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== ''
                ? String(rawVal)
                : isEnabled
                  ? 'boolean (true)'
                  : 'boolean (false)';

            return (
              <article key={meta.key} className="flag-card">
                <div className="flag-card-top">
                  <div>
                    <div className="flag-key-title">{meta.key}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2 }}>
                      {meta.title}
                    </div>
                  </div>
                  <span className={isEnabled ? 'chip chip-ok' : 'chip chip-neutral'}>
                    {isEnabled ? <CheckCircleIcon size={12} /> : <FlagIcon size={12} />}
                    <span>{isEnabled ? 'ENABLED' : 'DISABLED'}</span>
                  </span>
                </div>

                <p className="flag-desc">{meta.description}</p>

                <div className="flag-meta-row">
                  <div>
                    <span className="flag-meta-label">Evaluated Value</span>
                    <span className="flag-meta-value mono" title={formattedValue}>
                      {formattedValue}
                    </span>
                  </div>
                  <div>
                    <span className="flag-meta-label">Persona</span>
                    <span className="flag-meta-value" title={personaLabel}>
                      {personaLabel}
                    </span>
                  </div>
                  <div>
                    <span className="flag-meta-label">Freshness</span>
                    <span className="flag-meta-value">
                      <span className={snapshot.isFromServer ? 'chip chip-ok' : 'chip chip-warn'}>
                        {snapshot.isFromServer ? 'Fresh' : 'Stale'}
                      </span>
                    </span>
                  </div>
                </div>

                <div className="flag-card-footer">
                  <span>Controlled by Flagsmith</span>
                  <a href={meta.targetHref} className="flag-jump-link">
                    <span>{meta.targetLabel}</span>
                    <ArrowRightIcon size={13} />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
