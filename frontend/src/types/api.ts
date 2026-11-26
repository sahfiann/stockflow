export type MovementType = 'in' | 'out';

export type OrderStatus = 'CREATED' | 'CANCELLED';

export type ProductFilter = 'all' | 'active' | 'inactive' | 'low_stock';

export interface Product {
  id: number;
  sku: string;
  name: string;
  price: number;
  stock: number;
  is_active: boolean;
  created_at: string;
  last_movement_at: string | null;
}

export interface ProductSummary {
  total_products: number;
  active_products: number;
  total_stock_value: number;
  low_stock_count: number;
}

export interface ProductListResponse {
  data: Product[];
  page: number;
  limit: number;
  total: number;
  summary: ProductSummary;
}

export interface CreateProductRequest {
  sku: string;
  name: string;
  price: number;
  stock?: number;
  is_active?: boolean;
}

export interface UpdateProductRequest {
  sku: string;
  name: string;
  price: number;
  is_active?: boolean;
}

export interface StockMovement {
  id: number;
  product_id: number;
  type: MovementType;
  qty: number;
  note: string | null;
  created_at: string;
}

export interface MovementListResponse {
  data: StockMovement[];
}

export interface AdjustStockRequest {
  type: MovementType;
  qty: number;
  note?: string;
}

export interface SalesOrderItem {
  id: number;
  order_id: number;
  sku: string;
  qty: number;
  unit_price: number;
}

export interface SalesOrder {
  id: number;
  customer: string;
  status: OrderStatus;
  total: number;
  created_at: string;
  cancelled_at: string | null;
  items: SalesOrderItem[];
}

export interface CreateOrderItemRequest {
  sku: string;
  qty: number;
}

export interface CreateOrderRequest {
  customer: string;
  items: CreateOrderItemRequest[];
}

export interface ApiErrorDetail {
  code: string;
  sku?: string;
  available?: number;
  message?: string;
}

export interface ApiErrorEnvelope {
  error: ApiErrorDetail;
}
