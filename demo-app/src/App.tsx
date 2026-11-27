import { useState } from 'react';
import { useFlagsmithStore } from './lib/flagsmith';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PromoBanner } from './components/PromoBanner';
import { OutageBanner } from './components/OutageBanner';
import { Navbar } from './components/Navbar';
import { SearchCatalog, PRODUCTS, type ProductItem } from './components/SearchCatalog';
import { PricingSection } from './components/PricingSection';
import { CheckoutSection, type CartEntry } from './components/CheckoutSection';
import { FlagDebugPanel } from './components/FlagDebugPanel';

export function App() {
  const { snapshot, switchPersona, refreshNow } = useFlagsmithStore();
  const [cart, setCart] = useState<CartEntry[]>([{ product: PRODUCTS[0], quantity: 1 }]);

  const handleAddToCart = (product: ProductItem) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const handleClearCart = () => setCart([]);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div id="top">
      <ErrorBoundary fallbackTitle="Promo Banner Fallback">
        <PromoBanner isFromServer={snapshot.isFromServer} />
      </ErrorBoundary>

      <OutageBanner snapshot={snapshot} onRetry={refreshNow} />

      <Navbar
        status={snapshot.status}
        isFromServer={snapshot.isFromServer}
        persona={snapshot.persona}
        pendingPersona={snapshot.pendingPersona}
        cartCount={cartCount}
        onSwitchPersona={switchPersona}
      />

      <main>
        <section className="hero">
          <div className="container hero-grid">
            <div>
              <div className="hero-eyebrow">Flagsmith DevEx Suite • Chaos-Resilient Storefront</div>
              <h1>Ship hardware and feature flags without fear of outages.</h1>
              <p>
                ToggleStore is powered by the real Flagsmith JS SDK routed through the local Chaos
                Relay proxy. Toggle flags in Flagsmith or VS Code, switch user traits, or inject
                500 outages to see live graceful degradation.
              </p>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <a href="#catalog" className="btn btn-primary">
                  Browse Catalog
                </a>
                <a href="#debug" className="btn btn-secondary">
                  Inspect Live Flags
                </a>
              </div>
            </div>

            <div className="hero-card">
              <h3>Active Flagsmith Session</h3>
              <ul className="hero-stat-list">
                <li>
                  <span>SDK Endpoint</span>
                  <code>{snapshot.apiUrl}</code>
                </li>
                <li>
                  <span>Persona</span>
                  <strong>{snapshot.persona === 'pro' ? 'Pro (plan=pro)' : 'Anonymous'}</strong>
                </li>
                <li>
                  <span>Poll Cadence</span>
                  <strong>Every {Math.round(snapshot.pollIntervalMs / 1000)}s</strong>
                </li>
                <li>
                  <span>Status</span>
                  <strong>{snapshot.status}</strong>
                </li>
              </ul>
            </div>
          </div>
        </section>

        <ErrorBoundary fallbackTitle="Catalog Fallback">
          <SearchCatalog onAddToCart={handleAddToCart} />
        </ErrorBoundary>

        <ErrorBoundary fallbackTitle="Pricing Fallback">
          <PricingSection />
        </ErrorBoundary>

        <ErrorBoundary fallbackTitle="Checkout Fallback">
          <CheckoutSection cart={cart} onClearCart={handleClearCart} />
        </ErrorBoundary>

        <ErrorBoundary fallbackTitle="Debug Panel Fallback">
          <FlagDebugPanel snapshot={snapshot} onRefresh={refreshNow} />
        </ErrorBoundary>
      </main>
    </div>
  );
}

export default App;
