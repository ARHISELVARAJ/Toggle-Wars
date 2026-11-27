import { useMemo, useState } from 'react';
import { flagsmith } from '../lib/flagsmith';

export interface ProductItem {
  id: string;
  name: string;
  category: string;
  description: string;
  price: number;
  tags: string[];
}

export const PRODUCTS: ProductItem[] = [
  {
    id: 'prod-1',
    name: 'Chrono Mechanical Keyboard',
    category: 'Workspace',
    description: 'Low-latency wireless hot-swap keyboard built for rapid shipping.',
    price: 149,
    tags: ['ergonomic', 'wireless', 'fast', 'typing', 'developer'],
  },
  {
    id: 'prod-2',
    name: 'Aether Noise-Canceling Headphones',
    category: 'Audio',
    description: 'Studio-grade ANC headphones with 40-hour battery for deep focus.',
    price: 229,
    tags: ['audio', 'focus', 'wireless', 'travel', 'quiet'],
  },
  {
    id: 'prod-3',
    name: 'Pulse 4K Ultrawide Monitor',
    category: 'Displays',
    description: 'Color-calibrated 34-inch curved display with USB-C 90W power delivery.',
    price: 599,
    tags: ['screen', 'coding', 'ergonomic', 'productivity', 'usb-c'],
  },
  {
    id: 'prod-4',
    name: 'Orbit Ergonomic Vertical Mouse',
    category: 'Workspace',
    description: 'Precision optical sensor with wrist-neutral posture contour.',
    price: 79,
    tags: ['ergonomic', 'wireless', 'wrist', 'comfort', 'fast'],
  },
];

interface SearchCatalogProps {
  onAddToCart: (product: ProductItem) => void;
}

export function SearchCatalog({ onAddToCart }: SearchCatalogProps) {
  const [query, setQuery] = useState('');
  const aiSmartSearchEnabled = flagsmith.hasFeature('ai_smart_search', { fallback: false });

  const filteredProducts = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return PRODUCTS;

    if (aiSmartSearchEnabled) {
      const terms = normalized.split(/\s+/).filter(Boolean);
      return PRODUCTS.map((item) => {
        const haystack = `${item.name} ${item.category} ${item.description} ${item.tags.join(' ')}`.toLowerCase();
        const score = terms.reduce((acc, term) => (haystack.includes(term) ? acc + 1 : acc), 0);
        return { item, score };
      })
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((entry) => entry.item);
    }

    return PRODUCTS.filter(
      (item) =>
        item.name.toLowerCase().includes(normalized) ||
        item.category.toLowerCase().includes(normalized)
    );
  }, [query, aiSmartSearchEnabled]);

  return (
    <section id="catalog" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <h2 className="section-title">Developer Gear Catalog</h2>
            <p className="section-subtitle">
              Search and add hardware to your cart. AI semantic matching unlocks for{' '}
              <code>plan=pro</code> users.
            </p>
          </div>
        </div>

        <div className={`search-bar-wrap ${aiSmartSearchEnabled ? 'search-bar-ai' : ''}`}>
          <div className="search-input-row">
            <input
              type="search"
              className="search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                aiSmartSearchEnabled
                  ? 'AI Smart Search: try "ergonomic wireless" or "deep focus"...'
                  : 'Standard Search: filter by product name or category...'
              }
              aria-label="Search products"
            />
            <span className={`search-mode-badge ${aiSmartSearchEnabled ? 'badge-ai' : 'badge-standard'}`}>
              {aiSmartSearchEnabled ? 'AI Smart Search Active' : 'Standard Keyword Search'}
            </span>
          </div>
          <p className="search-hint">
            {aiSmartSearchEnabled
              ? 'Flag `ai_smart_search` is ON: multi-term semantic tag ranking is active.'
              : 'Flag `ai_smart_search` is OFF: switch to Pro User (plan=pro) or enable the flag in Flagsmith.'}
          </p>
        </div>

        <div className="product-grid">
          {filteredProducts.map((product) => (
            <article key={product.id} className="product-card">
              <div>
                <span className="product-category">{product.category}</span>
                <h3>{product.name}</h3>
                <p>{product.description}</p>
              </div>
              <div className="product-footer">
                <span className="product-price">${product.price}</span>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onAddToCart(product)}
                >
                  Add to Cart
                </button>
              </div>
            </article>
          ))}
          {filteredProducts.length === 0 && (
            <p className="section-subtitle">No products matched &ldquo;{query}&rdquo;.</p>
          )}
        </div>
      </div>
    </section>
  );
}
