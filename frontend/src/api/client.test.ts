import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './client';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('apiClient.listAllProducts', () => {
  it('loads every product page when the catalog exceeds the API page limit', async () => {
    const total = 205;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      const page = Number(url.searchParams.get('page'));
      const limit = Number(url.searchParams.get('limit'));
      const data = Array.from({ length: Math.max(0, Math.min(limit, total - (page - 1) * limit)) }, (_, index) => {
        const productNumber = (page - 1) * limit + index + 1;
        return {
          id: productNumber,
          sku: `SKU-${productNumber}`,
          name: `Product ${productNumber}`,
          price: 100,
          stock: 10,
          is_active: true,
          created_at: '2026-01-01T00:00:00.000Z',
          last_movement_at: null,
        };
      });

      return new Response(JSON.stringify({
        data,
        page,
        limit,
        total,
        summary: {
          total_products: total,
          active_products: total,
          total_stock_value: total * 1000,
          low_stock_count: total,
        },
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const products = await apiClient.listAllProducts();

    expect(products).toHaveLength(total);
    expect(products[100].sku).toBe('SKU-101');
    expect(products[204].sku).toBe('SKU-205');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls.map(([url]) => new URL(String(url), 'http://localhost').searchParams.get('page')))
      .toEqual(['1', '2', '3']);
  });
});
