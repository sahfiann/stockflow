import { useEffect, useState, type CSSProperties } from 'react';
import { apiClient, getApiErrorMessage } from './api/client';
import { OrdersWorkspace } from './components/OrdersWorkspace';
import { ProductsSection } from './components/ProductsSection';
import { SummaryCards } from './components/SummaryCards';
import type { Product, ProductFilter, ProductSummary } from './types/api';
import { formatIDR } from './utils/format';

type ActiveTab = 'products' | 'orders';

const INITIAL_SUMMARY: ProductSummary = {
  total_products: 0,
  active_products: 0,
  total_stock_value: 0,
  low_stock_count: 0,
};

const STOCKFLOW_DIAGRAM = JSON.stringify({
  layout: 'lanes',
  alt: 'Sales order payloads flow from React through Go validation into PostgreSQL stock locks and ledger rows.',
  curve: 'curve',
  input: { label: 'React client', icon: 'react', sub: 'SKU + qty' },
  core: { label: 'Go API tx', icon: 'go' },
  lanes: [
    { label: 'Guard stock >= qty', icon: 'postgres', done: true, sub: 'Sorted SKU update' },
    { label: 'Record order total', icon: 'ui:receipt', done: true, sub: 'Server IDR price' },
    { label: 'Append movements', icon: 'ui:layers', done: true, sub: 'Audit out / in' },
  ],
  output: { label: 'Committed 201', icon: 'ui:check', done: true },
});

const WORKSPACE_STYLE: CSSProperties = { '--h': 2 } as CSSProperties;

const enhancementScripts = [
  '/assets/system.js',
  '/assets/motion/motion.js',
  '/assets/layout/layout.js',
  '/assets/diagrams/mount.js',
];
const enhancementLoads = new Map<string, Promise<void>>();

function loadEnhancementScript(src: string): Promise<void> {
  const cached = enhancementLoads.get(src);
  if (cached) return cached;

  const load = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.type = 'module';
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => {
      enhancementLoads.delete(src);
      reject(new Error(`Failed to load enhancement script: ${src}`));
    };
    document.body.append(script);
  });
  enhancementLoads.set(src, load);
  return load;
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('products');

  const [products, setProducts] = useState<Product[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<Product[]>([]);
  const [catalogLoading, setCatalogLoading] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [summary, setSummary] = useState<ProductSummary>(INITIAL_SUMMARY);
  const [total, setTotal] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [filter, setFilter] = useState<ProductFilter>('all');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  useEffect(() => {
    let active = true;
    void (async () => {
      for (const src of enhancementScripts) {
        await loadEnhancementScript(src);
        if (!active) return;
      }
    })().catch((err: unknown) => {
      if (active) {
        console.error('Enhancement scripts failed to load:', err);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (searchInput === debouncedSearch) {
      return;
    }
    const timer = window.setTimeout(() => {
      setLoading(true);
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const resp = await apiClient.listProducts({
          search: debouncedSearch,
          filter,
          page,
          limit: 20,
        });
        if (cancelled) return;
        setProducts(resp.data);
        setTotal(resp.total);
        setSummary(resp.summary);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(getApiErrorMessage(err));
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, filter, page, reloadTick]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const catalog = await apiClient.listAllProducts();
        if (!cancelled) {
          setCatalogProducts(catalog);
        }
      } catch (err) {
        if (!cancelled) {
          setCatalogError(getApiErrorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setCatalogLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  function triggerReload() {
    setLoading(true);
    setError(null);
    setCatalogLoading(true);
    setCatalogError(null);
    setReloadTick((tick) => tick + 1);
  }

  async function handleDataMutated() {
    triggerReload();
  }

  function handleSearchChange(nextSearch: string) {
    setSearchInput(nextSearch);
  }

  function handleFilterChange(nextFilter: ProductFilter) {
    if (nextFilter === filter) return;
    setLoading(true);
    setFilter(nextFilter);
    setPage(1);
  }

  function handlePageChange(nextPage: number) {
    if (nextPage === page) return;
    setLoading(true);
    setPage(nextPage);
  }

  const heroPreviewRows = catalogProducts.slice(0, 5);

  return (
    <>
      <header className="nav nav--centre">
        <div className="wrap nav__bar">
          <a className="skip-link" href="#top">
            Skip to content
          </a>
          <a className="nav__logo" href="#top">
            <span className="mark" data-mark="ring" aria-hidden="true" />
            StockFlow
          </a>
          <nav className="nav__links" aria-label="Main">
            <div className="nav__item">
              <a className="nav__link" href="#workspace">
                Ledger
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#statement">
                Safeguards
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#architecture">
                Architecture
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#faq">
                Rules
              </a>
            </div>
          </nav>
          <div className="nav__actions">
            <a className="btn btn--primary" href="#workspace">
              Open ledger
            </a>
          </div>
          <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2 5h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </header>

      <main id="top">
        <section className="hero hero--split" data-enter aria-labelledby="hero-h">
          <div className="wrap">
            <div className="hero-text grid hero-split">
              <div className="hero-copy span-5">
                <p className="hero-notice">
                  <strong>{summary.total_products} SKUs</strong> live on PostgreSQL port 5432
                </p>
                <h1 id="hero-h">Inventory and sales ledger for warehouse teams</h1>
                <p className="hero__lead">
                  Manage product catalogs, record inbound and outbound stock movements, and commit multi-item
                  sales orders inside one database transaction.
                </p>
                <div className="btn-row">
                  <a className="btn btn--primary" href="#workspace">
                    Open ledger
                    <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true">
                      <path className="m-arrow__stem" d="M1 6h8" />
                      <path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" />
                    </svg>
                  </a>
                  <a className="btn btn--secondary" href="#architecture">
                    See architecture
                  </a>
                </div>
                <dl className="hero-facts">
                  <div>
                    <dt>Total SKUs</dt>
                    <dd className="tabular">{summary.total_products}</dd>
                  </div>
                  <div>
                    <dt>Active SKUs</dt>
                    <dd className="tabular">{summary.active_products}</dd>
                  </div>
                  <div>
                    <dt>Low stock</dt>
                    <dd className="tabular">{summary.low_stock_count} items</dd>
                  </div>
                </dl>
              </div>

              <div className="hero-visual span-6 start-7">
                <div className="sf-hero-frame" data-fx="painterly-landscape" data-fx-seed="17">
                  <div className="sf-hero-panel-wrap">
                    <div className="sf-hero-window" role="img" aria-label="Live StockFlow catalog snapshot">
                      <div className="sf-hero-window__bar">
                        <span>StockFlow catalog snapshot</span>
                        <span className="mono">{summary.active_products} active</span>
                      </div>
                      <div className="sf-hero-window__rows">
                        {heroPreviewRows.length === 0 ? (
                          <div className="sf-hero-window__row">
                            <span className="sf-sku">API</span>
                            <span>Connecting to Go backend at port 8080</span>
                            <span className="tabular">0</span>
                          </div>
                        ) : (
                          heroPreviewRows.map((p) => (
                            <div key={p.id} className="sf-hero-window__row">
                              <span className="sf-sku">{p.sku}</span>
                              <span>{p.name}</span>
                              <strong className="tabular">{p.stock} units</strong>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="ly-float" style={{ position: 'relative', left: 0, bottom: 0, width: '100%' }}>
                      <div className="ly-float__row">
                        <span className="ly-live">Live PostgreSQL valuation</span>
                        <span className="mono">IDR</span>
                      </div>
                      <div className="ly-float__title tabular">{formatIDR(summary.total_stock_value)}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="workspace" style={WORKSPACE_STYLE} aria-labelledby="workspace-h">
          <div className="wrap">
            <div className="section-head section-head--split">
              <div>
                <h2 id="workspace-h">Warehouse ledger and sales orders</h2>
                <p>Search SKUs, adjust stock levels, or create and cancel sales orders in real time.</p>
              </div>

              <div className="tabs m-tabs" role="tablist" aria-label="Operations workspace">
                <button
                  type="button"
                  role="tab"
                  className="tab"
                  aria-selected={activeTab === 'products'}
                  onClick={() => setActiveTab('products')}
                >
                  Products &amp; Stock
                </button>
                <button
                  type="button"
                  role="tab"
                  className="tab"
                  aria-selected={activeTab === 'orders'}
                  onClick={() => setActiveTab('orders')}
                >
                  Sales Orders
                </button>
              </div>
            </div>

            <SummaryCards summary={summary} loading={loading} />

            <div className="sf-workspace-body">
              <div role="tabpanel" hidden={activeTab !== 'products'} style={{ display: 'flex', flex: '1 1 0', minHeight: 0 }}>
                <ProductsSection
                  products={products}
                  total={total}
                  page={page}
                  limit={20}
                  loading={loading}
                  error={error}
                  searchInput={searchInput}
                  filter={filter}
                  onSearchChange={handleSearchChange}
                  onFilterChange={handleFilterChange}
                  onPageChange={handlePageChange}
                  onRetry={triggerReload}
                  onMutated={handleDataMutated}
                />
              </div>

              <div role="tabpanel" hidden={activeTab !== 'orders'} style={{ display: 'flex', flex: '1 1 0', minHeight: 0 }}>
                <OrdersWorkspace
                  catalogProducts={catalogProducts}
                  catalogLoading={catalogLoading}
                  catalogError={catalogError}
                  onCatalogRetry={triggerReload}
                  onOrderMutated={handleDataMutated}
                />
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="statement" data-moment="word-highlight" aria-labelledby="statement-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="statement-h">Transactional stock guarantees</h2>
            </div>
            <p className="mo-wh__text">
              Every inbound restock, manual dispatch, and multi-item sales order commits inside one{' '}
              <strong>PostgreSQL transaction</strong> with conditional stock guards, alphabetical SKU locking, and
              authoritative server IDR pricing.
            </p>
            <div className="grid" style={{ marginTop: 'var(--s-7)' }}>
              <article className="card span-4 m-nolift">
                <h3>Guard stock in SQL</h3>
                <p>Updates enforce stock &gt;= qty inside the row lock so concurrent checkouts never oversell.</p>
              </article>
              <article className="card span-4 m-nolift">
                <h3>Sort SKU updates</h3>
                <p>Order items sort alphabetically before updating products to prevent cross-transaction deadlocks.</p>
              </article>
              <article className="card span-4 m-nolift">
                <h3>Roll back on failure</h3>
                <p>When any line item lacks stock, the full order transaction aborts with HTTP 409.</p>
              </article>
            </div>
          </div>
        </section>

        <section className="section" id="architecture" aria-labelledby="architecture-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="architecture-h">Order execution pipeline</h2>
              <p>Requests flow from the centralized TypeScript client through Go validation into PostgreSQL.</p>
            </div>
            <div className="panel fill">
              <div className="dg" data-diagram={STOCKFLOW_DIAGRAM} data-icon-base="/assets/icons/demo" />
            </div>
          </div>
        </section>

        <section className="section" id="faq" aria-labelledby="faq-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="faq-h">Operational rules and status codes</h2>
              <p>Contract behavior enforced across Go handlers, PostgreSQL constraints, and the frontend client.</p>
            </div>
            <div className="faq grid">
              <div className="sf-faq-card span-6">
                <h3>Why are prices stored as integers in IDR?</h3>
                <p>
                  All unit prices, stock valuations, and order totals use integer IDR values in PostgreSQL and Go to
                  eliminate floating-point rounding drift.
                </p>
              </div>
              <div className="sf-faq-card span-6">
                <h3>What happens when stock is insufficient?</h3>
                <p>
                  Stock adjustments and sales orders return HTTP 409 INSUFFICIENT_STOCK along with the exact
                  available quantity and failing SKU.
                </p>
              </div>
              <div className="sf-faq-card span-6">
                <h3>Why can some products not be deleted?</h3>
                <p>
                  Products with rows in stock_movements return HTTP 409 PRODUCT_HAS_HISTORY so historical audit
                  trails stay intact.
                </p>
              </div>
              <div className="sf-faq-card span-6">
                <h3>How does cancelling an order restore stock?</h3>
                <p>
                  Cancellation locks the order row with FOR UPDATE, blocks repeat cancels with HTTP 409, and adds
                  every line item back to products with inbound movement rows.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer closing" id="contact" aria-labelledby="close-h">
        <div className="wrap">
          <div className="closing__cta close--word">
            <div className="section-head--split">
              <div>
                <h2 id="close-h">Open the stock ledger</h2>
                <p className="t-lead">Connected to Go API and PostgreSQL 16 on localhost port 8080.</p>
              </div>
              <a className="btn btn--primary" href="#workspace">
                Open ledger
                <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true">
                  <path className="m-arrow__stem" d="M1 6h8" />
                  <path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" />
                </svg>
              </a>
            </div>
            <p className="close__word" aria-hidden="true">
              StockFlow
            </p>
          </div>

          <div className="closing__links">
            <div className="grid">
              <div className="span-4 stack-4">
                <a className="nav__logo" href="#top">
                  <span className="mark" data-mark="ring" aria-hidden="true" />
                  StockFlow
                </a>
                <p className="footer__lede">Inventory and sales order ledger built with Go, PostgreSQL, and React.</p>
              </div>
              <div className="span-2 footer__col">
                <h3>Ledger</h3>
                <ul>
                  <li><a href="#workspace">Products</a></li>
                  <li><a href="#workspace">Stock adjust</a></li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h3>Orders</h3>
                <ul>
                  <li><a href="#workspace">Create order</a></li>
                  <li><a href="#workspace">Order lookup</a></li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h3>System</h3>
                <ul>
                  <li><a href="#statement">Safeguards</a></li>
                  <li><a href="#architecture">Pipeline</a></li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h3>Reference</h3>
                <ul>
                  <li><a href="#faq">Error codes</a></li>
                  <li><a href="#top">Back to top</a></li>
                </ul>
              </div>
            </div>
            <div className="footer__legal">
              <span>&copy; 2026 StockFlow</span>
              <div className="socials" />
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}

export default App;
