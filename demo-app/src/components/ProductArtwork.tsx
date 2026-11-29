interface ProductArtworkProps {
  productId: string;
  category: string;
}

export function ProductArtwork({ productId, category }: ProductArtworkProps) {
  switch (productId) {
    case 'prod-1':
      return (
        <svg viewBox="0 0 240 128" className="product-svg" role="img" aria-label={`${category} hardware illustration`}>
          <rect x="24" y="28" width="192" height="72" rx="10" fill="#0B1120" stroke="#2D3A59" strokeWidth="1.5" />
          <rect x="34" y="38" width="172" height="52" rx="6" fill="#131D35" stroke="#1E293B" />
          <g fill="#263452">
            <rect x="42" y="45" width="16" height="10" rx="2" />
            <rect x="62" y="45" width="16" height="10" rx="2" />
            <rect x="82" y="45" width="16" height="10" rx="2" />
            <rect x="102" y="45" width="16" height="10" rx="2" />
            <rect x="122" y="45" width="16" height="10" rx="2" />
            <rect x="142" y="45" width="16" height="10" rx="2" />
            <rect x="162" y="45" width="16" height="10" rx="2" />
            <rect x="182" y="45" width="16" height="10" rx="2" fill="#6366F1" fillOpacity="0.6" />
            <rect x="42" y="59" width="22" height="10" rx="2" />
            <rect x="68" y="59" width="16" height="10" rx="2" />
            <rect x="88" y="59" width="16" height="10" rx="2" />
            <rect x="108" y="59" width="16" height="10" rx="2" />
            <rect x="128" y="59" width="16" height="10" rx="2" />
            <rect x="148" y="59" width="16" height="10" rx="2" />
            <rect x="168" y="59" width="30" height="10" rx="2" fill="#38BDF8" fillOpacity="0.4" />
            <rect x="42" y="73" width="20" height="10" rx="2" />
            <rect x="66" y="73" width="16" height="10" rx="2" />
            <rect x="86" y="73" width="66" height="10" rx="2" />
            <rect x="156" y="73" width="18" height="10" rx="2" />
            <rect x="178" y="73" width="20" height="10" rx="2" />
          </g>
          <circle cx="192" cy="34" r="2.2" fill="#10B981" />
        </svg>
      );
    case 'prod-2':
      return (
        <svg viewBox="0 0 240 128" className="product-svg" role="img" aria-label={`${category} hardware illustration`}>
          <path d="M72 68V56a48 48 0 0 1 96 0v12" fill="none" stroke="#3B4D75" strokeWidth="6" strokeLinecap="round" />
          <path d="M78 68V56a42 42 0 0 1 84 0v12" fill="none" stroke="#1E293B" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="60" y="64" width="20" height="36" rx="9" fill="#131D35" stroke="#6366F1" strokeWidth="1.5" strokeOpacity="0.7" />
          <rect x="160" y="64" width="20" height="36" rx="9" fill="#131D35" stroke="#6366F1" strokeWidth="1.5" strokeOpacity="0.7" />
          <rect x="76" y="68" width="7" height="28" rx="3.5" fill="#263452" />
          <rect x="157" y="68" width="7" height="28" rx="3.5" fill="#263452" />
          <path d="M106 78c4-6 8-6 12 0s8 6 12 0 6-4 8-1" fill="none" stroke="#38BDF8" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.65" />
          <circle cx="70" cy="82" r="2.5" fill="#10B981" />
        </svg>
      );
    case 'prod-3':
      return (
        <svg viewBox="0 0 240 128" className="product-svg" role="img" aria-label={`${category} hardware illustration`}>
          <rect x="34" y="20" width="172" height="72" rx="8" fill="#0B1120" stroke="#3B4D75" strokeWidth="1.5" />
          <rect x="40" y="26" width="160" height="60" rx="4" fill="#131D35" />
          <rect x="48" y="34" width="44" height="44" rx="3" fill="#0F172A" stroke="#263452" />
          <rect x="98" y="34" width="94" height="20" rx="3" fill="#1A2642" />
          <rect x="98" y="58" width="94" height="20" rx="3" fill="#0F172A" stroke="#263452" />
          <rect x="54" y="42" width="26" height="3" rx="1.5" fill="#6366F1" />
          <rect x="54" y="49" width="32" height="3" rx="1.5" fill="#334155" />
          <rect x="54" y="56" width="22" height="3" rx="1.5" fill="#38BDF8" fillOpacity="0.8" />
          <rect x="106" y="42" width="54" height="4" rx="2" fill="#8B5CF6" fillOpacity="0.7" />
          <path d="M112 92h16v12h-16z" fill="#263452" />
          <rect x="92" y="104" width="56" height="5" rx="2.5" fill="#3B4D75" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 240 128" className="product-svg" role="img" aria-label={`${category} hardware illustration`}>
          <path
            d="M96 96c-12 0-20-9-20-23 0-20 14-44 36-47 16-2 29 9 34 26 5 18 18 27 18 36 0 5-4 8-12 8H96Z"
            fill="#131D35"
            stroke="#3B4D75"
            strokeWidth="1.75"
          />
          <path d="M104 34c8 6 12 18 11 32" fill="none" stroke="#6366F1" strokeWidth="1.75" strokeLinecap="round" />
          <rect x="106" y="44" width="7" height="14" rx="3.5" fill="#38BDF8" fillOpacity="0.8" />
          <circle cx="144" cy="84" r="2.5" fill="#10B981" />
        </svg>
      );
  }
}
