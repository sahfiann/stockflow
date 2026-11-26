import { useState, type FormEvent } from 'react';
import { ApiClientError, apiClient, getApiErrorMessage } from '../api/client';
import type { Product, SalesOrder } from '../types/api';
import { formatDateTime, formatIDR } from '../utils/format';
import { validateOrderForm, type OrderDraftItem } from '../utils/validation';

interface OrdersWorkspaceProps {
  catalogProducts: Product[];
  catalogLoading: boolean;
  catalogError: string | null;
  onCatalogRetry: () => void;
  onOrderMutated: () => Promise<void>;
}

interface FailedSkuHighlight {
  sku: string;
  available?: number;
}

export function OrdersWorkspace({
  catalogProducts,
  catalogLoading,
  catalogError,
  onCatalogRetry,
  onOrderMutated,
}: OrdersWorkspaceProps) {
  const [customer, setCustomer] = useState<string>('');
  const [items, setItems] = useState<OrderDraftItem[]>([{ sku: '', qty: '1' }]);
  const [customerError, setCustomerError] = useState<string | undefined>(undefined);
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [insufficientHighlight, setInsufficientHighlight] = useState<FailedSkuHighlight | null>(null);
  const [submittingOrder, setSubmittingOrder] = useState<boolean>(false);
  const [createdOrder, setCreatedOrder] = useState<SalesOrder | null>(null);

  const [lookupIdInput, setLookupIdInput] = useState<string>('1');
  const [recentOrderIds, setRecentOrderIds] = useState<number[]>([1, 2]);
  const [selectedOrder, setSelectedOrder] = useState<SalesOrder | null>(null);
  const [loadingOrder, setLoadingOrder] = useState<boolean>(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState<boolean>(false);
  const [cancelling, setCancelling] = useState<boolean>(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const skuLookupMap = new Map(catalogProducts.map((p) => [p.sku, p]));

  function addRow() {
    setItems((prev) => [...prev, { sku: '', qty: '1' }]);
  }

  function removeRow(index: number) {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
    setRowErrors({});
    setInsufficientHighlight(null);
  }

  function updateRow(index: number, patch: Partial<OrderDraftItem>) {
    setItems((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
    setRowErrors((prev) => {
      if (!prev[index]) return prev;
      const next = { ...prev };
      delete next[index];
      return next;
    });
    setInsufficientHighlight(null);
    setFormError(null);
  }

  async function handleCreateOrder(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCustomerError(undefined);
    setRowErrors({});
    setFormError(null);
    setInsufficientHighlight(null);

    const validation = validateOrderForm(customer, items);
    if (!validation.valid || !validation.payload) {
      setCustomerError(validation.customerError);
      setRowErrors(validation.rowErrors);
      setFormError(validation.formError ?? null);
      return;
    }

    setSubmittingOrder(true);
    try {
      const order = await apiClient.createOrder(validation.payload);
      setCreatedOrder(order);
      setCustomer('');
      setItems([{ sku: '', qty: '1' }]);
      setSelectedOrder(order);
      setLookupIdInput(String(order.id));
      setLookupError(null);
      setRecentOrderIds((prev) => (prev.includes(order.id) ? prev : [order.id, ...prev].slice(0, 6)));
      await onOrderMutated();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'INSUFFICIENT_STOCK') {
        if (err.sku) {
          setInsufficientHighlight({ sku: err.sku, available: err.available });
        }
        setFormError(err.message);
      } else {
        setFormError(getApiErrorMessage(err));
      }
    } finally {
      setSubmittingOrder(false);
    }
  }

  async function fetchOrderById(idValue: number) {
    setLoadingOrder(true);
    setLookupError(null);
    setCancelError(null);
    setConfirmCancelOpen(false);
    try {
      const order = await apiClient.getOrder(idValue);
      setSelectedOrder(order);
      setRecentOrderIds((prev) => (prev.includes(order.id) ? prev : [order.id, ...prev].slice(0, 6)));
    } catch (err) {
      setSelectedOrder(null);
      setLookupError(getApiErrorMessage(err));
    } finally {
      setLoadingOrder(false);
    }
  }

  async function handleLookupSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = Number(lookupIdInput.trim());
    if (!Number.isInteger(parsed) || parsed <= 0) {
      setLookupError('Order ID must be a positive integer.');
      setSelectedOrder(null);
      return;
    }
    await fetchOrderById(parsed);
  }

  async function handleConfirmCancel() {
    if (!selectedOrder) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await apiClient.cancelOrder(selectedOrder.id);
      setSelectedOrder(updated);
      if (createdOrder && createdOrder.id === updated.id) {
        setCreatedOrder(updated);
      }
      setConfirmCancelOpen(false);
      await onOrderMutated();
    } catch (err) {
      setCancelError(getApiErrorMessage(err));
    } finally {
      setCancelling(false);
    }
  }

  return (
    <div className="sf-orders-grid">
      <section className="sf-panel-box" aria-label="Create sales order">
        <div className="sf-panel-head">
          <div>
            <h3 className="t-card">Create sales order</h3>
            <p className="t-small muted">Unit prices and order total are computed on the server atomically.</p>
          </div>
        </div>

        <div className="sf-orders-scroll">
          <form style={{ display: 'flex', flexDirection: 'column', gap: 14 }} onSubmit={handleCreateOrder}>
            {formError && (
              <div className="sf-alert sf-alert--danger" role="alert">
                <div>
                  <strong>Order validation or stock error</strong>
                  <div>{formError}</div>
                </div>
              </div>
            )}

            <div className="sf-field">
              <label htmlFor="order-customer">Customer name</label>
              <input
                id="order-customer"
                type="text"
                className={`sf-input ${customerError ? 'sf-input--error' : ''}`}
                placeholder="PT Nusantara Digital"
                value={customer}
                onChange={(e) => {
                  setCustomer(e.target.value);
                  setCustomerError(undefined);
                  setFormError(null);
                }}
                disabled={submittingOrder}
              />
              {customerError && <span className="sf-field-error">{customerError}</span>}
            </div>

            <div className="sf-field">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label>Order line items</label>
                <button
                  type="button"
                  className="sf-action-btn"
                  onClick={addRow}
                  disabled={submittingOrder}
                >
                  Add item
                </button>
              </div>

              <datalist id="catalog-sku-options">
                {catalogProducts.map((p) => (
                  <option key={p.id} value={p.sku}>
                    {p.name} (Stock: {p.stock}, {p.is_active ? 'Active' : 'Inactive'})
                  </option>
                ))}
              </datalist>
              {catalogLoading && (
                <p className="t-small muted" role="status">
                  Loading SKU suggestions...
                </p>
              )}
              {catalogError && (
                <div className="sf-alert sf-alert--danger" role="alert">
                  <div>
                    <strong>Unable to load SKU suggestions</strong>
                    <div>{catalogError} You can still enter a SKU manually.</div>
                  </div>
                  <button type="button" className="sf-action-btn" onClick={onCatalogRetry}>
                    Retry
                  </button>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {items.map((row, idx) => {
                  const trimmedSku = row.sku.trim();
                  const isHighlightedInsufficient =
                    insufficientHighlight !== null && trimmedSku === insufficientHighlight.sku;
                  const rowErr = rowErrors[idx];
                  const matchedProd = skuLookupMap.get(trimmedSku);

                  return (
                    <div
                      key={idx}
                      className={`sf-order-row ${
                        isHighlightedInsufficient || rowErr ? 'sf-order-row--failed' : ''
                      }`}
                    >
                      <div className="sf-order-row-grid">
                        <input
                          type="text"
                          list="catalog-sku-options"
                          aria-label={`Item ${idx + 1} SKU`}
                          className={`sf-input mono ${isHighlightedInsufficient || rowErr ? 'sf-input--error' : ''}`}
                          placeholder="SKU-001"
                          value={row.sku}
                          onChange={(e) => updateRow(idx, { sku: e.target.value })}
                          disabled={submittingOrder}
                        />
                        <input
                          type="number"
                          min={1}
                          step={1}
                          aria-label={`Item ${idx + 1} quantity`}
                          className={`sf-input tabular ${rowErr ? 'sf-input--error' : ''}`}
                          value={row.qty}
                          onChange={(e) => updateRow(idx, { qty: e.target.value })}
                          disabled={submittingOrder}
                        />
                        <button
                          type="button"
                          className="sf-action-btn sf-action-btn--danger"
                          onClick={() => removeRow(idx)}
                          disabled={submittingOrder || items.length <= 1}
                        >
                          Remove
                        </button>
                      </div>

                      {matchedProd && !isHighlightedInsufficient && !rowErr && (
                        <div className="t-small muted">
                          {matchedProd.name} · {formatIDR(matchedProd.price)} · Stock:{' '}
                          <strong className="tabular">{matchedProd.stock}</strong>
                          {!matchedProd.is_active && (
                            <span className="sf-badge sf-badge--muted" style={{ marginLeft: 6 }}>
                              Inactive
                            </span>
                          )}
                        </div>
                      )}

                      {rowErr && <span className="sf-field-error">{rowErr}</span>}

                      {isHighlightedInsufficient && (
                        <span className="sf-field-error">
                          Insufficient stock for {insufficientHighlight.sku}. Server available:{' '}
                          <strong className="tabular">{insufficientHighlight.available ?? 0}</strong>
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn--primary" disabled={submittingOrder}>
                {submittingOrder ? 'Submitting...' : 'Submit sales order'}
              </button>
            </div>
          </form>

          {createdOrder && (
            <div className="sf-alert sf-alert--success" style={{ flexDirection: 'column' }}>
              <div style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>
                    Order #{createdOrder.id} created ({createdOrder.customer})
                  </strong>
                  <div>Server total: {formatIDR(createdOrder.total)}</div>
                </div>
                <span className="sf-badge sf-badge--ok">{createdOrder.status}</span>
              </div>

              <div className="sf-table-scroll" style={{ width: '100%', background: 'var(--bg)', borderRadius: 6 }}>
                <table className="sf-table">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th className="sf-right">Qty</th>
                      <th className="sf-right">Unit price</th>
                      <th className="sf-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {createdOrder.items.map((item) => (
                      <tr key={item.id}>
                        <td><span className="sf-sku">{item.sku}</span></td>
                        <td className="sf-right tabular">{item.qty}</td>
                        <td className="sf-right tabular">{formatIDR(item.unit_price)}</td>
                        <td className="sf-right tabular">
                          <strong>{formatIDR(item.qty * item.unit_price)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="sf-panel-box" aria-label="Order lookup and cancellation">
        <div className="sf-panel-head">
          <div>
            <h3 className="t-card">Order detail and cancellation</h3>
            <p className="t-small muted">Inspect an order by ID or cancel to restore warehouse stock.</p>
          </div>
        </div>

        <div className="sf-orders-scroll">
          <form onSubmit={handleLookupSubmit} style={{ display: 'flex', gap: 8 }}>
            <input
              type="number"
              min={1}
              step={1}
              aria-label="Order ID"
              className="sf-input tabular"
              style={{ flex: 1 }}
              placeholder="Order ID (1 or 2)"
              value={lookupIdInput}
              onChange={(e) => setLookupIdInput(e.target.value)}
              disabled={loadingOrder}
            />
            <button type="submit" className="btn btn--primary" disabled={loadingOrder}>
              {loadingOrder ? 'Loading...' : 'Find order'}
            </button>
          </form>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <span className="t-small muted">Quick open:</span>
            {recentOrderIds.map((id) => (
              <button
                key={id}
                type="button"
                className="sf-action-btn mono"
                onClick={() => {
                  setLookupIdInput(String(id));
                  void fetchOrderById(id);
                }}
              >
                #{id}
              </button>
            ))}
          </div>

          {lookupError && (
            <div className="sf-alert sf-alert--danger" role="alert">
              <div>
                <strong>Order lookup failed</strong>
                <div>{lookupError}</div>
              </div>
              <button
                type="button"
                className="sf-action-btn"
                onClick={() => {
                  const id = Number(lookupIdInput.trim());
                  if (Number.isInteger(id) && id > 0) void fetchOrderById(id);
                }}
              >
                Retry
              </button>
            </div>
          )}

          {!loadingOrder && !lookupError && !selectedOrder && (
            <div className="sf-state-box">
              <p className="t-card">No order loaded</p>
              <p className="muted t-small">Enter an order ID above or pick a quick ID to inspect items.</p>
            </div>
          )}

          {selectedOrder && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="sf-kv-grid">
                <div className="sf-kv-item">
                  <span className="sf-kv-label">Order ID</span>
                  <span className="sf-kv-value mono">#{selectedOrder.id}</span>
                </div>
                <div className="sf-kv-item">
                  <span className="sf-kv-label">Status</span>
                  <span>
                    <span
                      className={`sf-badge ${
                        selectedOrder.status === 'CREATED' ? 'sf-badge--ok' : 'sf-badge--danger'
                      }`}
                    >
                      {selectedOrder.status}
                    </span>
                  </span>
                </div>
                <div className="sf-kv-item">
                  <span className="sf-kv-label">Customer</span>
                  <span className="sf-kv-value">{selectedOrder.customer}</span>
                </div>
                <div className="sf-kv-item">
                  <span className="sf-kv-label">Server total</span>
                  <span className="sf-kv-value tabular">{formatIDR(selectedOrder.total)}</span>
                </div>
                <div className="sf-kv-item">
                  <span className="sf-kv-label">Created at</span>
                  <span className="sf-kv-value">{formatDateTime(selectedOrder.created_at)}</span>
                </div>
                <div className="sf-kv-item">
                  <span className="sf-kv-label">Cancelled at</span>
                  <span className="sf-kv-value">{formatDateTime(selectedOrder.cancelled_at)}</span>
                </div>
              </div>

              <div className="sf-table-scroll" style={{ border: '1px solid var(--line)', borderRadius: 8 }}>
                <table className="sf-table">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th className="sf-right">Qty</th>
                      <th className="sf-right">Unit price</th>
                      <th className="sf-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedOrder.items.map((item) => (
                      <tr key={item.id}>
                        <td><span className="sf-sku">{item.sku}</span></td>
                        <td className="sf-right tabular">{item.qty}</td>
                        <td className="sf-right tabular">{formatIDR(item.unit_price)}</td>
                        <td className="sf-right tabular">
                          <strong>{formatIDR(item.qty * item.unit_price)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {cancelError && (
                <div className="sf-alert sf-alert--danger" role="alert">
                  <div>
                    <strong>Cancel order failed</strong>
                    <div>{cancelError}</div>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={selectedOrder.status === 'CANCELLED'}
                  onClick={() => {
                    setCancelError(null);
                    setConfirmCancelOpen(true);
                  }}
                >
                  {selectedOrder.status === 'CANCELLED' ? 'Order cancelled' : 'Cancel order'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {confirmCancelOpen && selectedOrder && (
        <div className="sf-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="cancel-order-title">
          <div className="sf-modal">
            <div className="sf-modal-head">
              <h3 id="cancel-order-title" className="t-card">
                Cancel sales order #{selectedOrder.id}
              </h3>
              <button
                type="button"
                className="sf-action-btn"
                onClick={() => setConfirmCancelOpen(false)}
                disabled={cancelling}
              >
                Close
              </button>
            </div>
            <div className="sf-modal-body">
              <p>
                Cancel order <strong>#{selectedOrder.id}</strong> for <strong>{selectedOrder.customer}</strong> (
                <span className="tabular">{formatIDR(selectedOrder.total)}</span>)? All item quantities will be
                restored to product stock and recorded as inbound movements.
              </p>
              {cancelError && (
                <div className="sf-alert sf-alert--danger" role="alert">
                  <div>
                    <strong>Cancellation rejected</strong>
                    <div>{cancelError}</div>
                  </div>
                </div>
              )}
            </div>
            <div className="sf-modal-foot">
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setConfirmCancelOpen(false)}
                disabled={cancelling}
              >
                Keep order
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => void handleConfirmCancel()}
                disabled={cancelling}
              >
                {cancelling ? 'Cancelling...' : 'Confirm cancel order'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
