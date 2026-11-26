# StockFlow

StockFlow is a small inventory and sales-order application. It combines a Go REST API, PostgreSQL, and a React + TypeScript client to manage products, stock movements, and transactional orders.

## Quick Start (< 5 Minutes)

Prerequisites: Go 1.25+, Node.js with npm, and Docker Compose. `jq` is optional and is used only to extract IDs in the API example.

Start PostgreSQL from the repository root. On a fresh database volume, the container automatically applies the SQL files in `backend/migrations/`, including the schema and sample data:

```sh
docker compose up -d
```

Run the API in a second terminal:

```sh
cd backend
go run ./cmd/api
```

Run the client in a third terminal:

```sh
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` requests to the Go API at <http://localhost:8080>. The API defaults to `postgres://stockflow:stockflow_secret@localhost:5432/stockflow?sslmode=disable`; set `DATABASE_URL` or `PORT` to override those defaults.

PostgreSQL's initialization scripts run only when its data directory is empty. Restarting a populated volume does not reapply migrations or seed data.

## Running Tests

Start PostgreSQL before running the backend tests. The suite includes PostgreSQL-backed stock/order tests and concurrent-order checks.

```sh
cd backend
go test -race ./...
```

Run the frontend Vitest unit tests and production type-check/build:

```sh
cd frontend
npm test -- --run
npm run build
```

## API Examples (`curl`)

The API listens on port `8080`. The following Bash sequence creates a product, adds stock, creates an order, reads it, and cancels it. It uses `jq` to extract IDs returned by the API; replace those IDs manually if `jq` is unavailable.

```sh
API=http://localhost:8080
SKU="DOCS-$(date +%s)"

# List products
curl -fsS "$API/api/products"

# Create a product (the response contains its id)
PRODUCT_JSON=$(curl -fsS -X POST "$API/api/products" \
  -H 'Content-Type: application/json' \
  --data "{\"sku\":\"$SKU\",\"name\":\"Documentation Demo Widget\",\"price\":150000,\"stock\":20,\"is_active\":true}")
printf '%s\n' "$PRODUCT_JSON"
PRODUCT_ID=$(printf '%s' "$PRODUCT_JSON" | jq -r '.id')

# Add five units to the product
curl -fsS -X POST "$API/api/products/$PRODUCT_ID/stock" \
  -H 'Content-Type: application/json' \
  --data '{"type":"in","qty":5,"note":"Documentation example restock"}'

# Create an order; price is resolved by the server from the product catalog
ORDER_JSON=$(curl -fsS -X POST "$API/api/orders" \
  -H 'Content-Type: application/json' \
  --data "{\"customer\":\"Example Company\",\"items\":[{\"sku\":\"$SKU\",\"qty\":2}]}")
printf '%s\n' "$ORDER_JSON"
ORDER_ID=$(printf '%s' "$ORDER_JSON" | jq -r '.id')

# Read the order and then cancel it (cancellation restores stock)
curl -fsS "$API/api/orders/$ORDER_ID"
curl -fsS -X POST "$API/api/orders/$ORDER_ID/cancel"
```

`POST /api/products` returns `201 Created`. The other successful requests above return `200 OK`. Product prices and quantities are integer values; price and order totals are expressed in whole IDR.

## Design Decisions

### Backend (Go + PostgreSQL)

- **API surface:** `GET /api/products` lists/searches/filters the catalog; `POST`, `PUT /api/products/{id}`, and `DELETE /api/products/{id}` create, update, and delete products. `POST /api/products/{id}/stock` adjusts stock and records a movement; `GET /api/products/{id}/movements` returns its ledger. `POST /api/orders` creates an order, `GET /api/orders/{id}` reads it, and `POST /api/orders/{id}/cancel` cancels it and restores stock.
- **Atomic stock and concurrency:** Stock adjustments and order creation update products and insert `stock_movements` rows inside `pgx.Tx` transactions. Outbound adjustments use a guarded `UPDATE ... WHERE id = $2 AND stock >= $1`; order creation uses `UPDATE ... WHERE sku = $2 AND is_active = TRUE AND stock >= $1`. PostgreSQL row locks serialize concurrent updates and the guard is checked as part of the update, preventing stock from becoming negative. Order items are processed in alphabetical SKU order to reduce deadlocks across multi-product transactions.
- **Cancellation locking:** Cancellation locks the order using `SELECT ... FOR UPDATE`, rejects an already-cancelled order, and restores stock plus inbound movement rows in the same transaction.
- **Movement-derived timestamps:** Catalog and product-update queries derive `last_movement_at` from `MAX(created_at)` in `stock_movements` (or return `null` when no movement exists); a stock-adjustment response uses the timestamp returned by its newly inserted movement. The value is not stored separately on the product.
- **Integer IDR values:** Product prices and order totals use PostgreSQL `INTEGER` values, avoiding floating-point currency rounding. Stock valuation widens the operands before multiplication and summation with `SUM(price::BIGINT * stock::BIGINT)` to avoid 32-bit intermediate overflow.

### Frontend (React + TypeScript)

- **Typed API boundary:** The app uses strict TypeScript (`strict: true`). React API requests go through `frontend/src/api/client.ts`, which centralizes `fetch`, JSON handling, and parsing of the backend `{ "error": { ... } }` envelope into `ApiClientError`.
- **Visible server errors:** HTTP `400` validation messages are retained by `ApiClientError` and shown in the relevant form or operation alert. For HTTP `409 INSUFFICIENT_STOCK`, the order form highlights the failed SKU and displays the server-reported available quantity; the stock-adjustment modal displays the available quantity in the selected product context.

## What I Would Improve Next

- Support an `Idempotency-Key` header on `POST /api/orders` to make client retries safe.
- Add a multi-stage Dockerfile and a full-stack Compose profile for running the API and frontend alongside PostgreSQL.
- Add `GET /api/reports/daily-sales` for daily sales totals and order counts.

## Time Spent

Estimated effective implementation time: **about 6.5 hours**.

| Work area | Time |
| --- | ---: |
| Requirements and data/API design | 0.75 h |
| Backend catalog, stock, and transactional order flows | 2.00 h |
| Frontend catalog, stock adjustment, and order flows | 2.00 h |
| Integration checks, concurrency cases, and bug fixes | 1.00 h |
| Documentation and final verification | 0.75 h |
| **Total** | **6.50 h** |