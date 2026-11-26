package repository

import (
	"context"
	"errors"
	"fmt"
	"sort"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/sahfiann/stockflow/backend/internal/model"
)

// OrderRepository handles PostgreSQL persistence for sales orders.
type OrderRepository struct {
	pool *pgxpool.Pool
}

// NewOrderRepository constructs an OrderRepository backed by pgxpool.
func NewOrderRepository(pool *pgxpool.Pool) *OrderRepository {
	return &OrderRepository{pool: pool}
}

type resolvedOrderItem struct {
	productID int
	sku       string
	qty       int
	unitPrice int
}

// Create atomically decrements product stock, calculates server-side pricing/total,
// inserts the sales order and items, and records outbound stock movements in one pgx.Tx.
func (r *OrderRepository) Create(ctx context.Context, customer string, items []model.CreateOrderItemRequest) (model.SalesOrder, error) {
	var order model.SalesOrder

	sortedItems := make([]model.CreateOrderItemRequest, len(items))
	copy(sortedItems, items)
	sort.Slice(sortedItems, func(i, j int) bool {
		return sortedItems[i].SKU < sortedItems[j].SKU
	})

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return order, fmt.Errorf("begin create order tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	resolved := make([]resolvedOrderItem, 0, len(sortedItems))
	total := 0

	const decrementQuery = `
		UPDATE products
		SET stock = stock - $1
		WHERE sku = $2 AND is_active = TRUE AND stock >= $1
		RETURNING id, price
	`

	for _, item := range sortedItems {
		var productID int
		var unitPrice int
		err := tx.QueryRow(ctx, decrementQuery, item.Qty, item.SKU).Scan(&productID, &unitPrice)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				var available int
				var isActive bool
				checkErr := tx.QueryRow(ctx, `SELECT stock, is_active FROM products WHERE sku = $1`, item.SKU).Scan(&available, &isActive)
				if errors.Is(checkErr, pgx.ErrNoRows) {
					return order, model.NewValidationError(fmt.Sprintf("unknown sku %q", item.SKU))
				}
				if checkErr != nil {
					return order, fmt.Errorf("check product for sku %q: %w", item.SKU, checkErr)
				}
				if !isActive {
					return order, model.NewValidationError(fmt.Sprintf("product %q is inactive", item.SKU))
				}
				return order, model.NewInsufficientStockError(item.SKU, available)
			}
			return order, fmt.Errorf("decrement stock for sku %q: %w", item.SKU, err)
		}

		total += item.Qty * unitPrice
		resolved = append(resolved, resolvedOrderItem{
			productID: productID,
			sku:       item.SKU,
			qty:       item.Qty,
			unitPrice: unitPrice,
		})
	}

	const insertOrderQuery = `
		INSERT INTO sales_orders (customer, status, total)
		VALUES ($1, $2, $3)
		RETURNING id, customer, status, total, created_at, cancelled_at
	`
	if err := tx.QueryRow(ctx, insertOrderQuery, customer, model.OrderStatusCreated, total).Scan(
		&order.ID,
		&order.Customer,
		&order.Status,
		&order.Total,
		&order.CreatedAt,
		&order.CancelledAt,
	); err != nil {
		return order, fmt.Errorf("insert sales order: %w", err)
	}

	order.Items = make([]model.SalesOrderItem, 0, len(resolved))
	const insertItemQuery = `
		INSERT INTO sales_order_items (order_id, sku, qty, unit_price)
		VALUES ($1, $2, $3, $4)
		RETURNING id
	`
	const insertMovementQuery = `
		INSERT INTO stock_movements (product_id, type, qty, note)
		VALUES ($1, $2, $3, $4)
	`
	movementNote := fmt.Sprintf("Order #%d fulfillment", order.ID)

	for _, item := range resolved {
		var itemID int
		if err := tx.QueryRow(ctx, insertItemQuery, order.ID, item.sku, item.qty, item.unitPrice).Scan(&itemID); err != nil {
			return order, fmt.Errorf("insert order item for sku %q: %w", item.sku, err)
		}
		if _, err := tx.Exec(ctx, insertMovementQuery, item.productID, model.MovementTypeOut, item.qty, movementNote); err != nil {
			return order, fmt.Errorf("insert stock movement for sku %q: %w", item.sku, err)
		}

		order.Items = append(order.Items, model.SalesOrderItem{
			ID:        itemID,
			OrderID:   order.ID,
			SKU:       item.sku,
			Qty:       item.qty,
			UnitPrice: item.unitPrice,
		})
	}

	if err := tx.Commit(ctx); err != nil {
		return order, fmt.Errorf("commit create order tx: %w", err)
	}
	return order, nil
}

// GetByID retrieves a sales order and its line items by ID.
func (r *OrderRepository) GetByID(ctx context.Context, id int) (model.SalesOrder, error) {
	var order model.SalesOrder
	order.Items = []model.SalesOrderItem{}

	const orderQuery = `
		SELECT id, customer, status, total, created_at, cancelled_at
		FROM sales_orders
		WHERE id = $1
	`
	err := r.pool.QueryRow(ctx, orderQuery, id).Scan(
		&order.ID,
		&order.Customer,
		&order.Status,
		&order.Total,
		&order.CreatedAt,
		&order.CancelledAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return order, model.NewNotFoundError(fmt.Sprintf("order %d not found", id))
		}
		return order, fmt.Errorf("query order %d: %w", id, err)
	}

	const itemsQuery = `
		SELECT id, order_id, sku, qty, unit_price
		FROM sales_order_items
		WHERE order_id = $1
		ORDER BY id ASC
	`
	rows, err := r.pool.Query(ctx, itemsQuery, id)
	if err != nil {
		return order, fmt.Errorf("query order items: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var item model.SalesOrderItem
		if err := rows.Scan(&item.ID, &item.OrderID, &item.SKU, &item.Qty, &item.UnitPrice); err != nil {
			return order, fmt.Errorf("scan order item: %w", err)
		}
		order.Items = append(order.Items, item)
	}
	if err := rows.Err(); err != nil {
		return order, fmt.Errorf("iterate order items: %w", err)
	}

	return order, nil
}

// Cancel locks the order row, rejects already-cancelled orders with 409,
// updates status to CANCELLED, restores product stock, and logs inbound movements.
func (r *OrderRepository) Cancel(ctx context.Context, id int) (model.SalesOrder, error) {
	var order model.SalesOrder
	order.Items = []model.SalesOrderItem{}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return order, fmt.Errorf("begin cancel order tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	const lockQuery = `
		SELECT id, customer, status, total, created_at, cancelled_at
		FROM sales_orders
		WHERE id = $1
		FOR UPDATE
	`
	err = tx.QueryRow(ctx, lockQuery, id).Scan(
		&order.ID,
		&order.Customer,
		&order.Status,
		&order.Total,
		&order.CreatedAt,
		&order.CancelledAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return order, model.NewNotFoundError(fmt.Sprintf("order %d not found", id))
		}
		return order, fmt.Errorf("lock order %d: %w", id, err)
	}

	if order.Status == model.OrderStatusCancelled {
		return order, model.NewOrderAlreadyCancelledError(id)
	}

	const itemsQuery = `
		SELECT id, order_id, sku, qty, unit_price
		FROM sales_order_items
		WHERE order_id = $1
		ORDER BY sku ASC
	`
	rows, err := tx.Query(ctx, itemsQuery, id)
	if err != nil {
		return order, fmt.Errorf("query order items for cancel: %w", err)
	}
	for rows.Next() {
		var item model.SalesOrderItem
		if err := rows.Scan(&item.ID, &item.OrderID, &item.SKU, &item.Qty, &item.UnitPrice); err != nil {
			rows.Close()
			return order, fmt.Errorf("scan order item for cancel: %w", err)
		}
		order.Items = append(order.Items, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return order, fmt.Errorf("iterate order items for cancel: %w", err)
	}
	rows.Close()

	const cancelOrderQuery = `
		UPDATE sales_orders
		SET status = $1, cancelled_at = now()
		WHERE id = $2
		RETURNING status, cancelled_at
	`
	if err := tx.QueryRow(ctx, cancelOrderQuery, model.OrderStatusCancelled, id).Scan(&order.Status, &order.CancelledAt); err != nil {
		return order, fmt.Errorf("update order status to cancelled: %w", err)
	}

	const restoreStockQuery = `
		UPDATE products
		SET stock = stock + $1
		WHERE sku = $2
		RETURNING id
	`
	const insertMovementQuery = `
		INSERT INTO stock_movements (product_id, type, qty, note)
		VALUES ($1, $2, $3, $4)
	`
	note := fmt.Sprintf("Order #%d cancelled", order.ID)

	for _, item := range order.Items {
		var productID int
		if err := tx.QueryRow(ctx, restoreStockQuery, item.Qty, item.SKU).Scan(&productID); err != nil {
			return order, fmt.Errorf("restore stock for sku %q: %w", item.SKU, err)
		}
		if _, err := tx.Exec(ctx, insertMovementQuery, productID, model.MovementTypeIn, item.Qty, note); err != nil {
			return order, fmt.Errorf("insert cancel movement for sku %q: %w", item.SKU, err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return order, fmt.Errorf("commit cancel order tx: %w", err)
	}
	return order, nil
}
