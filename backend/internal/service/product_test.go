package service_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/sahfiann/stockflow/backend/internal/model"
)

func TestListProductsAppliesFiltersBeforePagination(t *testing.T) {
	pool, productSvc, _ := setupTestServices(t)
	ctx := context.Background()

	prefix := fmt.Sprintf("TEST-FILTER-%d", time.Now().UnixNano())
	skus := []string{prefix + "-ACTIVE", prefix + "-INACTIVE", prefix + "-LOW"}
	t.Cleanup(func() {
		cleanupProductsAndOrders(t, pool, skus)
	})

	active, inactive := true, false
	price := 100
	products := []model.CreateProductRequest{
		{SKU: skus[0], Name: "Filter active", Price: &price, Stock: intPtr(20), IsActive: &active},
		{SKU: skus[1], Name: "Filter inactive", Price: &price, Stock: intPtr(2), IsActive: &inactive},
		{SKU: skus[2], Name: "Filter low stock", Price: &price, Stock: intPtr(3), IsActive: &active},
	}
	for _, product := range products {
		if _, err := productSvc.Create(ctx, product); err != nil {
			t.Fatalf("create product %q: %v", product.SKU, err)
		}
	}

	tests := []struct {
		filter string
		total  int
		check  func(model.Product) bool
	}{
		{filter: "all", total: 3, check: func(model.Product) bool { return true }},
		{filter: "active", total: 2, check: func(p model.Product) bool { return p.IsActive }},
		{filter: "inactive", total: 1, check: func(p model.Product) bool { return !p.IsActive }},
		{filter: "low_stock", total: 2, check: func(p model.Product) bool { return p.Stock <= model.LowStockThreshold }},
	}

	for _, test := range tests {
		t.Run(test.filter, func(t *testing.T) {
			result, err := productSvc.List(ctx, prefix, test.filter, 1, 10)
			if err != nil {
				t.Fatalf("list products: %v", err)
			}
			if result.Total != test.total || len(result.Data) != test.total {
				t.Fatalf("expected %d matching products, got total=%d data=%d", test.total, result.Total, len(result.Data))
			}
			for _, product := range result.Data {
				if !test.check(product) {
					t.Errorf("product %q does not match filter %q", product.SKU, test.filter)
				}
			}
		})
	}
}

func TestListProductsStockValueUsesWideMultiplication(t *testing.T) {
	pool, productSvc, _ := setupTestServices(t)
	ctx := context.Background()

	sku := fmt.Sprintf("TEST-SUMMARY-WIDE-%d", time.Now().UnixNano())
	t.Cleanup(func() {
		cleanupProductsAndOrders(t, pool, []string{sku})
	})

	before, err := productSvc.List(ctx, "", "all", 1, 1)
	if err != nil {
		t.Fatalf("list products before creating high-value product: %v", err)
	}

	price := 3_000_000
	stock := 1_000
	if _, err := productSvc.Create(ctx, model.CreateProductRequest{
		SKU:   sku,
		Name:  "Wide Summary Product",
		Price: &price,
		Stock: &stock,
	}); err != nil {
		t.Fatalf("create high-value product: %v", err)
	}

	after, err := productSvc.List(ctx, "", "all", 1, 1)
	if err != nil {
		t.Fatalf("list products after creating high-value product: %v", err)
	}

	want := int64(before.Summary.TotalStockValue) + int64(price)*int64(stock)
	if got := int64(after.Summary.TotalStockValue); got != want {
		t.Fatalf("expected stock value %d, got %d", want, got)
	}
}

func intPtr(value int) *int {
	return &value
}
