import { useMemo, useState } from 'react';
import { flagsmith } from '../lib/flagsmith';
import { CloseIcon, SearchIcon, ShoppingBagIcon, SparklesIcon } from './Icons';
import { ProductArtwork } from './ProductArtwork';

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

const CATEGORIES = ['All', ...Array.from(new Set(PRODUCTS.map((p) => p.category)))];

interface SearchCatalogProps {
  onAddToCart: (product: ProductItem) => void;
}

export function SearchCatalog({ onAddToCart }: SearchCatalogProps) {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const aiSmartSearchEnabled = flagsmith.hasFeature('ai_smart_search', { fallback: false });

  const filteredProducts = useMemo(() => {
    const categoryPool =
      activeCategory === 'All'
        ? PRODUCTS
        : PRODUCTS.filter((item) => item.category === activeCategory);

    const normalized = query.trim().toLowerCase();
    if (!normalized) return categoryPool;

    if (aiSmartSearchEnabled) {
      const terms = normalized.split(/\s+/).filter(Boolean);
      return categoryPool
        .map((item) => {
          const haystack = `${item.name} ${item.category} ${item.description} ${item.tags.join(' ')}`.toLowerCase();
          const score = terms.reduce((acc, term) => (haystack.includes(term) ? acc + 1 : acc), 0);
          return { item, score };
        })
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((entry) => entry.item);
    }

    return categoryPool.filter(
      (item) =>
        item.name.toLowerCase().includes(normalized) ||
        item.category.toLowerCase().includes(normalized)
    );
  }, [query, activeCategory, aiSmartSearchEnabled]);

  const handleAdd = (product: ProductItem) => {
    onAddToCart(product);
    setRecentlyAddedId(product.id);
    setTimeout(() => {
      setRecentlyAddedId((prev) => (prev === product.id ? null : prev));
    }, 1100);
  };

  return (
    <section id="catalog" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <div className="section-eyebrow">Hardware Storefront</div>
            <h2 className="section-title">Developer Gear Catalog</h2>
            <p className="section-subtitle">
              Precision developer hardware. Search capabilities adapt dynamically via{' '}
              <code>ai_smart_search</code> for <code>plan=pro</code> identities.
            </p>
          </div>

          <div className="catalog-toolbar" role="group" aria-label="Filter products by category">
            {CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                className={`filter-pill ${activeCategory === category ? 'active' : ''}`}
                aria-pressed={activeCategory === category}
                onClick={() => setActiveCategory(category)}
              >
                {category}
              </button>
            ))}
          </div>
        </div>

        <div className={`search-panel ${aiSmartSearchEnabled ? 'search-panel-ai' : ''}`}>
          <div className="search-input-row">
            <div className="search-field">
              <span className="search-field-icon">
                <SearchIcon size={16} />
              </span>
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
                aria-label="Search developer hardware catalog"
              />
              {query.length > 0 && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setQuery('')}
                  aria-label="Clear search query"
                >
                  <CloseIcon size={14} />
                </button>
              )}
            </div>

            <span className={aiSmartSearchEnabled ? 'chip chip-violet' : 'chip chip-neutral'}>
              {aiSmartSearchEnabled && <SparklesIcon size={13} />}
              <span>
                {aiSmartSearchEnabled ? 'AI Smart Search Active' : 'Standard Keyword Search'}
              </span>
            </span>
          </div>

          <div className="search-footer-hint">
            <span>
              {aiSmartSearchEnabled
                ? 'Flag `ai_smart_search` is enabled: multi-term semantic matching across descriptions and tags is active.'
                : 'AI semantic search is unavailable for the current persona. Switch to Pro User (plan=pro) to unlock semantic tag ranking.'}
            </span>
            <span className="mono">
              Showing {filteredProducts.length} of {PRODUCTS.length} items
            </span>
          </div>
        </div>

        <div className="product-grid">
          {filteredProducts.map((product) => {
            const added = recentlyAddedId === product.id;
            return (
              <article key={product.id} className="product-card">
                <div className="product-media">
                  <ProductArtwork productId={product.id} category={product.category} />
                </div>

                <div className="product-body">
                  <span className="product-category">{product.category}</span>
                  <h3 className="product-title">{product.name}</h3>
                  <p className="product-desc">{product.description}</p>
                  <div className="product-tags" aria-label="Product search tags">
                    {product.tags.slice(0, 3).map((tag) => (
                      <span key={tag} className="product-tag">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="product-footer">
                  <span className="product-price">${product.price}</span>
                  <button
                    type="button"
                    className={`btn btn-sm ${added ? 'btn-secondary' : 'btn-primary'}`}
                    onClick={() => handleAdd(product)}
                  >
                    <ShoppingBagIcon size={14} />
                    <span>{added ? 'Added' : 'Add to Cart'}</span>
                  </button>
                </div>
              </article>
            );
          })}

          {filteredProducts.length === 0 && (
            <div className="empty-state-card">
              <p className="product-title">No matching hardware found</p>
              <p className="section-subtitle" style={{ marginInline: 'auto', marginBottom: 16 }}>
                {aiSmartSearchEnabled
                  ? `No items matched your semantic query "${query}".`
                  : `No product names or categories matched "${query}" under Standard Keyword Search.`}
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setQuery('');
                  setActiveCategory('All');
                }}
              >
                Reset Search &amp; Filters
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
