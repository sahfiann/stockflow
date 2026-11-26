package service_test

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/sahfiann/stockflow/backend/internal/database"
	"github.com/sahfiann/stockflow/backend/internal/model"
	"github.com/sahfiann/stockflow/backend/internal/repository"
	"github.com/sahfiann/stockflow/backend/internal/service"
)

func setupTestServices(t *testing.T) (*pgxpool.Pool, *service.ProductService, *service.OrderService) {
	t.Helper()

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		dbURL = "postgres://stockflow:stockflow_secret@localhost:5432/stockflow?sslmode=disable"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	pool, err := database.NewPool(ctx, dbURL)
	if err != nil {
		t.Fatalf("connect test database: %v", err)
	}
	t.Cleanup(pool.Close)

	productRepo := repository.NewProductRepository(pool)
	orderRepo := repository.NewOrderRepository(pool)

	return pool, service.NewProductService(productRepo), service.NewOrderService(orderRepo)
}

func cleanupProductsAndOrders(t *testing.T, pool *pgxpool.Pool, skus []string) {
	t.Helper()
	if len(skus) == 0 {
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// Delete referencing order items, orphaned test orders, movements, then products.
	_, err := pool.Exec(ctx, `
		WITH deleted_items AS (
			DELETE FROM sales_order_items
			WHERE sku = ANY($1)
			RETURNING order_id
		)
		DELETE FROM sales_orders
		WHERE id IN (SELECT DISTINCT order_id FROM deleted_items)
		  AND NOT EXISTS (
			SELECT 1 FROM sales_order_items soi WHERE soi.order_id = sales_orders.id
		  )
	`, skus)
	if err != nil {
		t.Logf("cleanup orders warning: %v", err)
	}

	_, err = pool.Exec(ctx, `
		DELETE FROM stock_movements
		WHERE product_id IN (SELECT id FROM products WHERE sku = ANY($1))
	`, skus)
	if err != nil {
		t.Logf("cleanup movements warning: %v", err)
	}

	_, err = pool.Exec(ctx, `DELETE FROM products WHERE sku = ANY($1)`, skus)
	if err != nil {
		t.Logf("cleanup products warning: %v", err)
	}
}

func TestAdjustStockHappyPathAndInsufficient(t *testing.T) {
	pool, productSvc, _ := setupTestServices(t)
	ctx := context.Background()

	sku := fmt.Sprintf("TEST-ADJ-%d", time.Now().UnixNano())
	t.Cleanup(func() {
		cleanupProductsAndOrders(t, pool, []string{sku})
	})

	price := 150000
	initialStock := 10
	created, err := productSvc.Create(ctx, model.CreateProductRequest{
		SKU:   sku,
		Name:  "Test Adjust Product",
		Price: &price,
		Stock: &initialStock,
	})
	if err != nil {
		t.Fatalf("create product: %v", err)
	}

	inNote := "Initial test restock"
	updatedIn, err := productSvc.AdjustStock(ctx, created.ID, model.AdjustStockRequest{
		Type: model.MovementTypeIn,
		Qty:  5,
		Note: &inNote,
	})
	if err != nil {
		t.Fatalf("adjust stock in: %v", err)
	}
	if updatedIn.Stock != 15 {
		t.Fatalf("expected stock 15 after in, got %d", updatedIn.Stock)
	}

	outNote := "Manual test dispatch"
	updatedOut, err := productSvc.AdjustStock(ctx, created.ID, model.AdjustStockRequest{
		Type: model.MovementTypeOut,
		Qty:  3,
		Note: &outNote,
	})
	if err != nil {
		t.Fatalf("adjust stock out: %v", err)
	}
	if updatedOut.Stock != 12 {
		t.Fatalf("expected stock 12 after out, got %d", updatedOut.Stock)
	}

	movements, err := productSvc.ListMovements(ctx, created.ID)
	if err != nil {
		t.Fatalf("list movements: %v", err)
	}
	if len(movements.Data) != 2 {
		t.Fatalf("expected 2 movements, got %d", len(movements.Data))
	}
	if movements.Data[0].Type != model.MovementTypeOut || movements.Data[0].Qty != 3 {
		t.Fatalf("expected newest movement to be out qty=3, got %+v", movements.Data[0])
	}
	if movements.Data[1].Type != model.MovementTypeIn || movements.Data[1].Qty != 5 {
		t.Fatalf("expected second movement to be in qty=5, got %+v", movements.Data[1])
	}

	// Attempt outbound exceeding stock (12)
	_, err = productSvc.AdjustStock(ctx, created.ID, model.AdjustStockRequest{
		Type: model.MovementTypeOut,
		Qty:  20,
	})
	var appErr *model.AppError
	if !errors.As(err, &appErr) {
		t.Fatalf("expected AppError, got %v", err)
	}
	if appErr.Status != http.StatusConflict || appErr.Detail.Code != model.ErrCodeInsufficientStock {
		t.Fatalf("expected 409 INSUFFICIENT_STOCK, got %+v", appErr)
	}
	if appErr.Detail.Available == nil || *appErr.Detail.Available != 12 {
		t.Fatalf("expected available=12, got %v", appErr.Detail.Available)
	}
}

func TestCreateOrderAtomicRollbackOnSecondItemInsufficientStock(t *testing.T) {
	pool, productSvc, orderSvc := setupTestServices(t)
	ctx := context.Background()

	suffix := time.Now().UnixNano()
	skuA := fmt.Sprintf("TEST-ROLLBACK-A-%d", suffix)
	skuB := fmt.Sprintf("TEST-ROLLBACK-B-%d", suffix)
	t.Cleanup(func() {
		cleanupProductsAndOrders(t, pool, []string{skuA, skuB})
	})

	priceA := 200000
	stockA := 10
	prodA, err := productSvc.Create(ctx, model.CreateProductRequest{
		SKU:   skuA,
		Name:  "Rollback Item A",
		Price: &priceA,
		Stock: &stockA,
	})
	if err != nil {
		t.Fatalf("create prodA: %v", err)
	}

	priceB := 300000
	stockB := 2
	prodB, err := productSvc.Create(ctx, model.CreateProductRequest{
		SKU:   skuB,
		Name:  "Rollback Item B",
		Price: &priceB,
		Stock: &stockB,
	})
	if err != nil {
		t.Fatalf("create prodB: %v", err)
	}

	// Item A has enough stock (4 <= 10), Item B has insufficient stock (5 > 2).
	_, err = orderSvc.Create(ctx, model.CreateOrderRequest{
		Customer: "PT Rollback Uji",
		Items: []model.CreateOrderItemRequest{
			{SKU: skuA, Qty: 4},
			{SKU: skuB, Qty: 5},
		},
	})

	var appErr *model.AppError
	if !errors.As(err, &appErr) {
		t.Fatalf("expected AppError, got %v", err)
	}
	if appErr.Status != http.StatusConflict || appErr.Detail.Code != model.ErrCodeInsufficientStock {
		t.Fatalf("expected 409 INSUFFICIENT_STOCK, got %+v", appErr)
	}
	if appErr.Detail.SKU != skuB {
		t.Fatalf("expected insufficient SKU %q, got %q", skuB, appErr.Detail.SKU)
	}
	if appErr.Detail.Available == nil || *appErr.Detail.Available != 2 {
		t.Fatalf("expected available=2, got %v", appErr.Detail.Available)
	}

	// Verify atomic rollback: prodA stock must still be 10 and prodB stock must still be 2.
	var finalStockA, finalStockB int
	if err := pool.QueryRow(ctx, `SELECT stock FROM products WHERE id = $1`, prodA.ID).Scan(&finalStockA); err != nil {
		t.Fatalf("query prodA stock: %v", err)
	}
	if err := pool.QueryRow(ctx, `SELECT stock FROM products WHERE id = $1`, prodB.ID).Scan(&finalStockB); err != nil {
		t.Fatalf("query prodB stock: %v", err)
	}
	if finalStockA != 10 {
		t.Fatalf("expected prodA stock rolled back to 10, got %d", finalStockA)
	}
	if finalStockB != 2 {
		t.Fatalf("expected prodB stock untouched at 2, got %d", finalStockB)
	}

	var movementCount int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM stock_movements WHERE product_id IN ($1, $2)`, prodA.ID, prodB.ID).Scan(&movementCount); err != nil {
		t.Fatalf("query movement count: %v", err)
	}
	if movementCount != 0 {
		t.Fatalf("expected 0 stock movements after rollback, got %d", movementCount)
	}
}

func TestCreateOrderConcurrencyNoOversell(t *testing.T) {
	pool, productSvc, orderSvc := setupTestServices(t)
	ctx := context.Background()

	sku := fmt.Sprintf("TEST-CONC-%d", time.Now().UnixNano())
	t.Cleanup(func() {
		cleanupProductsAndOrders(t, pool, []string{sku})
	})

	price := 500000
	initialStock := 5
	prod, err := productSvc.Create(ctx, model.CreateProductRequest{
		SKU:   sku,
		Name:  "Concurrency Limited Item",
		Price: &price,
		Stock: &initialStock,
	})
	if err != nil {
		t.Fatalf("create product: %v", err)
	}

	const workers = 10
	var (
		wg                sync.WaitGroup
		mu                sync.Mutex
		successCount      int
		insufficientCount int
		unexpectedErrs    []error
	)

	startGate := make(chan struct{})
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func(workerID int) {
			defer wg.Done()
			<-startGate

			_, orderErr := orderSvc.Create(ctx, model.CreateOrderRequest{
				Customer: fmt.Sprintf("Concurrent Customer %d", workerID),
				Items: []model.CreateOrderItemRequest{
					{SKU: sku, Qty: 1},
				},
			})

			mu.Lock()
			defer mu.Unlock()
			if orderErr == nil {
				successCount++
				return
			}
			var appErr *model.AppError
			if errors.As(orderErr, &appErr) && appErr.Status == http.StatusConflict && appErr.Detail.Code == model.ErrCodeInsufficientStock {
				insufficientCount++
				return
			}
			unexpectedErrs = append(unexpectedErrs, orderErr)
		}(i)
	}

	close(startGate)
	wg.Wait()

	if len(unexpectedErrs) > 0 {
		t.Fatalf("unexpected errors during concurrency test: %v", unexpectedErrs)
	}
	if successCount != initialStock {
		t.Fatalf("expected %d successful orders, got %d", initialStock, successCount)
	}
	if insufficientCount != workers-initialStock {
		t.Fatalf("expected %d insufficient stock rejections, got %d", workers-initialStock, insufficientCount)
	}

	var finalStock int
	if err := pool.QueryRow(ctx, `SELECT stock FROM products WHERE id = $1`, prod.ID).Scan(&finalStock); err != nil {
		t.Fatalf("query final stock: %v", err)
	}
	if finalStock != 0 {
		t.Fatalf("expected final stock 0 (never negative), got %d", finalStock)
	}

	var outboundQtySum int
	if err := pool.QueryRow(ctx, `SELECT COALESCE(SUM(qty), 0) FROM stock_movements WHERE product_id = $1 AND type = 'out'`, prod.ID).Scan(&outboundQtySum); err != nil {
		t.Fatalf("query outbound movements sum: %v", err)
	}
	if outboundQtySum != initialStock {
		t.Fatalf("expected outbound movements sum %d, got %d", initialStock, outboundQtySum)
	}
}

func TestOrderCancelRestoresStockAndRejectsDoubleCancel(t *testing.T) {
	pool, productSvc, orderSvc := setupTestServices(t)
	ctx := context.Background()

	sku := fmt.Sprintf("TEST-CANCEL-%d", time.Now().UnixNano())
	t.Cleanup(func() {
		cleanupProductsAndOrders(t, pool, []string{sku})
	})

	price := 125000
	initialStock := 8
	prod, err := productSvc.Create(ctx, model.CreateProductRequest{
		SKU:   sku,
		Name:  "Cancelable Order Product",
		Price: &price,
		Stock: &initialStock,
	})
	if err != nil {
		t.Fatalf("create product: %v", err)
	}

	order, err := orderSvc.Create(ctx, model.CreateOrderRequest{
		Customer: "PT Batal Uji",
		Items: []model.CreateOrderItemRequest{
			{SKU: sku, Qty: 3},
		},
	})
	if err != nil {
		t.Fatalf("create order: %v", err)
	}
	if order.Total != 3*price {
		t.Fatalf("expected server total %d, got %d", 3*price, order.Total)
	}

	fetched, err := orderSvc.GetByID(ctx, order.ID)
	if err != nil {
		t.Fatalf("get order: %v", err)
	}
	if fetched.Status != model.OrderStatusCreated || len(fetched.Items) != 1 {
		t.Fatalf("unexpected fetched order: %+v", fetched)
	}

	cancelled, err := orderSvc.Cancel(ctx, order.ID)
	if err != nil {
		t.Fatalf("cancel order: %v", err)
	}
	if cancelled.Status != model.OrderStatusCancelled || cancelled.CancelledAt == nil {
		t.Fatalf("expected CANCELLED with cancelled_at set, got %+v", cancelled)
	}

	var restoredStock int
	if err := pool.QueryRow(ctx, `SELECT stock FROM products WHERE id = $1`, prod.ID).Scan(&restoredStock); err != nil {
		t.Fatalf("query restored stock: %v", err)
	}
	if restoredStock != initialStock {
		t.Fatalf("expected stock restored to %d, got %d", initialStock, restoredStock)
	}

	_, err = orderSvc.Cancel(ctx, order.ID)
	var appErr *model.AppError
	if !errors.As(err, &appErr) {
		t.Fatalf("expected AppError on double cancel, got %v", err)
	}
	if appErr.Status != http.StatusConflict {
		t.Fatalf("expected 409 on double cancel, got %d", appErr.Status)
	}
}
