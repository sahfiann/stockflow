package model

import "time"

const (
	OrderStatusCreated   = "CREATED"
	OrderStatusCancelled = "CANCELLED"
)

// SalesOrder represents a sales order with integer IDR total and optional cancellation timestamp.
type SalesOrder struct {
	ID          int              `json:"id"`
	Customer    string           `json:"customer"`
	Status      string           `json:"status"`
	Total       int              `json:"total"`
	CreatedAt   time.Time        `json:"created_at"`
	CancelledAt *time.Time       `json:"cancelled_at"`
	Items       []SalesOrderItem `json:"items"`
}

// SalesOrderItem represents a line item inside a sales order.
type SalesOrderItem struct {
	ID        int    `json:"id"`
	OrderID   int    `json:"order_id"`
	SKU       string `json:"sku"`
	Qty       int    `json:"qty"`
	UnitPrice int    `json:"unit_price"`
}

// CreateOrderItemRequest represents a requested SKU and quantity in POST /api/orders.
type CreateOrderItemRequest struct {
	SKU string `json:"sku"`
	Qty int    `json:"qty"`
}

// CreateOrderRequest represents the payload for POST /api/orders.
type CreateOrderRequest struct {
	Customer string                   `json:"customer"`
	Items    []CreateOrderItemRequest `json:"items"`
}
