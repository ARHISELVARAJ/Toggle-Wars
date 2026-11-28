import { flagsmith, type ConnectionStatus } from '../lib/flagsmith';

interface PromoBannerProps {
  status: ConnectionStatus;
  isFromServer: boolean;
}

const DEFAULT_REMOTE_NOTE = 'Real-time feature delivery active';

function getAnnouncementCopy(status: ConnectionStatus, isFromServer: boolean): {
  indicatorClass: string;
  lead: string;
  detail: string;
} {
  if (status === 'config_error') {
    return {
      indicatorClass: 'announcement-indicator-cached',
      lead: 'TOGGLESTORE SETUP',
      detail: 'Flagsmith environment key required',
    };
  }
  if (status === 'initializing') {
    return {
      indicatorClass: 'announcement-indicator-cached',
      lead: 'TOGGLESTORE SYNCING',
      detail: 'Connecting to Flagsmith SDK',
    };
  }
  if (status === 'degraded' || !isFromServer) {
    return {
      indicatorClass: 'announcement-indicator-degraded',
      lead: 'TOGGLESTORE CACHED',
      detail: 'Serving last-known flags · Auto-recovery active',
    };
  }
  return {
    indicatorClass: 'announcement-indicator-live',
    lead: 'TOGGLESTORE LIVE',
    detail: 'Real-time feature flags · Chaos resilience enabled',
  };
}

export function PromoBanner({ status, isFromServer }: PromoBannerProps) {
  const isPromoEnabled = flagsmith.hasFeature('promo_banner_text', { fallback: false });
  const rawValue = flagsmith.getValue<string>('promo_banner_text', {
    fallback: DEFAULT_REMOTE_NOTE,
  });

  const remoteText =
    typeof rawValue === 'string' && rawValue.trim().length > 0
      ? rawValue.trim()
      : DEFAULT_REMOTE_NOTE;

  const copy = getAnnouncementCopy(status, isFromServer);

  return (
    <div className="announcement-bar" role="region" aria-label="System and Flag Announcement">
      <div className="container announcement-inner">
        <div className="announcement-core">
          <span className={`announcement-indicator ${copy.indicatorClass}`} aria-hidden="true" />
          <span className="announcement-lead">{copy.lead}</span>
          <span className="announcement-sep" aria-hidden="true">
            ·
          </span>
          <span>{copy.detail}</span>
        </div>

        {isPromoEnabled && (
          <div className="announcement-remote">
            <span className="announcement-flag-tag">promo_banner_text</span>
            <span className="announcement-remote-text">{remoteText}</span>
            {!isFromServer && <span className="chip chip-warn">Cached</span>}
          </div>
        )}
      </div>
    </div>
  );
}
