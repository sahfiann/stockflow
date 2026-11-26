import { useState } from 'react';
import { apiClient, getApiErrorMessage } from '../api/client';
import type { Product, ProductFilter } from '../types/api';
import { formatDateTime, formatIDR, formatRelativeTime } from '../utils/format';
import { AdjustStockModal } from './AdjustStockModal';
import { MovementsModal } from './MovementsModal';
import { ProductFormModal } from './ProductFormModal';

interface ProductsSectionProps {
  products: Product[];
  total: number;
  page: number;
  limit: number;
  loading: boolean;
  error: string | null;
  searchInput: string;
  filter: ProductFilter;
  onSearchChange: (value: string) => void;
  onFilterChange: (filter: ProductFilter) => void;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  onMutated: () => Promise<void>;
}

const FILTER_OPTIONS: ReadonlyArray<{ id: ProductFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'inactive', label: 'Inactive' },
  { id: 'low_stock', label: 'Low stock (<= 10)' },
];

export function ProductsSection({
  products,
  total,
  page,
  limit,
  loading,
  error,
  searchInput,
  filter,
  onSearchChange,
  onFilterChange,
  onPageChange,
  onRetry,
  onMutated,
}: ProductsSectionProps) {
  const [adjustTarget, setAdjustTarget] = useState<Product | null>(null);
  const [movementsTarget, setMovementsTarget] = useState<Product | null>(null);
  const [editTarget, setEditTarget] = useState<Product | null>(null);
  const [creating, setCreating] = useState<boolean>(false);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const visibleProducts = products;

  const totalPages = Math.max(1, Math.ceil(total / limit));

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiClient.deleteProduct(deleteTarget.id);
      setDeleteTarget(null);
      await onMutated();
    } catch (err) {
      setDeleteError(getApiErrorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="sf-panel-box">
      <div className="sf-panel-head">
        <div>
          <h3 className="t-card">Products and stock ledger</h3>
          <p className="t-small muted">Manage SKUs, integer IDR unit pricing, and warehouse stock.</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
          Add product
        </button>
      </div>

      <div className="sf-toolbar">
        <div className="sf-toolbar-left">
          <div className="sf-search-wrap">
            <svg
              className="sf-search-icon"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="search"
              aria-label="Search products by SKU or name"
              className="sf-search-input"
              placeholder="Search SKU or product name"
              value={searchInput}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </div>

          <div className="sf-filter-group" role="group" aria-label="Filter products">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`sf-filter-pill ${filter === opt.id ? 'is-active' : ''}`}
                onClick={() => onFilterChange(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <button type="button" className="sf-action-btn" onClick={onRetry} disabled={loading}>
          Refresh
        </button>
      </div>

      {error ? (
        <div style={{ padding: 20 }}>
          <div className="sf-alert sf-alert--danger" role="alert">
            <div>
              <strong>Unable to load products</strong>
              <div>{error}</div>
            </div>
            <button type="button" className="sf-action-btn" onClick={onRetry}>
              Retry
            </button>
          </div>
        </div>
      ) : loading ? (
        <div className="sf-table-scroll">
          <table className="sf-table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Name</th>
                <th className="sf-right">Price</th>
                <th className="sf-right">Stock</th>
                <th>Status</th>
                <th>Last movement</th>
                <th className="sf-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {[1, 2, 3, 4, 5].map((row) => (
                <tr key={row}>
                  <td><div className="sf-skeleton" style={{ width: 72 }} /></td>
                  <td><div className="sf-skeleton" style={{ width: 200 }} /></td>
                  <td><div className="sf-skeleton" style={{ width: 90, marginLeft: 'auto' }} /></td>
                  <td><div className="sf-skeleton" style={{ width: 42, marginLeft: 'auto' }} /></td>
                  <td><div className="sf-skeleton" style={{ width: 62 }} /></td>
                  <td><div className="sf-skeleton" style={{ width: 70 }} /></td>
                  <td><div className="sf-skeleton" style={{ width: 180, marginLeft: 'auto' }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : visibleProducts.length === 0 ? (
        <div className="sf-state-box">
          <p className="t-card">No matching products</p>
          <p className="muted t-small">
            {searchInput.trim() !== '' || filter !== 'all'
              ? 'No products match the active search query or status filter.'
              : 'Your product catalog is currently empty. Add your first SKU to begin tracking stock.'}
          </p>
          {(searchInput.trim() !== '' || filter !== 'all') && (
            <button
              type="button"
              className="sf-action-btn"
              onClick={() => {
                onSearchChange('');
                onFilterChange('all');
              }}
            >
              Reset search and filter
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="sf-table-scroll">
            <table className="sf-table">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Name</th>
                  <th className="sf-right">Price</th>
                  <th className="sf-right">Stock</th>
                  <th>Status</th>
                  <th>Last movement</th>
                  <th className="sf-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleProducts.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <span className="sf-sku">{product.sku}</span>
                    </td>
                    <td>
                      <strong>{product.name}</strong>
                    </td>
                    <td className="sf-right tabular">{formatIDR(product.price)}</td>
                    <td className="sf-right tabular">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {product.stock === 0 ? (
                          <span className="sf-badge sf-badge--danger">Out</span>
                        ) : product.stock <= 10 ? (
                          <span className="sf-badge sf-badge--warn">Low</span>
                        ) : null}
                        <strong>{product.stock}</strong>
                      </span>
                    </td>
                    <td>
                      <span className={`sf-badge ${product.is_active ? 'sf-badge--ok' : 'sf-badge--muted'}`}>
                        {product.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td title={formatDateTime(product.last_movement_at)} className="muted">
                      {formatRelativeTime(product.last_movement_at)}
                    </td>
                    <td>
                      <div className="sf-row-actions">
                        <button
                          type="button"
                          className="sf-action-btn sf-action-btn--accent"
                          onClick={() => setAdjustTarget(product)}
                        >
                          Adjust stock
                        </button>
                        <button
                          type="button"
                          className="sf-action-btn"
                          onClick={() => setMovementsTarget(product)}
                        >
                          Movements
                        </button>
                        <button
                          type="button"
                          className="sf-action-btn"
                          onClick={() => setEditTarget(product)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="sf-action-btn sf-action-btn--danger"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget(product);
                          }}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {total > limit && (
            <div className="sf-pagination">
              <span className="tabular">
                Showing {visibleProducts.length} of {total} products (page {page} of {totalPages})
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="sf-action-btn"
                  disabled={page <= 1}
                  onClick={() => onPageChange(page - 1)}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="sf-action-btn"
                  disabled={page >= totalPages}
                  onClick={() => onPageChange(page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {adjustTarget && (
        <AdjustStockModal
          product={adjustTarget}
          onClose={() => setAdjustTarget(null)}
          onAdjusted={onMutated}
        />
      )}

      {movementsTarget && (
        <MovementsModal product={movementsTarget} onClose={() => setMovementsTarget(null)} />
      )}

      {creating && (
        <ProductFormModal mode="create" onClose={() => setCreating(false)} onSaved={onMutated} />
      )}

      {editTarget && (
        <ProductFormModal
          mode="edit"
          product={editTarget}
          onClose={() => setEditTarget(null)}
          onSaved={onMutated}
        />
      )}

      {deleteTarget && (
        <div className="sf-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="delete-confirm-title">
          <div className="sf-modal">
            <div className="sf-modal-head">
              <h3 id="delete-confirm-title" className="t-card">
                Delete product
              </h3>
              <button
                type="button"
                className="sf-action-btn"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                Close
              </button>
            </div>
            <div className="sf-modal-body">
              <p>
                Delete <span className="sf-sku">{deleteTarget.sku}</span> ({deleteTarget.name})? Products with
                existing stock movement history cannot be removed.
              </p>

              {deleteError && (
                <div className="sf-alert sf-alert--danger" role="alert">
                  <div>
                    <strong>Delete rejected</strong>
                    <div>{deleteError}</div>
                  </div>
                </div>
              )}
            </div>
            <div className="sf-modal-foot">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => void handleConfirmDelete()}
                disabled={deleting}
              >
                {deleting ? 'Deleting...' : 'Confirm delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
