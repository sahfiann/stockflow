import type { CreateOrderRequest } from '../types/api';

export interface OrderDraftItem {
  sku: string;
  qty: number | string;
}

export interface OrderValidationResult {
  valid: boolean;
  customerError?: string;
  formError?: string;
  rowErrors: Record<number, string>;
  payload?: CreateOrderRequest;
}

export function validatePositiveInteger(value: number | string): number | null {
  const parsed = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

export function validateOrderForm(
  customer: string,
  items: ReadonlyArray<OrderDraftItem>,
): OrderValidationResult {
  const trimmedCustomer = customer.trim();
  const rowErrors: Record<number, string> = {};
  let customerError: string | undefined;
  let formError: string | undefined;

  if (trimmedCustomer === '') {
    customerError = 'Customer name is required';
  }

  if (items.length === 0) {
    formError = 'Add at least one order item';
    return {
      valid: false,
      customerError,
      formError,
      rowErrors,
    };
  }

  const seenSkus = new Map<string, number>();
  const normalizedItems: Array<{ sku: string; qty: number }> = [];

  items.forEach((item, index) => {
    const sku = item.sku.trim();
    const qty = validatePositiveInteger(item.qty);

    if (sku === '') {
      rowErrors[index] = 'SKU is required';
      return;
    }

    if (qty === null) {
      rowErrors[index] = 'Quantity must be a positive integer';
      return;
    }

    const firstIndex = seenSkus.get(sku);
    if (firstIndex !== undefined) {
      rowErrors[index] = `Duplicate SKU "${sku}"`;
      if (!rowErrors[firstIndex]) {
        rowErrors[firstIndex] = `Duplicate SKU "${sku}"`;
      }
      return;
    }

    seenSkus.set(sku, index);
    normalizedItems.push({ sku, qty });
  });

  const hasRowErrors = Object.keys(rowErrors).length > 0;
  if (customerError || formError || hasRowErrors) {
    return {
      valid: false,
      customerError,
      formError: formError ?? (hasRowErrors ? 'Please fix invalid or duplicate item rows' : undefined),
      rowErrors,
    };
  }

  return {
    valid: true,
    rowErrors,
    payload: {
      customer: trimmedCustomer,
      items: normalizedItems,
    },
  };
}
