import { useState, type FormEvent } from 'react';
import { apiClient, getApiErrorMessage } from '../api/client';
import type { Product } from '../types/api';

interface ProductFormModalProps {
  mode: 'create' | 'edit';
  product?: Product;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

export function ProductFormModal({ mode, product, onClose, onSaved }: ProductFormModalProps) {
  const [sku, setSku] = useState<string>(product?.sku ?? '');
  const [name, setName] = useState<string>(product?.name ?? '');
  const [priceInput, setPriceInput] = useState<string>(product ? String(product.price) : '0');
  const [stockInput, setStockInput] = useState<string>('0');
  const [isActive, setIsActive] = useState<boolean>(product?.is_active ?? true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    const trimmedSku = sku.trim();
    const trimmedName = name.trim();
    const parsedPrice = Number(priceInput.trim());

    if (trimmedSku === '') {
      setError('SKU is required.');
      return;
    }
    if (trimmedName === '') {
      setError('Product name is required.');
      return;
    }
    if (!Number.isInteger(parsedPrice) || parsedPrice < 0) {
      setError('Price must be an integer >= 0 (IDR).');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'create') {
        const parsedStock = Number(stockInput.trim());
        if (!Number.isInteger(parsedStock) || parsedStock < 0) {
          setError('Initial stock must be an integer >= 0.');
          setSubmitting(false);
          return;
        }
        await apiClient.createProduct({
          sku: trimmedSku,
          name: trimmedName,
          price: parsedPrice,
          stock: parsedStock,
          is_active: isActive,
        });
      } else if (product) {
        await apiClient.updateProduct(product.id, {
          sku: trimmedSku,
          name: trimmedName,
          price: parsedPrice,
          is_active: isActive,
        });
      }

      await onSaved();
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="sf-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="product-form-title">
      <div className="sf-modal">
        <div className="sf-modal-head">
          <h3 id="product-form-title" className="t-card">
            {mode === 'create' ? 'New product' : `Edit ${product?.sku ?? 'product'}`}
          </h3>
          <button type="button" className="sf-action-btn" onClick={onClose} disabled={submitting}>
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="sf-modal-body">
            {error && (
              <div className="sf-alert sf-alert--danger" role="alert">
                <div>
                  <strong>Unable to save product</strong>
                  <div>{error}</div>
                </div>
              </div>
            )}

            <div className="sf-field">
              <label htmlFor="prod-sku">SKU</label>
              <input
                id="prod-sku"
                type="text"
                className="sf-input mono"
                placeholder="SKU-013"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="sf-field">
              <label htmlFor="prod-name">Product name</label>
              <input
                id="prod-name"
                type="text"
                className="sf-input"
                placeholder="Dell Thunderbolt Dock WD22TB4"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={submitting}
              />
            </div>

            <div className="sf-field">
              <label htmlFor="prod-price">Price (IDR integer)</label>
              <input
                id="prod-price"
                type="number"
                min={0}
                step={1}
                className="sf-input tabular"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                disabled={submitting}
              />
            </div>

            {mode === 'create' && (
              <div className="sf-field">
                <label htmlFor="prod-stock">Initial stock</label>
                <input
                  id="prod-stock"
                  type="number"
                  min={0}
                  step={1}
                  className="sf-input tabular"
                  value={stockInput}
                  onChange={(e) => setStockInput(e.target.value)}
                  disabled={submitting}
                />
              </div>
            )}

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                disabled={submitting}
              />
              <span>Active product (available for sales orders)</span>
            </label>
          </div>

          <div className="sf-modal-foot">
            <button type="button" className="btn btn--secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={submitting}>
              {submitting ? 'Saving...' : mode === 'create' ? 'Create product' : 'Save changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
