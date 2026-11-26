import { useState, type FormEvent } from 'react';
import { ApiClientError, apiClient, getApiErrorMessage } from '../api/client';
import type { MovementType, Product } from '../types/api';
import { validatePositiveInteger } from '../utils/validation';

interface AdjustStockModalProps {
  product: Product;
  onClose: () => void;
  onAdjusted: () => Promise<void> | void;
}

export function AdjustStockModal({ product, onClose, onAdjusted }: AdjustStockModalProps) {
  const [type, setType] = useState<MovementType>('in');
  const [qtyInput, setQtyInput] = useState<string>('1');
  const [note, setNote] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<{ message: string; available?: number } | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setValidationError(null);
    setServerError(null);

    const qty = validatePositiveInteger(qtyInput);
    if (qty === null) {
      setValidationError('Quantity must be a positive integer greater than 0.');
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.adjustStock(product.id, {
        type,
        qty,
        note: note.trim() !== '' ? note.trim() : undefined,
      });
      await onAdjusted();
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'INSUFFICIENT_STOCK') {
        setServerError({
          message: err.message,
          available: err.available,
        });
      } else {
        setServerError({
          message: getApiErrorMessage(err),
        });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="sf-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="adjust-stock-title">
      <div className="sf-modal">
        <div className="sf-modal-head">
          <h3 id="adjust-stock-title" className="t-card">
            Adjust stock
          </h3>
          <button type="button" className="sf-action-btn" onClick={onClose} disabled={submitting}>
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="sf-modal-body">
            <div className="sf-context-strip">
              <div>
                <span className="sf-sku">{product.sku}</span>{' '}
                <strong style={{ marginLeft: 6 }}>{product.name}</strong>
              </div>
              <div className="tabular t-small">
                Current stock: <strong>{product.stock}</strong>
              </div>
            </div>

            {serverError && (
              <div className="sf-alert sf-alert--danger" role="alert">
                <div>
                  <strong>Stock adjustment rejected</strong>
                  <div>{serverError.message}</div>
                  {serverError.available !== undefined && (
                    <div className="tabular">
                      Available stock on server: <strong>{serverError.available}</strong>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="sf-field">
              <label>Movement direction</label>
              <div className="sf-direction-toggle">
                <button
                  type="button"
                  className={`sf-direction-btn ${type === 'in' ? 'is-in' : ''}`}
                  onClick={() => {
                    setType('in');
                    setServerError(null);
                  }}
                >
                  Stock in (+)
                </button>
                <button
                  type="button"
                  className={`sf-direction-btn ${type === 'out' ? 'is-out' : ''}`}
                  onClick={() => {
                    setType('out');
                    setServerError(null);
                  }}
                >
                  Stock out (-)
                </button>
              </div>
            </div>

            <div className="sf-field">
              <label htmlFor="adjust-qty">Quantity (integer &gt; 0)</label>
              <input
                id="adjust-qty"
                type="number"
                min={1}
                step={1}
                className={`sf-input tabular ${validationError ? 'sf-input--error' : ''}`}
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                disabled={submitting}
              />
              {validationError && <span className="sf-field-error">{validationError}</span>}
            </div>

            <div className="sf-field">
              <label htmlFor="adjust-note">Movement note (optional)</label>
              <input
                id="adjust-note"
                type="text"
                className="sf-input"
                placeholder="Supplier restock batch B or manual dispatch"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          <div className="sf-modal-foot">
            <button type="button" className="btn btn--secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={submitting}>
              {submitting ? 'Saving...' : 'Confirm adjustment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
