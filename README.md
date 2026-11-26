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

Start the PostgreSQL service before running the backend integration tests. From the repository root:

```sh
cd backend
go test -race -v ./...
```

Run the frontend tests and production build:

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

- **Integer IDR values:** Product prices, order line prices, and order totals use PostgreSQL `INTEGER` values rather than floating point, avoiding fractional currency and rounding drift. The stock valuation aggregate widens operands before multiplying and summing (`SUM(price::BIGINT * stock::BIGINT)`) so the intermediate product does not overflow a 32-bit integer.
- **Movement-derived timestamps:** `last_movement_at` is calculated from `MAX(created_at)` in `stock_movements` for each product. It is not a separately maintained product field, so it remains consistent with the movement ledger; products without movements return `null`.
- **Atomic order creation:** The repository creates an order inside a `pgx.Tx`. Each stock decrement is a conditional `UPDATE ... WHERE stock >= $1`, so concurrent orders cannot oversell a product. Items are processed in alphabetical SKU order to reduce deadlocks when transactions touch multiple product rows. Prices and totals are read/calculated server-side, and stock movement rows commit in the same transaction.
- **Safe cancellation:** Cancellation locks the sales-order row using `SELECT ... FOR UPDATE`. It rejects repeat cancellation and restores all item quantities while recording inbound movements within the same transaction.
- **Centralized frontend errors:** The shared `ApiClientError` in the frontend API client carries HTTP status and application error codes (and stock details such as SKU and available quantity). Components use the shared client instead of parsing each endpoint's error response independently.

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