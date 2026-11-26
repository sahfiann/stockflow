import type { ProductSummary } from '../types/api';
import { formatIDR } from '../utils/format';

interface SummaryCardsProps {
  summary: ProductSummary;
  loading: boolean;
}

export function SummaryCards({ summary, loading }: SummaryCardsProps) {
  const inactiveCount = Math.max(0, summary.total_products - summary.active_products);
  const placeholder = loading && summary.total_products === 0;

  return (
    <div aria-label="Inventory summary" className="sf-summary-grid">
      <div className="sf-summary-card">
        <div className="sf-summary-label">
          <span>Total products</span>
        </div>
        <div className="sf-summary-value tabular">{placeholder ? '0' : summary.total_products}</div>
        <div className="sf-summary-meta">{inactiveCount} inactive in catalog</div>
      </div>

      <div className="sf-summary-card">
        <div className="sf-summary-label">
          <span>Active products</span>
        </div>
        <div className="sf-summary-value tabular">{placeholder ? '0' : summary.active_products}</div>
        <div className="sf-summary-meta">Available for sales orders</div>
      </div>

      <div className="sf-summary-card">
        <div className="sf-summary-label">
          <span>Total stock value</span>
        </div>
        <div className="sf-summary-value tabular">
          {placeholder ? 'Rp 0' : formatIDR(summary.total_stock_value)}
        </div>
        <div className="sf-summary-meta">Server valuation in IDR</div>
      </div>

      <div className={`sf-summary-card ${summary.low_stock_count > 0 ? 'sf-summary-card--warn' : ''}`}>
        <div className="sf-summary-label">
          <span>Low-stock count</span>
          {summary.low_stock_count > 0 && <span className="sf-badge sf-badge--warn">Attention</span>}
        </div>
        <div className="sf-summary-value tabular">{placeholder ? '0' : summary.low_stock_count}</div>
        <div className="sf-summary-meta">Products at 10 units or fewer</div>
      </div>
    </div>
  );
}
