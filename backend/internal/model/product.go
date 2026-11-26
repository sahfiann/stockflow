package model

import "time"

const (
	MovementTypeIn  = "in"
	MovementTypeOut = "out"

	LowStockThreshold = 10
)

// Product represents a product catalog item with integer IDR pricing and last movement timestamp.
type Product struct {
	ID             int        `json:"id"`
	SKU            string     `json:"sku"`
	Name           string     `json:"name"`
	Price          int        `json:"price"`
	Stock          int        `json:"stock"`
	IsActive       bool       `json:"is_active"`
	CreatedAt      time.Time  `json:"created_at"`
	LastMovementAt *time.Time `json:"last_movement_at"`
}

// ProductSummary provides aggregate catalog and inventory metrics.
type ProductSummary struct {
	TotalProducts   int `json:"total_products"`
	ActiveProducts  int `json:"active_products"`
	TotalStockValue int `json:"total_stock_value"`
	LowStockCount   int `json:"low_stock_count"`
}

// ProductListResponse is the paginated response for GET /api/products.
type ProductListResponse struct {
	Data    []Product      `json:"data"`
	Page    int            `json:"page"`
	Limit   int            `json:"limit"`
	Total   int            `json:"total"`
	Summary ProductSummary `json:"summary"`
}

// CreateProductRequest represents the payload for POST /api/products.
type CreateProductRequest struct {
	SKU      string `json:"sku"`
	Name     string `json:"name"`
	Price    *int   `json:"price"`
	Stock    *int   `json:"stock"`
	IsActive *bool  `json:"is_active"`
}

// UpdateProductRequest represents the payload for PUT /api/products/{id}.
type UpdateProductRequest struct {
	SKU      string `json:"sku"`
	Name     string `json:"name"`
	Price    *int   `json:"price"`
	IsActive *bool  `json:"is_active"`
}

// StockMovement represents a single stock adjustment or fulfillment history record.
type StockMovement struct {
	ID        int       `json:"id"`
	ProductID int       `json:"product_id"`
	Type      string    `json:"type"`
	Qty       int       `json:"qty"`
	Note      *string   `json:"note"`
	CreatedAt time.Time `json:"created_at"`
}

// AdjustStockRequest represents the payload for POST /api/products/{id}/stock.
type AdjustStockRequest struct {
	Type string  `json:"type"`
	Qty  int     `json:"qty"`
	Note *string `json:"note"`
}

// MovementListResponse wraps the list of stock movements for GET /api/products/{id}/movements.
type MovementListResponse struct {
	Data []StockMovement `json:"data"`
}
