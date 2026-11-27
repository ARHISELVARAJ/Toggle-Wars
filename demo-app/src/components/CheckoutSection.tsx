import { useState, type FormEvent } from 'react';
import { flagsmith } from '../lib/flagsmith';
import type { ProductItem } from './SearchCatalog';

export interface CartEntry {
  product: ProductItem;
  quantity: number;
}

interface CheckoutSectionProps {
  cart: CartEntry[];
  onClearCart: () => void;
}

export function CheckoutSection({ cart, onClearCart }: CheckoutSectionProps) {
  const [customerEmail, setCustomerEmail] = useState('');
  const [orderMessage, setOrderMessage] = useState<string | null>(null);

  const subtotal = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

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
          <span className="checkout-tag checkout-tag-legacy">
            Legacy Checkout v1 (Stale Flag Target)
          </span>
          <h3>Classic Single-Field Checkout</h3>
          <p className="section-subtitle">
            Running deprecated <code>legacy_checkout_v1</code> flow. Ready for 1-click AST cleanup
            in VS Code.
          </p>
          <form onSubmit={handleSubmit} style={{ marginTop: 16, display: 'grid', gap: 12 }}>
            <input
              type="email"
              className="search-input"
              placeholder="Billing email (legacy form)"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
            />
            <button type="submit" className="btn btn-secondary" disabled={cart.length === 0}>
              Submit Legacy Order (${subtotal})
            </button>
          </form>
        </div>
      );
    } else {
      return (
        <div className="checkout-box">
          <span className="checkout-tag checkout-tag-modern">Modern Express Checkout</span>
          <h3>One-Click Express Checkout</h3>
          <p className="section-subtitle">
            Streamlined modern checkout with instant order confirmation.
          </p>
          <form onSubmit={handleSubmit} style={{ marginTop: 16, display: 'grid', gap: 12 }}>
            <input
              type="email"
              className="search-input"
              placeholder="Receipt email address"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
            />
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
            <h2 className="section-title">Checkout</h2>
            <p className="section-subtitle">
              Demonstrates <code>legacy_checkout_v1</code> conditional branching for stale flag
              removal.
            </p>
          </div>
        </div>

        <div className="checkout-grid">
          {renderCheckoutForm()}

          <div className="checkout-box">
            <h3>Cart Summary</h3>
            {cart.length === 0 ? (
              <p className="section-subtitle">Your cart is empty. Add items from the catalog.</p>
            ) : (
              <div className="cart-list" style={{ marginTop: 14 }}>
                {cart.map((entry) => (
                  <div key={entry.product.id} className="cart-item">
                    <div>
                      <strong>{entry.product.name}</strong>
                      <div className="section-subtitle" style={{ marginTop: 2 }}>
                        Qty: {entry.quantity}
                      </div>
                    </div>
                    <strong>${entry.product.price * entry.quantity}</strong>
                  </div>
                ))}
                <div className="cart-item">
                  <strong>Total</strong>
                  <strong>${subtotal}</strong>
                </div>
              </div>
            )}
            {orderMessage && <div className="order-toast">{orderMessage}</div>}
          </div>
        </div>
      </div>
    </section>
  );
}
