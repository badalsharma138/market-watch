# Real-Time Market Watch

A live stock market table: a NestJS service simulates prices and streams them over WebSockets, and a React + Vite app shows them in a hand-built table where **only the cells whose value changed re-render**.

![Market Watch on desktop](docs/screenshots/desktop.png)

A side-by-side with the reference design is in [`docs/screenshots/design-vs-app.png`](docs/screenshots/design-vs-app.png).

| Phone (first three columns pinned while the rest scroll) | Stock selector |
| --- | --- |
| ![Market Watch on a phone](docs/screenshots/mobile.png) | ![Multi-select dropdown](docs/screenshots/stock-select.png) |

- **Frontend:** React 19, Vite 8, TypeScript. No table library, no UI library, no state library.
- **Backend:** NestJS 12, TypeScript, plain WebSockets (`ws`).
- **Docs:** this file, [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) (decisions and trade-offs) and [`docs/LEARNING_GUIDE.md`](docs/LEARNING_GUIDE.md) (a guided tour of the React code).

## Run it locally

Requires **Node.js 22.12 or newer** (tested on Node 22 with npm 10 and npm 12).

```bash
npm run setup     # installs root, backend and frontend dependencies
npm run dev       # starts the backend (port 3000) and the frontend (port 5173)
```

Open <http://localhost:5173>. Prices start moving as soon as the page loads.

If your terminal is on an older Node, the commands stop with a message saying so and how to fix it. (Without that check, Vite fails with `node:util does not provide an export named 'styleText'`.) Run `node -v` to see which version the terminal is using; `.nvmrc` lets `nvm use` pick the right one.

To try it on a phone on the same Wi-Fi, run the frontend with `npm --prefix frontend run dev -- --host` and open the "Network" URL it prints. Nothing else needs configuring, because the browser reaches the backend through the Vite dev server (see [Configuration](#configuration)).

### All commands

Run these from the repository root.

| Command | What it does |
| --- | --- |
| `npm run setup` | Install everything |
| `npm run dev` | Backend and frontend in watch mode |
| `npm run build` | Production builds of both apps |
| `npm start` | Run the production builds (backend + `vite preview` on port 4173) |
| `npm test` | Backend unit tests, backend end-to-end tests, frontend tests |
| `npm run loadtest` | Open 100 concurrent WebSocket clients against a running backend |
| `npm run typecheck` / `npm run lint` / `npm run format` | Code quality checks |

Each app can also be run on its own from `backend/` or `frontend/` (`npm run start:dev`, `npm run dev`).

## Deploy on Render

The root `render.yaml` defines a free static frontend and a free Node.js API service.
Create a Blueprint in Render from this repository and deploy both services. The API's
free instance spins down after 15 minutes without traffic; its first request after
that can take about a minute while it starts.

## How the requirements are met

| Requirement | How | Where to look | How it is verified |
| --- | --- | --- | --- |
| Tabular data, no table library | A plain `<table>` driven by a column definition array | `frontend/src/components/MarketTable/` | Component tests |
| Horizontal scroll with three sticky columns | `position: sticky` with cumulative `left` offsets; `border-collapse: separate` so borders travel with pinned cells | `columns.tsx` (`layoutColumns`), `MarketTable.css` | Test asserts offsets `0 / 108 / 266px`; screenshots |
| Only changed cells re-render | Quotes live in a store outside React; each cell subscribes to one `(symbol, field)` with `useSyncExternalStore` | `lib/quoteStore.ts`, `hooks/useQuoteText.ts`, `LiveCell.tsx` | `MarketTable.test.tsx` counts renders: one changed value = exactly one cell render |
| Smooth under frequent updates | Incoming messages are merged and applied once per animation frame | `QuoteStore.queueUpdates` / `flush` | Browser measurement below |
| Multi-select dropdown | Custom component: chips, "+N" overflow, search, keyboard support. Options come from the server a page at a time, with server-side search | `components/StockSelect/`, `hooks/useStockSearch.ts` | `StockSelect.test.tsx`, `useStockSearch.test.tsx`, `App.test.tsx` |
| Add / remove rows without touching other rows | Memoised rows keyed by symbol; the client sends only the difference to the server | `MarketRow.tsx`, `lib/marketClient.ts` (`setSymbols`) | Test: adding a stock renders only the new row's cells; removing renders none |
| Matches the reference design | Colours, sizes and column widths measured from the design image and kept as CSS variables | `styles/tokens.css` | Side-by-side screenshot; measured element positions are within about 5px of the design |
| Mobile | Below 640px the three pinned columns shrink to 236px in total (about 60% of a 390px screen, down from 360px on desktop), with tighter padding and smaller type; touch-sized targets; the table scrolls inside the card | `tokens.css`, `columns.tsx` (`compactWidth`) | `columns.test.ts`; screenshots at 320, 360, 390 and 414px; every seeded ticker checked to fit on one line |
| Simulate N stocks | `STOCK_COUNT`; beyond the 50 seeded names, stocks are generated | `stock-catalog.service.ts` | Unit + e2e tests |
| Stock list keeps working as N grows | `GET /api/stocks` is paginated (`page`, `limit`, `search`) and never returns the whole catalogue | `common/pagination.ts`, `stock-catalog.service.ts` (`findPage`) | Unit + e2e tests; browser check against 2,000 stocks |
| Configurable interval | `TICK_INTERVAL_MS`, `UPDATE_RATIO`; also changeable at runtime with `PATCH /api/simulator` | `market-simulator.service.ts`, `market.controller.ts` | Unit test with fake timers; e2e test |
| Subscribe mechanism | `subscribe` / `unsubscribe` messages; snapshot first, then deltas | `market.gateway.ts` | e2e tests |
| Efficient distribution | Symbol-to-clients index; each delta serialised once; one frame per client per tick | `subscription-registry.ts`, `MarketGateway.broadcast` | Load test |
| 50+ concurrent users, independent selections | Per-connection subscription sets | `subscription-registry.ts` | e2e test with 60 users; load test with 50, 100 and 500 |

## Architecture in one picture

```mermaid
flowchart LR
  subgraph Backend [NestJS]
    SIM[MarketSimulatorService<br/>moves prices on a timer] -- "ticks$ (changed fields only)" --> GW[MarketGateway<br/>WebSocket /ws]
    REG[SubscriptionRegistry<br/>symbol to clients] --- GW
    CAT[StockCatalogService] --> SIM
    CAT --> API[MarketController<br/>REST /api]
  end

  subgraph Frontend [React]
    WS[MarketClient<br/>connect, reconnect, diff subscriptions] --> STORE[QuoteStore<br/>per-cell listeners, one flush per frame]
    STORE -- "useSyncExternalStore" --> CELL[LiveCell x N]
    APP[App<br/>selection state] --> SELECT[StockPicker -> StockSelect<br/>loads pages of stocks]
    APP --> TABLE[MarketTable -> MarketRow]
    TABLE --> CELL
    APP -- "setSymbols" --> WS
  end

  GW == "snapshot, then tick deltas" ==> WS
  WS == "subscribe / unsubscribe" ==> GW
  API -- "GET /api/stocks?page=&search=" --> SELECT
```

The full reasoning behind each box is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

### Why only the changed cell re-renders

Prices are deliberately **not** React state. If they were, every tick would re-render whichever component owned that state and everything under it.

1. `QuoteStore` (plain TypeScript) holds the latest quote per stock and a set of listeners per `(symbol, field)`.
2. Each `LiveCell` calls `useQuoteText(symbol, field, format)`, which uses `useSyncExternalStore` to subscribe to that one value.
3. When a tick arrives, the store compares each incoming value with the stored one and notifies only the listeners of fields that changed.
4. React re-renders those cells and nothing else. `MarketRow` and `MarketTable` are memoised and never see price data.

Two refinements go further than the requirement asks:

- **Frame batching.** WebSocket messages are queued and applied in one pass per animation frame. If a value changes three times within a frame, the cell renders once, with the latest value.
- **Display-level comparison.** A cell subscribes to its *formatted text*. Volume going from 12,519,255 to 12,519,810 still reads "12.5M", so that cell does not render at all.

You can see it for yourself: open React DevTools, enable *Highlight updates when components render*, and watch only individual cells light up. Cells in the price columns also flash green or red when their value moves.

### WebSocket protocol

Endpoint: `ws://localhost:3000/ws`. JSON text frames.

```jsonc
// client -> server
{ "event": "subscribe",   "data": { "symbols": ["RELIANCE", "TCS"] } }
{ "event": "unsubscribe", "data": { "symbols": ["TCS"] } }

// server -> client: full state, sent once per subscribe
{ "type": "snapshot", "ts": 1795950110797, "quotes": [{ "symbol": "RELIANCE", "company": "Reliance Industries", "ltp": 1425.6, "...": "..." }] }

// server -> client: only the fields that changed, at most one frame per tick
{ "type": "tick", "ts": 1795950111205, "updates": [{ "symbol": "RELIANCE", "ltp": 1424.6, "change": 31.75, "changePct": 2.28, "volume": 12519810 }] }

// server -> client: a request was rejected (the connection stays open)
{ "type": "error", "code": "UNKNOWN_SYMBOL", "message": "Unknown symbols ignored: NOPE", "symbols": ["NOPE"] }
```

### REST API

| Endpoint | Purpose |
| --- | --- |
| `GET /api/stocks` | The stock list, paginated and searchable (below) |
| `GET /api/health` | Live counters: clients, subscriptions, ticks, memory |
| `GET /api/simulator`, `PATCH /api/simulator` | Read or change the tick interval and update ratio while running |

#### Paginated stock list

`GET /api/stocks?page=1&limit=50&search=bank`

| Parameter | Default | Rules |
| --- | --- | --- |
| `page` | `1` | Whole number, 1 or more. A page past the end returns no items, not an error |
| `limit` | `50` | Whole number from 1 to 200 |
| `search` | none | Up to 64 characters; matches symbol or company name, ignoring case |

```jsonc
{
  "items": [
    { "symbol": "HDFCBANK", "company": "HDFC Bank" },
    { "symbol": "ICICIBANK", "company": "ICICI Bank" }
  ],
  "page": 1,
  "limit": 50,
  "total": 6,        // matches across all pages
  "totalPages": 1,
  "hasMore": false   // true when a later page exists
}
```

Search results are ordered by relevance: symbols starting with the text, then symbols containing it, then matches on the company name. An invalid parameter gets HTTP 400 with a message naming it, for example `limit must be a whole number, between 1 and 200`.

The dropdown asks for the first page when it is first opened, the next page when you scroll to the end of the list, and sends the search text to the server after a short pause in typing. The table does not depend on the list at all: the selection stores each stock's symbol and company name, so rows appear at once on page load.

## Measured results

Measured on a small Linux container, backend and clients on the same machine. Treat the numbers as indicative, and re-run the commands on your own hardware.

### Backend: concurrent users

```bash
npm run dev                                   # in one terminal
npm run loadtest -- --clients 50 --symbols 10 # in another
```

Each client subscribes to its own random set of stocks and checks every message it receives against that set.

| Clients | Stocks each | Quote updates delivered | Latency p50 / p95 / p99 | Wrong-symbol deliveries | Server memory |
| --- | --- | --- | --- | --- | --- |
| 50 | 10 | 806 / s | 1 / 5 / 6 ms | 0 | 90 MB |
| 100 | 10 | 1,561 / s | 2 / 5 / 8 ms | 0 | 96 MB |
| 500 | 20 | 15,953 / s | 5 / 11 / 13 ms | 0 | 131 MB |
| 100, with `STOCK_COUNT=2000` | 50 | 7,995 / s | 5 / 8 / 10 ms | 0 | 131 MB |

All subscriptions were released after the clients disconnected. The end-to-end test suite repeats the isolation check with 60 users on every `npm test`.

### Frontend: rendering

Headless Chrome, measured with a `MutationObserver` on the table body and `requestAnimationFrame` timing.

| Scenario | Rows | Stock updates | Frame rate | Long tasks | Static cells touched |
| --- | --- | --- | --- | --- | --- |
| Default (250 ms tick, 40% of stocks move) | 9 | 14 / s | 60 fps | 0 | 0 |
| Stress (50 ms tick, every stock moves, all 50 selected) | 50 | 1,000 / s | 50 fps | 4 in 6 s (longest 57 ms) | 0 |

To reproduce the stress case: select every stock, then `curl -X PATCH localhost:3000/api/simulator -H 'content-type: application/json' -d '{"tickIntervalMs":50,"updateRatio":1}'`.

## Configuration

### Backend (`backend/.env`, see `backend/.env.example`)

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | HTTP and WebSocket port |
| `STOCK_COUNT` | `50` | N, the number of simulated stocks (1 to 20,000) |
| `TICK_INTERVAL_MS` | `250` | How often prices move |
| `UPDATE_RATIO` | `0.4` | Share of stocks that move on each tick |
| `MAX_SUBSCRIPTIONS_PER_CLIENT` | `200` | Most symbols one connection may watch |
| `HEARTBEAT_INTERVAL_MS` | `30000` | Ping interval for detecting dead connections |
| `MAX_BUFFERED_BYTES` | `1048576` | Unsent bytes after which a client counts as slow |
| `CORS_ORIGIN` | `*` | Allowed origins for the REST API |

### Frontend (`frontend/.env.local`, see `frontend/.env.example`)

| Variable | Default | Meaning |
| --- | --- | --- |
| `VITE_API_URL` | same origin | REST base URL, e.g. `http://localhost:3000` |
| `VITE_WS_URL` | same origin + `/ws` | WebSocket URL, e.g. `ws://localhost:3000/ws` |
| `BACKEND_URL` | `http://localhost:3000` | Where the dev server proxies `/api` and `/ws` |

By default the browser only talks to the Vite server, which forwards `/api` and `/ws` to the backend. That avoids CORS and hard-coded addresses, and is why the app works from a phone without changes. For a real deployment, either put both behind one reverse proxy or set the two `VITE_` variables at build time.

## Project structure

```
market-watch/
├── backend/                         NestJS service
│   ├── src/
│   │   ├── main.ts                  bootstrap, WebSocket adapter
│   │   ├── app.module.ts
│   │   ├── config/market.config.ts  typed, validated environment config
│   │   ├── common/pagination.ts     page/limit/search parsing and slicing
│   │   └── market/
│   │       ├── market.types.ts            data contract (mirrored in the frontend)
│   │       ├── stock-seeds.ts             starting values (first 9 match the design)
│   │       ├── stock-catalog.service.ts   which stocks exist (N), paged search
│   │       ├── market-simulator.service.ts  price engine, publishes ticks
│   │       ├── subscription-registry.ts   who watches what (pure class)
│   │       ├── market.gateway.ts          WebSocket endpoint and fan-out
│   │       └── market.controller.ts       REST endpoints
│   ├── test/market.e2e-spec.ts      real sockets, 60 concurrent users
│   └── scripts/load-test.ts         configurable load generator
├── frontend/                        React + Vite app
│   └── src/
│       ├── main.tsx, App.tsx
│       ├── config.ts
│       ├── types/market.ts          data contract
│       ├── lib/                     no React in here
│       │   ├── quoteStore.ts        per-cell subscriptions, frame batching
│       │   ├── marketClient.ts      WebSocket, reconnect, subscription diff
│       │   ├── stocksApi.ts         fetch one page of the stock list
│       │   ├── format.ts            number and date formatting
│       │   └── fitChips.ts          "+N" chip overflow maths
│       ├── hooks/                   useStockSearch (paging + search), useSelectedStocks, ...
│       ├── components/
│       │   ├── Header/              title bar, status, clock, refresh
│       │   ├── StockSelect/         StockSelect (the dropdown) and StockPicker (wires it to the API)
│       │   ├── ConnectionNotice/    banner shown while the server is unreachable
│       │   ├── MarketTable/         table, rows, live cells, columns, sorting
│       │   └── icons/
│       └── styles/                  design tokens and base styles
├── scripts/check-node.mjs           stops early with a clear message on an old Node
└── docs/
```

## Assumptions

- **Simulated data.** Prices follow a random walk that drifts back towards each stock's starting price, on a 0.05 tick size, inside a ±10% circuit limit. The first nine stocks start with exactly the values in the design; the other names and prices are illustrative, not real quotes.
- **The blank column.** The design has an unlabelled, empty column between *Change %* and *Day High*. It is reproduced as-is (`kind: 'blank'` in `columns.tsx`). Deleting that one line removes it.
- **Columns to the right.** The design's scrollbar shows more columns than are visible. Open, Prev Close, Change, Bid, Bid Qty, Ask, Ask Qty, Avg Price, Turnover and Last Trade were added to fill that space.
- **Chips versus rows.** The design shows nine rows but chips adding up to five. The app treats the table as the truth: nine stocks are selected by default and the box shows as many chips as fit, then "+N".
- **Row height.** Rows in the design vary between 40 and 53px with no visible rule; the app uses a uniform 40px, growing only when a company name wraps.
- **Typeface.** The design's font is not specified. Inter was the closest match on measured text widths and is bundled with the app, so nothing is loaded from a CDN.
- **Sorting.** The design shows sort arrows on Symbol, LTP and Change %, so those columns sort (ascending, descending, off). A sort on a live value is re-evaluated once a second so rows do not jump on every tick.
- **Header controls.** The timestamp is the server time of the latest data on screen. The refresh button reconnects and reloads every price.
- **Selection is remembered** in `localStorage`, per browser, as symbol plus company name. If the server no longer has a remembered stock, it says so over the socket and the app drops it. There are no user accounts; a "user" is a WebSocket connection.
- **Mobile.** Three pinned columns compete with the scrolling ones for a phone's width. Below 640px they are sized to the smallest widths that still show a ten-letter ticker and a five-digit price in full (86 + 70 + 80px), which leaves room for one to two scrolling columns on common phones. Long company names clamp to two lines, and the design's blank column is hidden.

## Known limits and next steps

- **One backend process.** Subscriptions live in memory. To run several instances, the simulator would publish ticks to a broker (Redis pub/sub, NATS, Kafka) and each instance would fan out to its own connections; the registry and gateway would not change.
- **No authentication.** `PATCH /api/simulator` is open, which is fine for a simulator and not for production.
- **JSON frames.** Readable and easy to debug. At much higher volumes, a binary encoding and per-message compression would cut bandwidth.
- **Rows are not virtualised.** Fifty rows of twenty columns render comfortably. For hundreds of rows, windowing the row list would be the next step; the per-cell subscription model already supports it.
- **Offset pagination.** `page` and `limit` suit a catalogue that does not change while the server runs. If stocks were listed and delisted live, a cursor (`after=<symbol>`) would avoid skipped or repeated items between pages.
- **The dropdown keeps the pages it has loaded.** Each scroll to the end adds 50 options; searching is the intended way to reach a stock in a very large list.
- **Shared types are duplicated** in two small files instead of a shared package, to keep the two apps independently installable.
