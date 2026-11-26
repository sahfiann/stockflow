# StockFlow frontend

The React and TypeScript application provides the product catalog, stock adjustments, movement history, sales orders, and inventory summaries.

## Run locally

The Go API and PostgreSQL must be running. Vite proxies `/api` requests to `http://localhost:8080`.

```sh
npm install
npm run dev
```

## Checks

```sh
npm run lint
npm test -- --run
npm run build
```
