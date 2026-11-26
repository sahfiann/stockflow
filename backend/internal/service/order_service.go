package service

import (
	"context"
	"fmt"
	"sort"
	"strings"

	"github.com/sahfiann/stockflow/backend/internal/model"
	"github.com/sahfiann/stockflow/backend/internal/repository"
)

// OrderService validates order payloads and delegates transactional execution to OrderRepository.
type OrderService struct {
	repo *repository.OrderRepository
}

// NewOrderService constructs an OrderService.
func NewOrderService(repo *repository.OrderRepository) *OrderService {
	return &OrderService{repo: repo}
}

// Create validates customer, items, quantities, and duplicate SKUs, sorts SKUs alphabetically,
// and executes order creation atomically.
func (s *OrderService) Create(ctx context.Context, req model.CreateOrderRequest) (model.SalesOrder, error) {
	customer := strings.TrimSpace(req.Customer)
	if customer == "" {
		return model.SalesOrder{}, model.NewValidationError("customer is required")
	}
	if len(req.Items) == 0 {
		return model.SalesOrder{}, model.NewValidationError("items must not be empty")
	}

	seen := make(map[string]struct{}, len(req.Items))
	normalized := make([]model.CreateOrderItemRequest, 0, len(req.Items))

	for _, item := range req.Items {
		sku := strings.TrimSpace(item.SKU)
		if sku == "" {
			return model.SalesOrder{}, model.NewValidationError("item sku is required")
		}
		if item.Qty <= 0 {
			return model.SalesOrder{}, model.NewValidationError(fmt.Sprintf("qty for sku %q must be greater than 0", sku))
		}
		if _, exists := seen[sku]; exists {
			return model.SalesOrder{}, model.NewValidationError(fmt.Sprintf("duplicate sku %q in order items", sku))
		}
		seen[sku] = struct{}{}
		normalized = append(normalized, model.CreateOrderItemRequest{
			SKU: sku,
			Qty: item.Qty,
		})
	}

	sort.Slice(normalized, func(i, j int) bool {
		return normalized[i].SKU < normalized[j].SKU
	})

	return s.repo.Create(ctx, customer, normalized)
}

// GetByID fetches order details by ID.
func (s *OrderService) GetByID(ctx context.Context, id int) (model.SalesOrder, error) {
	if id <= 0 {
		return model.SalesOrder{}, model.NewValidationError("order id must be a positive integer")
	}
	return s.repo.GetByID(ctx, id)
}

// Cancel cancels an existing order and restores stock.
func (s *OrderService) Cancel(ctx context.Context, id int) (model.SalesOrder, error) {
	if id <= 0 {
		return model.SalesOrder{}, model.NewValidationError("order id must be a positive integer")
	}
	return s.repo.Cancel(ctx, id)
}
