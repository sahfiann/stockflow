package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/sahfiann/stockflow/backend/internal/model"
)

const pgUniqueViolation = "23505"
const pgForeignKeyViolation = "23503"

// ProductRepository handles PostgreSQL persistence for products and stock movements.
type ProductRepository struct {
	pool *pgxpool.Pool
}

// NewProductRepository constructs a ProductRepository backed by pgxpool.
func NewProductRepository(pool *pgxpool.Pool) *ProductRepository {
	return &ProductRepository{pool: pool}
}

func escapeILIKE(input string) string {
	replacer := strings.NewReplacer(
		`\`, `\\`,
		`%`, `\%`,
		`_`, `\_`,
	)
	return replacer.Replace(input)
}

// List returns paginated products matching optional search and filter values with catalog summary metrics.
func (r *ProductRepository) List(ctx context.Context, search, filter string, page, limit int) (model.ProductListResponse, error) {
	resp := model.ProductListResponse{
		Data:  []model.Product{},
		Page:  page,
		Limit: limit,
	}

	pattern := ""
	if search != "" {
		pattern = "%" + escapeILIKE(search) + "%"
	}

	const countQuery = `
		SELECT COUNT(*)
		FROM products
		WHERE ($1 = '' OR sku ILIKE $1 ESCAPE '\' OR name ILIKE $1 ESCAPE '\')
		  AND (
			$2 = 'all'
			OR ($2 = 'active' AND is_active = TRUE)
			OR ($2 = 'inactive' AND is_active = FALSE)
			OR ($2 = 'low_stock' AND stock <= 10)
		  )
	`
	if err := r.pool.QueryRow(ctx, countQuery, pattern, filter).Scan(&resp.Total); err != nil {
		return resp, fmt.Errorf("count products: %w", err)
	}

	const summaryQuery = `
		SELECT
			COUNT(*) AS total_products,
			COUNT(*) FILTER (WHERE is_active = TRUE) AS active_products,
			COALESCE(SUM(price::BIGINT * stock::BIGINT), 0) AS total_stock_value,
			COUNT(*) FILTER (WHERE stock <= $1) AS low_stock_count
		FROM products
	`
	if err := r.pool.QueryRow(ctx, summaryQuery, model.LowStockThreshold).Scan(
		&resp.Summary.TotalProducts,
		&resp.Summary.ActiveProducts,
		&resp.Summary.TotalStockValue,
		&resp.Summary.LowStockCount,
	); err != nil {
		return resp, fmt.Errorf("query product summary: %w", err)
	}

	offset := (page - 1) * limit
	const listQuery = `
		SELECT
			p.id,
			p.sku,
			p.name,
			p.price,
			p.stock,
			p.is_active,
			p.created_at,
			sm.last_movement_at
		FROM products p
		LEFT JOIN (
			SELECT product_id, MAX(created_at) AS last_movement_at
			FROM stock_movements
			GROUP BY product_id
		) sm ON sm.product_id = p.id
		WHERE ($1 = '' OR p.sku ILIKE $1 ESCAPE '\' OR p.name ILIKE $1 ESCAPE '\')
		  AND (
			$2 = 'all'
			OR ($2 = 'active' AND p.is_active = TRUE)
			OR ($2 = 'inactive' AND p.is_active = FALSE)
			OR ($2 = 'low_stock' AND p.stock <= 10)
		  )
		ORDER BY p.id ASC
		LIMIT $3 OFFSET $4
	`
	rows, err := r.pool.Query(ctx, listQuery, pattern, filter, limit, offset)
	if err != nil {
		return resp, fmt.Errorf("query products: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var p model.Product
		if err := rows.Scan(
			&p.ID,
			&p.SKU,
			&p.Name,
			&p.Price,
			&p.Stock,
			&p.IsActive,
			&p.CreatedAt,
			&p.LastMovementAt,
		); err != nil {
			return resp, fmt.Errorf("scan product: %w", err)
		}
		resp.Data = append(resp.Data, p)
	}
	if err := rows.Err(); err != nil {
		return resp, fmt.Errorf("iterate products: %w", err)
	}

	return resp, nil
}

// Create inserts a new product and maps unique SKU violations to AppError 409.
func (r *ProductRepository) Create(ctx context.Context, sku, name string, price, stock int, isActive bool) (model.Product, error) {
	const query = `
		INSERT INTO products (sku, name, price, stock, is_active)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, sku, name, price, stock, is_active, created_at
	`
	var p model.Product
	err := r.pool.QueryRow(ctx, query, sku, name, price, stock, isActive).Scan(
		&p.ID,
		&p.SKU,
		&p.Name,
		&p.Price,
		&p.Stock,
		&p.IsActive,
		&p.CreatedAt,
	)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == pgUniqueViolation {
			return p, model.NewDuplicateSKUError(sku)
		}
		return p, fmt.Errorf("insert product: %w", err)
	}

	return p, nil
}

// Update modifies an existing product by ID and returns 404 or 409 on missing ID or duplicate SKU.
func (r *ProductRepository) Update(ctx context.Context, id int, sku, name string, price int, isActive *bool) (model.Product, error) {
	const query = `
		UPDATE products
		SET
			sku = $1,
			name = $2,
			price = $3,
			is_active = COALESCE($4, is_active)
		WHERE id = $5
		RETURNING
			id,
			sku,
			name,
			price,
			stock,
			is_active,
			created_at,
			(SELECT MAX(created_at) FROM stock_movements WHERE product_id = products.id) AS last_movement_at
	`
	var p model.Product
	err := r.pool.QueryRow(ctx, query, sku, name, price, isActive, id).Scan(
		&p.ID,
		&p.SKU,
		&p.Name,
		&p.Price,
		&p.Stock,
		&p.IsActive,
		&p.CreatedAt,
		&p.LastMovementAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return p, model.NewNotFoundError(fmt.Sprintf("product %d not found", id))
		}
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == pgUniqueViolation {
			return p, model.NewDuplicateSKUError(sku)
		}
		return p, fmt.Errorf("update product: %w", err)
	}

	return p, nil
}

// Delete removes a product by ID unless it has stock movement history (409 PRODUCT_HAS_HISTORY).
func (r *ProductRepository) Delete(ctx context.Context, id int) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin delete product tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var exists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM products WHERE id = $1)`, id).Scan(&exists); err != nil {
		return fmt.Errorf("check product existence: %w", err)
	}
	if !exists {
		return model.NewNotFoundError(fmt.Sprintf("product %d not found", id))
	}

	var hasHistory bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM stock_movements WHERE product_id = $1)`, id).Scan(&hasHistory); err != nil {
		return fmt.Errorf("check product movement history: %w", err)
	}
	if hasHistory {
		return model.NewProductHasHistoryError()
	}

	tag, err := tx.Exec(ctx, `DELETE FROM products WHERE id = $1`, id)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == pgForeignKeyViolation {
			if strings.Contains(pgErr.ConstraintName, "stock_movements") {
				return model.NewProductHasHistoryError()
			}
			return &model.AppError{
				Status: 409,
				Detail: model.ErrorDetail{
					Code:    model.ErrCodeConflict,
					Message: "product is referenced by existing records",
				},
			}
		}
		return fmt.Errorf("delete product: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return model.NewNotFoundError(fmt.Sprintf("product %d not found", id))
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit delete product tx: %w", err)
	}
	return nil
}

// AdjustStock atomically updates product stock and inserts a stock_movements row inside a pgx.Tx.
func (r *ProductRepository) AdjustStock(ctx context.Context, id int, movementType string, qty int, note *string) (model.Product, error) {
	var p model.Product

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return p, fmt.Errorf("begin adjust stock tx: %w", err)
	}
	defer func() {
		_ = tx.Rollback(ctx)
	}()

	if movementType == model.MovementTypeIn {
		const inQuery = `
			UPDATE products
			SET stock = stock + $1
			WHERE id = $2
			RETURNING id, sku, name, price, stock, is_active, created_at
		`
		err = tx.QueryRow(ctx, inQuery, qty, id).Scan(
			&p.ID, &p.SKU, &p.Name, &p.Price, &p.Stock, &p.IsActive, &p.CreatedAt,
		)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return p, model.NewNotFoundError(fmt.Sprintf("product %d not found", id))
			}
			return p, fmt.Errorf("increment stock: %w", err)
		}
	} else {
		const outQuery = `
			UPDATE products
			SET stock = stock - $1
			WHERE id = $2 AND stock >= $1
			RETURNING id, sku, name, price, stock, is_active, created_at
		`
		err = tx.QueryRow(ctx, outQuery, qty, id).Scan(
			&p.ID, &p.SKU, &p.Name, &p.Price, &p.Stock, &p.IsActive, &p.CreatedAt,
		)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				var available int
				checkErr := tx.QueryRow(ctx, `SELECT stock FROM products WHERE id = $1`, id).Scan(&available)
				if errors.Is(checkErr, pgx.ErrNoRows) {
					return p, model.NewNotFoundError(fmt.Sprintf("product %d not found", id))
				}
				if checkErr != nil {
					return p, fmt.Errorf("check available stock: %w", checkErr)
				}
				return p, model.NewInsufficientStockError("", available)
			}
			return p, fmt.Errorf("decrement stock: %w", err)
		}
	}

	const insertMovement = `
		INSERT INTO stock_movements (product_id, type, qty, note)
		VALUES ($1, $2, $3, $4)
		RETURNING created_at
	`
	var movementCreatedAt time.Time
	if err := tx.QueryRow(ctx, insertMovement, id, movementType, qty, note).Scan(&movementCreatedAt); err != nil {
		return p, fmt.Errorf("insert stock movement: %w", err)
	}
	p.LastMovementAt = &movementCreatedAt

	if err := tx.Commit(ctx); err != nil {
		return p, fmt.Errorf("commit adjust stock tx: %w", err)
	}
	return p, nil
}

// ListMovements returns stock movement history for a product ordered newest first.
func (r *ProductRepository) ListMovements(ctx context.Context, productID int) (model.MovementListResponse, error) {
	resp := model.MovementListResponse{
		Data: []model.StockMovement{},
	}

	var exists bool
	if err := r.pool.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM products WHERE id = $1)`, productID).Scan(&exists); err != nil {
		return resp, fmt.Errorf("check product existence: %w", err)
	}
	if !exists {
		return resp, model.NewNotFoundError(fmt.Sprintf("product %d not found", productID))
	}

	const query = `
		SELECT id, product_id, type, qty, note, created_at
		FROM stock_movements
		WHERE product_id = $1
		ORDER BY created_at DESC, id DESC
	`
	rows, err := r.pool.Query(ctx, query, productID)
	if err != nil {
		return resp, fmt.Errorf("query stock movements: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var m model.StockMovement
		if err := rows.Scan(&m.ID, &m.ProductID, &m.Type, &m.Qty, &m.Note, &m.CreatedAt); err != nil {
			return resp, fmt.Errorf("scan stock movement: %w", err)
		}
		resp.Data = append(resp.Data, m)
	}
	if err := rows.Err(); err != nil {
		return resp, fmt.Errorf("iterate stock movements: %w", err)
	}

	return resp, nil
}
