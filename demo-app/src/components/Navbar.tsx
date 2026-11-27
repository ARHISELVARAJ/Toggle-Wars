import type { ConnectionStatus, PersonaId } from '../lib/flagsmith';

interface NavbarProps {
  status: ConnectionStatus;
  isFromServer: boolean;
  persona: PersonaId;
  pendingPersona?: PersonaId | null;
  cartCount: number;
  onSwitchPersona: (persona: PersonaId) => void;
}

function getStatusLabel(status: ConnectionStatus, isFromServer: boolean): string {
  switch (status) {
    case 'connected':
      return isFromServer ? 'Flagsmith Live' : 'Cached Mode';
    case 'degraded':
      return 'Chaos Outage (Fallback)';
    case 'config_error':
      return 'Missing Config';
    case 'initializing':
    default:
      return 'Connecting...';
  }
}

export function Navbar({
  status,
  isFromServer,
  persona,
  pendingPersona = null,
  cartCount,
  onSwitchPersona,
}: NavbarProps) {
  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <a href="#top" className="brand">
          <span className="brand-mark">TS</span>
          <span>ToggleStore</span>
        </a>

        <nav className="nav-links" aria-label="Storefront sections">
          <a href="#catalog">Catalog</a>
          <a href="#pricing">Pricing</a>
          <a href="#checkout">Checkout ({cartCount})</a>
          <a href="#debug">Flag Debug</a>
        </nav>

        <div className="nav-controls">
          <div className={`status-pill status-${status}`} title="Flagsmith SDK Connection State">
            <span className="status-dot" />
            <span>{getStatusLabel(status, isFromServer)}</span>
          </div>

          <div className="persona-switcher" role="group" aria-label="User Persona Switcher">
            <button
              type="button"
              disabled={pendingPersona !== null}
              className={`persona-btn ${persona === 'anonymous' ? 'active' : ''}`}
              onClick={() => onSwitchPersona('anonymous')}
            >
              {pendingPersona === 'anonymous' ? 'Switching...' : 'Anonymous'}
            </button>
            <button
              type="button"
              disabled={pendingPersona !== null}
              className={`persona-btn ${persona === 'pro' ? 'active pro' : ''}`}
              onClick={() => onSwitchPersona('pro')}
            >
              {pendingPersona === 'pro' ? 'Switching...' : 'Pro User (plan=pro)'}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
