import { describe, expect, it } from 'vitest';
import { formatIDR, formatRelativeTime } from './format';
import { validateOrderForm } from './validation';

describe('formatIDR', () => {
  it('formats positive integers in Rupiah with dot separators', () => {
    expect(formatIDR(1234567)).toBe('Rp 1.234.567');
    expect(formatIDR(0)).toBe('Rp 0');
    expect(formatIDR(65000)).toBe('Rp 65.000');
  });

  it('formats negative values cleanly', () => {
    expect(formatIDR(-50000)).toBe('-Rp 50.000');
  });
});

describe('formatRelativeTime', () => {
  const fixedNow = new Date('2026-11-26T12:00:00.000Z');

  it('returns "-" for null or invalid timestamps', () => {
    expect(formatRelativeTime(null, fixedNow)).toBe('-');
    expect(formatRelativeTime('not-a-date', fixedNow)).toBe('-');
  });

  it('formats seconds, minutes, hours, and days relative to reference time', () => {
    expect(formatRelativeTime('2026-11-26T11:59:40.000Z', fixedNow)).toBe('just now');
    expect(formatRelativeTime('2026-11-26T11:45:00.000Z', fixedNow)).toBe('15m ago');
    expect(formatRelativeTime('2026-11-26T10:00:00.000Z', fixedNow)).toBe('2h ago');
    expect(formatRelativeTime('2026-11-23T12:00:00.000Z', fixedNow)).toBe('3d ago');
  });
});

describe('validateOrderForm', () => {
  it('rejects empty customer name', () => {
    const result = validateOrderForm('   ', [{ sku: 'SKU-001', qty: 2 }]);
    expect(result.valid).toBe(false);
    expect(result.customerError).toBe('Customer name is required');
    expect(result.payload).toBeUndefined();
  });

  it('rejects qty <= 0 and non-integer quantities', () => {
    const zeroResult = validateOrderForm('PT Nusantara', [{ sku: 'SKU-001', qty: 0 }]);
    expect(zeroResult.valid).toBe(false);
    expect(zeroResult.rowErrors[0]).toBe('Quantity must be a positive integer');

    const negativeResult = validateOrderForm('PT Nusantara', [{ sku: 'SKU-001', qty: -3 }]);
    expect(negativeResult.valid).toBe(false);
    expect(negativeResult.rowErrors[0]).toBe('Quantity must be a positive integer');

    const floatResult = validateOrderForm('PT Nusantara', [{ sku: 'SKU-001', qty: 1.5 }]);
    expect(floatResult.valid).toBe(false);
    expect(floatResult.rowErrors[0]).toBe('Quantity must be a positive integer');
  });

  it('rejects duplicate SKUs in a single order payload', () => {
    const result = validateOrderForm('PT Nusantara', [
      { sku: 'SKU-001', qty: 1 },
      { sku: 'SKU-002', qty: 2 },
      { sku: ' SKU-001 ', qty: 3 },
    ]);
    expect(result.valid).toBe(false);
    expect(result.rowErrors[0]).toContain('Duplicate SKU');
    expect(result.rowErrors[2]).toContain('Duplicate SKU');
    expect(result.rowErrors[1]).toBeUndefined();
  });

  it('returns normalized payload for valid order inputs', () => {
    const result = validateOrderForm('  CV Maju Bersama ', [
      { sku: ' SKU-001 ', qty: '2' },
      { sku: 'SKU-003', qty: 4 },
    ]);
    expect(result.valid).toBe(true);
    expect(result.payload).toEqual({
      customer: 'CV Maju Bersama',
      items: [
        { sku: 'SKU-001', qty: 2 },
        { sku: 'SKU-003', qty: 4 },
      ],
    });
  });
});
