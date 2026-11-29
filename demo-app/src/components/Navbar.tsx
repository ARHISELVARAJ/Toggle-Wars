import { useState } from 'react';
import type { ConnectionStatus, PersonaId } from '../lib/flagsmith';
import { BrandMarkIcon, CloseIcon, MenuIcon } from './Icons';

interface NavbarProps {
  status: ConnectionStatus;
  isFromServer: boolean;
  persona: PersonaId;
  pendingPersona?: PersonaId | null;
  cartCount: number;
  onSwitchPersona: (persona: PersonaId) => void;
}

type NavSectionId = 'flags' | 'catalog' | 'pricing' | 'checkout' | 'debug';

function getStatusLabel(status: ConnectionStatus, isFromServer: boolean): string {
  switch (status) {
    case 'connected':
      return isFromServer ? 'Flagsmith Live' : 'Cached Mode';
    case 'degraded':
      return 'Outage Fallback';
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
  const [activeNav, setActiveNav] = useState<NavSectionId>('catalog');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{ id: NavSectionId; label: string; count?: number }> = [
    { id: 'flags', label: 'Flags' },
    { id: 'catalog', label: 'Catalog' },
    { id: 'pricing', label: 'Pricing' },
    { id: 'checkout', label: 'Checkout', count: cartCount },
    { id: 'debug', label: 'Flag Debug' },
  ];

  const handleNavClick = (id: NavSectionId) => {
    setActiveNav(id);
    setMobileMenuOpen(false);
  };

  const statusLabel = getStatusLabel(status, isFromServer);

  const personaSwitcher = (
    <div className="persona-switcher" role="group" aria-label="User Persona Switcher">
      <button
        type="button"
        disabled={pendingPersona !== null}
        aria-pressed={persona === 'anonymous'}
        className={`persona-btn ${persona === 'anonymous' ? 'active' : ''}`}
        onClick={() => onSwitchPersona('anonymous')}
      >
        <span>{pendingPersona === 'anonymous' ? 'Switching...' : 'Anonymous'}</span>
      </button>
      <button
        type="button"
        disabled={pendingPersona !== null}
        aria-pressed={persona === 'pro'}
        className={`persona-btn ${persona === 'pro' ? 'active pro' : ''}`}
        onClick={() => onSwitchPersona('pro')}
      >
        <span>{pendingPersona === 'pro' ? 'Switching...' : 'Pro User'}</span>
        <span className="persona-trait-tag">plan=pro</span>
      </button>
    </div>
  );

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <a href="#top" className="brand" onClick={() => setActiveNav('catalog')}>
          <span className="brand-mark">
            <BrandMarkIcon size={17} />
          </span>
          <span className="brand-name">ToggleStore</span>
          <span className="brand-suite">DevEx Suite</span>
        </a>

        <nav className="nav-links" aria-label="Storefront sections">
          {navItems.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className={`nav-link ${activeNav === item.id ? 'active' : ''}`}
              onClick={() => handleNavClick(item.id)}
            >
              <span>{item.label}</span>
              {typeof item.count === 'number' && <span className="nav-count">{item.count}</span>}
            </a>
          ))}
        </nav>

        <div className="nav-controls">
          <div
            className={`status-pill status-${status}`}
            title="Flagsmith SDK Connection State"
            aria-label={`Connection status: ${statusLabel}`}
          >
            <span className="status-dot" aria-hidden="true" />
            <span>{statusLabel}</span>
          </div>

          {personaSwitcher}

          <button
            type="button"
            className="mobile-menu-toggle"
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            {mobileMenuOpen ? <CloseIcon size={18} /> : <MenuIcon size={18} />}
          </button>
        </div>
      </div>

      <div className={`mobile-drawer ${mobileMenuOpen ? 'open' : ''}`}>
        <nav className="mobile-drawer-links" aria-label="Mobile navigation">
          {navItems.map((item) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              className={`nav-link ${activeNav === item.id ? 'active' : ''}`}
              onClick={() => handleNavClick(item.id)}
            >
              <span>{item.label}</span>
              {typeof item.count === 'number' && <span className="nav-count">{item.count}</span>}
            </a>
          ))}
        </nav>
        <div className="mobile-drawer-controls">
          <div className={`status-pill status-${status}`}>
            <span className="status-dot" aria-hidden="true" />
            <span>{statusLabel}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
