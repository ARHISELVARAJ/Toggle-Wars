import { useState } from 'react';
import { useFlagsmithStore } from './lib/flagsmith';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PromoBanner } from './components/PromoBanner';
import { OutageBanner } from './components/OutageBanner';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { FeatureFlagsOverview } from './components/FeatureFlagsOverview';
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

  const handleUpdateQuantity = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.product.id === productId ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleClearCart = () => setCart([]);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div id="top">
      <ErrorBoundary fallbackTitle="Announcement Banner Fallback">
        <PromoBanner status={snapshot.status} isFromServer={snapshot.isFromServer} />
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
        <HeroSection snapshot={snapshot} onRefresh={refreshNow} />

        <ErrorBoundary fallbackTitle="Feature Flag Overview Fallback">
          <FeatureFlagsOverview snapshot={snapshot} />
        </ErrorBoundary>

        <ErrorBoundary fallbackTitle="Catalog Fallback">
          <SearchCatalog onAddToCart={handleAddToCart} />
        </ErrorBoundary>

        <ErrorBoundary fallbackTitle="Pricing Fallback">
          <PricingSection />
        </ErrorBoundary>

        <ErrorBoundary fallbackTitle="Checkout Fallback">
          <CheckoutSection
            cart={cart}
            onUpdateQuantity={handleUpdateQuantity}
            onRemoveItem={handleRemoveItem}
            onClearCart={handleClearCart}
          />
        </ErrorBoundary>

        <ErrorBoundary fallbackTitle="Debug Panel Fallback">
          <FlagDebugPanel snapshot={snapshot} onRefresh={refreshNow} />
        </ErrorBoundary>
      </main>

      <footer className="app-footer">
        <div className="container app-footer-inner">
          <span>ToggleStore · Flagsmith DevEx Suite</span>
          <span>
            SDK Endpoint: <code className="mono">{snapshot.apiUrl}</code>
          </span>
        </div>
      </footer>
    </div>
  );
}

export default App;
