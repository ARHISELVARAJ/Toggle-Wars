import { flagsmith } from '../lib/flagsmith';

interface PromoBannerProps {
  isFromServer: boolean;
}

export function PromoBanner({ isFromServer }: PromoBannerProps) {
  const isEnabled = flagsmith.hasFeature('promo_banner_text', { fallback: false });
  if (!isEnabled) {
    return null;
  }

  const rawValue = flagsmith.getValue<string>('promo_banner_text', {
    fallback: 'Welcome to ToggleStore — Live Feature Flag Demo',
  });

  const bannerText =
    typeof rawValue === 'string' && rawValue.trim().length > 0
      ? rawValue
      : 'Welcome to ToggleStore — Live Feature Flag Demo';

  return (
    <div className={`promo-banner ${isFromServer ? '' : 'promo-banner-stale'}`} role="region" aria-label="Promotions">
      <span>{bannerText}</span>
      {!isFromServer && <span className="promo-tag">Cached</span>}
    </div>
  );
}
