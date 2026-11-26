import { useEffect, useState } from 'react';
import { apiClient, getApiErrorMessage } from '../api/client';
import type { Product, StockMovement } from '../types/api';
import { formatDateTime, formatRelativeTime } from '../utils/format';

interface MovementsModalProps {
  product: Product;
  onClose: () => void;
}

export function MovementsModal({ product, onClose }: MovementsModalProps) {
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState<number>(0);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const resp = await apiClient.listMovements(product.id);
        if (cancelled) return;
        setMovements(resp.data);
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
  }, [product.id, reloadTick]);

  function handleRetry() {
    setLoading(true);
    setError(null);
    setReloadTick((tick) => tick + 1);
  }

  return (
    <div className="sf-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="movements-title">
      <div className="sf-modal sf-modal--wide">
        <div className="sf-modal-head">
          <h3 id="movements-title" className="t-card">
            Stock movement history
          </h3>
          <button type="button" className="sf-action-btn" onClick={onClose}>
            Close
          </button>
        </div>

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

          {loading ? (
            <div className="sf-state-box">
              <p>Loading movement history...</p>
            </div>
          ) : error ? (
            <div className="sf-alert sf-alert--danger" role="alert">
              <div>
                <strong>Failed to load movements</strong>
                <div>{error}</div>
              </div>
              <button type="button" className="sf-action-btn" onClick={handleRetry}>
                Retry
              </button>
            </div>
          ) : movements.length === 0 ? (
            <div className="sf-state-box">
              <p className="t-card">No movement records</p>
              <p className="muted t-small">
                This product has not recorded any inbound or outbound stock movements yet.
              </p>
            </div>
          ) : (
            <div className="sf-table-scroll" style={{ maxHeight: 380 }}>
              <table className="sf-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th className="sf-right">Qty</th>
                    <th>Note</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <span className={`sf-badge ${m.type === 'in' ? 'sf-badge--ok' : 'sf-badge--danger'}`}>
                          {m.type === 'in' ? 'In (+)' : 'Out (-)'}
                        </span>
                      </td>
                      <td className="sf-right tabular">
                        <strong>{m.qty}</strong>
                      </td>
                      <td>{m.note ?? <span className="muted">-</span>}</td>
                      <td title={formatDateTime(m.created_at)} style={{ whiteSpace: 'nowrap' }}>
                        <span>{formatRelativeTime(m.created_at)}</span>{' '}
                        <span className="muted">({formatDateTime(m.created_at)})</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
