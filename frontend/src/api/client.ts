import type {
  AdjustStockRequest,
  ApiErrorEnvelope,
  CreateOrderRequest,
  CreateProductRequest,
  MovementListResponse,
  Product,
  ProductFilter,
  ProductListResponse,
  SalesOrder,
  UpdateProductRequest,
} from '../types/api';

export interface ApiClientErrorInit {
  status: number;
  code: string;
  sku?: string;
  available?: number;
  serverMessage?: string;
  message: string;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly sku?: string;
  readonly available?: number;
  readonly serverMessage?: string;

  constructor(init: ApiClientErrorInit) {
    super(init.message);
    this.name = 'ApiClientError';
    this.status = init.status;
    this.code = init.code;
    this.sku = init.sku;
    this.available = init.available;
    this.serverMessage = init.serverMessage;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseErrorEnvelope(payload: unknown): ApiErrorEnvelope | null {
  if (!isRecord(payload) || !isRecord(payload.error)) {
    return null;
  }
  const errObj = payload.error;
  if (typeof errObj.code !== 'string') {
    return null;
  }

  return {
    error: {
      code: errObj.code,
      sku: typeof errObj.sku === 'string' ? errObj.sku : undefined,
      available: typeof errObj.available === 'number' ? errObj.available : undefined,
      message: typeof errObj.message === 'string' ? errObj.message : undefined,
    },
  };
}

function buildHumanErrorMessage(status: number, envelope: ApiErrorEnvelope | null): string {
  if (!envelope) {
    return `Request failed with status ${status}`;
  }

  const { code, sku, available, message } = envelope.error;
  if (code === 'INSUFFICIENT_STOCK') {
    const availText = available !== undefined ? ` (available: ${available})` : '';
    const skuText = sku ? ` for ${sku}` : '';
    return `Insufficient stock${skuText}${availText}`;
  }
  if (code === 'PRODUCT_HAS_HISTORY') {
    return 'Cannot delete product because it already has stock movement history.';
  }
  if (message) {
    return message;
  }
  return `${code} (HTTP ${status})`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers,
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Network connection failed';
    throw new ApiClientError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: `Unable to reach StockFlow API: ${detail}`,
    });
  }

  if (!response.ok) {
    let parsedPayload: unknown = null;
    try {
      const text = await response.text();
      if (text) {
        parsedPayload = JSON.parse(text) as unknown;
      }
    } catch {
      parsedPayload = null;
    }

    const envelope = parseErrorEnvelope(parsedPayload);
    if (envelope) {
      throw new ApiClientError({
        status: response.status,
        code: envelope.error.code,
        sku: envelope.error.sku,
        available: envelope.error.available,
        serverMessage: envelope.error.message,
        message: buildHumanErrorMessage(response.status, envelope),
      });
    }

    throw new ApiClientError({
      status: response.status,
      code: 'HTTP_ERROR',
      message: `Server returned HTTP ${response.status}`,
    });
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export interface ListProductsParams {
  search?: string;
  filter?: ProductFilter;
  page?: number;
  limit?: number;
}

export function getApiErrorMessage(err: unknown): string {
  if (err instanceof ApiClientError) {
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'An unexpected error occurred';
}

export const apiClient = {
  listProducts(params: ListProductsParams = {}): Promise<ProductListResponse> {
    const query = new URLSearchParams();
    if (params.search !== undefined && params.search.trim() !== '') {
      query.set('search', params.search.trim());
    }
    if (params.filter !== undefined) {
      query.set('filter', params.filter);
    }
    if (params.page !== undefined) {
      query.set('page', String(params.page));
    }
    if (params.limit !== undefined) {
      query.set('limit', String(params.limit));
    }
    const qs = query.toString();
    return request<ProductListResponse>(qs ? `/api/products?${qs}` : '/api/products');
  },

  async listAllProducts(params: Omit<ListProductsParams, 'page' | 'limit'> = {}): Promise<Product[]> {
    const limit = 100;
    const firstPage = await apiClient.listProducts({ ...params, page: 1, limit });
    const products = [...firstPage.data];
    const totalPages = Math.ceil(firstPage.total / limit);

    for (let page = 2; page <= totalPages; page += 1) {
      const response = await apiClient.listProducts({ ...params, page, limit });
      products.push(...response.data);
    }

    return products;
  },

  createProduct(payload: CreateProductRequest): Promise<Product> {
    return request<Product>('/api/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateProduct(id: number, payload: UpdateProductRequest): Promise<Product> {
    return request<Product>(`/api/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteProduct(id: number): Promise<void> {
    return request<void>(`/api/products/${id}`, {
      method: 'DELETE',
    });
  },

  adjustStock(id: number, payload: AdjustStockRequest): Promise<Product> {
    return request<Product>(`/api/products/${id}/stock`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listMovements(id: number): Promise<MovementListResponse> {
    return request<MovementListResponse>(`/api/products/${id}/movements`);
  },

  createOrder(payload: CreateOrderRequest): Promise<SalesOrder> {
    return request<SalesOrder>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getOrder(id: number): Promise<SalesOrder> {
    return request<SalesOrder>(`/api/orders/${id}`);
  },

  cancelOrder(id: number): Promise<SalesOrder> {
    return request<SalesOrder>(`/api/orders/${id}/cancel`, {
      method: 'POST',
    });
  },
};
