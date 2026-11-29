import { useState, type FormEvent } from 'react';
import { flagsmith } from '../lib/flagsmith';
import { CheckCircleIcon, ShoppingBagIcon } from './Icons';
import type { ProductItem } from './SearchCatalog';

export interface CartEntry {
  product: ProductItem;
  quantity: number;
}

interface CheckoutSectionProps {
  cart: CartEntry[];
  onUpdateQuantity: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
}

export function CheckoutSection({
  cart,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
}: CheckoutSectionProps) {
  const [customerEmail, setCustomerEmail] = useState('');
  const [orderMessage, setOrderMessage] = useState<string | null>(null);

  const subtotal = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    const recipient = customerEmail.trim() || 'guest@togglestore.dev';
    setOrderMessage(`Order confirmed ($${subtotal}) for ${recipient}.`);
    onClearCart();
  };

  function renderCheckoutForm() {
    if (flagsmith.hasFeature('legacy_checkout_v1')) {
      return (
        <div className="checkout-box checkout-box-legacy">
          <div style={{ marginBottom: 12 }}>
            <span className="chip chip-warn">Legacy Checkout v1 · Stale Flag Target</span>
          </div>
          <h3 className="pricing-name">Classic Single-Field Checkout</h3>
          <p className="pricing-desc">
            Running deprecated <code>legacy_checkout_v1</code> flow. Targeted for 1-click AST stale
            flag cleanup in VS Code.
          </p>
          <form onSubmit={handleSubmit} className="checkout-form">
            <div>
              <label htmlFor="legacy-checkout-email" className="field-label">
                Billing Email Address
              </label>
              <input
                id="legacy-checkout-email"
                type="email"
                className="search-input"
                placeholder="Billing email (legacy form)"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-secondary" disabled={cart.length === 0}>
              Submit Legacy Order (${subtotal})
            </button>
          </form>
        </div>
      );
    } else {
      return (
        <div className="checkout-box">
          <div style={{ marginBottom: 12 }}>
            <span className="chip chip-ok">Modern Express Checkout</span>
          </div>
          <h3 className="pricing-name">One-Click Express Checkout</h3>
          <p className="pricing-desc">
            Streamlined modern checkout with instant order confirmation.
          </p>
          <form onSubmit={handleSubmit} className="checkout-form">
            <div>
              <label htmlFor="express-checkout-email" className="field-label">
                Receipt Email Address
              </label>
              <input
                id="express-checkout-email"
                type="email"
                className="search-input"
                placeholder="developer@company.com"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={cart.length === 0}>
              Complete Express Order (${subtotal})
            </button>
          </form>
        </div>
      );
    }
  }

  return (
    <section id="checkout" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <div className="section-eyebrow">Order &amp; AST Demo</div>
            <h2 className="section-title">Checkout</h2>
            <p className="section-subtitle">
              Demonstrates <code>legacy_checkout_v1</code> conditional branching while preserving
              live cart state across flag updates and outages.
            </p>
          </div>
        </div>

        <div className="checkout-grid">
          {renderCheckoutForm()}

          <div className="checkout-box">
            <div className="cart-header">
              <h3 className="pricing-name">Cart Summary ({totalItems})</h3>
              {cart.length > 0 && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={onClearCart}>
                  Clear Cart
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="empty-state-card" style={{ padding: '24px 16px' }}>
                <ShoppingBagIcon size={20} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
                <p className="cart-item-name" style={{ margin: '0 0 6px' }}>
                  Your cart is empty
                </p>
                <p className="cart-item-unit" style={{ margin: '0 0 14px' }}>
                  Add developer hardware from the catalog above to test checkout.
                </p>
                <a href="#catalog" className="btn btn-secondary btn-sm">
                  Browse Catalog
                </a>
              </div>
            ) : (
              <>
                <div className="cart-list">
                  {cart.map((entry) => (
                    <div key={entry.product.id} className="cart-item">
                      <div className="cart-item-info">
                        <div className="cart-item-name">{entry.product.name}</div>
                        <div className="cart-item-unit">
                          ${entry.product.price} each ·{' '}
                          <button
                            type="button"
                            onClick={() => onRemoveItem(entry.product.id)}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: 0,
                              color: 'var(--text-secondary)',
                              textDecoration: 'underline',
                              cursor: 'pointer',
                              fontSize: 'inherit',
                            }}
                          >
                            Remove
                          </button>
                        </div>
                      </div>

                      <div className="cart-item-actions">
                        <div className="qty-stepper" aria-label={`Quantity for ${entry.product.name}`}>
                          <button
                            type="button"
                            className="qty-btn"
                            aria-label={`Decrease quantity of ${entry.product.name}`}
                            onClick={() => onUpdateQuantity(entry.product.id, -1)}
                          >
                            −
                          </button>
                          <span className="qty-count">{entry.quantity}</span>
                          <button
                            type="button"
                            className="qty-btn"
                            aria-label={`Increase quantity of ${entry.product.name}`}
                            onClick={() => onUpdateQuantity(entry.product.id, 1)}
                          >
                            +
                          </button>
                        </div>
                        <span className="cart-item-total">${entry.product.price * entry.quantity}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="cart-summary-breakdown">
                  <div className="cart-summary-row">
                    <span>Items ({totalItems})</span>
                    <span>${subtotal}</span>
                  </div>
                  <div className="cart-summary-row">
                    <span>Shipping</span>
                    <span>Free</span>
                  </div>
                  <div className="cart-summary-row cart-summary-total">
                    <span>Total</span>
                    <span>${subtotal}</span>
                  </div>
                </div>
              </>
            )}

            {orderMessage && (
              <div className="order-toast" role="status">
                <CheckCircleIcon size={16} />
                <span>{orderMessage}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
