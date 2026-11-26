package service

import (
	"context"
	"strings"

	"github.com/sahfiann/stockflow/backend/internal/model"
	"github.com/sahfiann/stockflow/backend/internal/repository"
)

const (
	defaultPage  = 1
	defaultLimit = 20
	maxLimit     = 100
)

// ProductService enforces validation and business rules for products and stock adjustments.
type ProductService struct {
	repo *repository.ProductRepository
}

// NewProductService constructs a ProductService.
func NewProductService(repo *repository.ProductRepository) *ProductService {
	return &ProductService{repo: repo}
}

// List validates pagination parameters and delegates catalog retrieval.
func (s *ProductService) List(ctx context.Context, search, filter string, page, limit int) (model.ProductListResponse, error) {
	if page == 0 {
		page = defaultPage
	}
	if limit == 0 {
		limit = defaultLimit
	}
	if filter == "" {
		filter = "all"
	}
	if filter != "all" && filter != "active" && filter != "inactive" && filter != "low_stock" {
		return model.ProductListResponse{}, model.NewValidationError("filter must be all, active, inactive, or low_stock")
	}
	if page < 1 {
		return model.ProductListResponse{}, model.NewValidationError("page must be greater than or equal to 1")
	}
	if limit < 1 || limit > maxLimit {
		return model.ProductListResponse{}, model.NewValidationError("limit must be between 1 and 100")
	}

	return s.repo.List(ctx, strings.TrimSpace(search), filter, page, limit)
}

// Create validates input and creates a new product.
func (s *ProductService) Create(ctx context.Context, req model.CreateProductRequest) (model.Product, error) {
	sku := strings.TrimSpace(req.SKU)
	name := strings.TrimSpace(req.Name)

	if sku == "" {
		return model.Product{}, model.NewValidationError("sku is required")
	}
	if name == "" {
		return model.Product{}, model.NewValidationError("name is required")
	}
	if req.Price == nil {
		return model.Product{}, model.NewValidationError("price is required")
	}
	if *req.Price < 0 {
		return model.Product{}, model.NewValidationError("price must be greater than or equal to 0")
	}

	stock := 0
	if req.Stock != nil {
		if *req.Stock < 0 {
			return model.Product{}, model.NewValidationError("stock must be greater than or equal to 0")
		}
		stock = *req.Stock
	}

	isActive := true
	if req.IsActive != nil {
		isActive = *req.IsActive
	}

	return s.repo.Create(ctx, sku, name, *req.Price, stock, isActive)
}

// Update validates input and updates an existing product.
func (s *ProductService) Update(ctx context.Context, id int, req model.UpdateProductRequest) (model.Product, error) {
	if id <= 0 {
		return model.Product{}, model.NewValidationError("product id must be a positive integer")
	}

	sku := strings.TrimSpace(req.SKU)
	name := strings.TrimSpace(req.Name)

	if sku == "" {
		return model.Product{}, model.NewValidationError("sku is required")
	}
	if name == "" {
		return model.Product{}, model.NewValidationError("name is required")
	}
	if req.Price == nil {
		return model.Product{}, model.NewValidationError("price is required")
	}
	if *req.Price < 0 {
		return model.Product{}, model.NewValidationError("price must be greater than or equal to 0")
	}

	return s.repo.Update(ctx, id, sku, name, *req.Price, req.IsActive)
}

// Delete deletes a product if it has no stock movement history.
func (s *ProductService) Delete(ctx context.Context, id int) error {
	if id <= 0 {
		return model.NewValidationError("product id must be a positive integer")
	}
	return s.repo.Delete(ctx, id)
}

// AdjustStock validates movement type and quantity before executing the transactional stock update.
func (s *ProductService) AdjustStock(ctx context.Context, id int, req model.AdjustStockRequest) (model.Product, error) {
	if id <= 0 {
		return model.Product{}, model.NewValidationError("product id must be a positive integer")
	}
	if req.Type != model.MovementTypeIn && req.Type != model.MovementTypeOut {
		return model.Product{}, model.NewValidationError("type must be 'in' or 'out'")
	}
	if req.Qty <= 0 {
		return model.Product{}, model.NewValidationError("qty must be greater than 0")
	}

	var note *string
	if req.Note != nil {
		trimmed := strings.TrimSpace(*req.Note)
		if trimmed != "" {
			note = &trimmed
		}
	}

	return s.repo.AdjustStock(ctx, id, req.Type, req.Qty, note)
}

// ListMovements returns newest-first movement history for a product.
func (s *ProductService) ListMovements(ctx context.Context, id int) (model.MovementListResponse, error) {
	if id <= 0 {
		return model.MovementListResponse{}, model.NewValidationError("product id must be a positive integer")
	}
	return s.repo.ListMovements(ctx, id)
}
