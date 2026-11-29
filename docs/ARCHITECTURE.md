# Architecture and decisions

This document explains why the system is built the way it is. Each section states the decision, the reason, and what was traded away.

## 1. The shape of the problem

A market watch has one unusual property: **data changes far more often than structure**. The list of rows changes when a user clicks; the numbers inside them change many times a second. Most of the design follows from keeping those two rates of change apart:

- on the server, *who is subscribed to what* (slow) is indexed so that *what just changed* (fast) can be delivered without searching;
- in the browser, *which rows exist* (slow) is React state, while *what the cells show* (fast) bypasses React's component tree and goes straight to the individual cell.

## 2. Backend

### 2.1 Plain WebSockets through the `ws` adapter

**Decision.** `@nestjs/platform-ws` (the `ws` library), not Socket.IO.

**Why.** The brief asks for WebSockets. Socket.IO is its own protocol on top of WebSockets, needs a client library, and wraps every frame. With `ws`, the browser's built-in `WebSocket` connects directly and the frontend ships no networking dependency.

**Cost.** Socket.IO's automatic reconnection and rooms have to be written by hand. Reconnection is a few dozen lines in `marketClient.ts`; "rooms" are the subscription registry, which is needed anyway to do fan-out efficiently.

### 2.2 Three small parts with one job each

| Part | Knows about | Does not know about |
| --- | --- | --- |
| `StockCatalogService` | which stocks exist | prices, sockets |
| `MarketSimulatorService` | prices and the timer | sockets, subscribers |
| `SubscriptionRegistry` | who watches what | prices, sockets (it is generic over the client type) |
| `MarketGateway` | sockets and delivery | how prices are produced |

The simulator publishes each tick on an RxJS `Observable` (`ticks$`). The gateway subscribes to it. Replacing the simulator with a real market feed would mean providing another class with the same `ticks$` and `getQuote`, and nothing else would change. The registry is a plain class with no framework imports, which is why its tests are a few lines each.

### 2.3 Snapshot once, then deltas

**Decision.** On subscribe the client receives the full quote of each stock (`snapshot`). After that it receives only changed fields (`tick`).

**Why.** A full quote is 19 fields. A typical tick changes around ten of them, and some ticks fewer. Sending only changes keeps frames small, and it hands the browser exactly the information it needs to decide which cells to repaint. The simulator produces deltas by writing every field through a `set()` helper that records a field only when its value really differs.

**Subscribe is idempotent.** Asking for a symbol you already have returns its snapshot again. A reconnecting client can therefore just resend its whole selection without tracking what the server remembers.

### 2.4 Fan-out cost follows what changed, not who is connected

The naive loop is "for every client, for every symbol it watches, check whether it changed and serialise it". That is `clients × symbols` work per tick, plus one `JSON.stringify` per delivery.

`MarketGateway.broadcast` does this instead:

1. For each changed stock, look up its watchers in the registry's `symbol -> Set<client>` map. A stock nobody watches costs one map lookup and nothing more.
2. Serialise the delta **once** and append that same string to each watcher's pending list.
3. Send each client **one** frame for the tick, built by joining its strings.

The work is proportional to the number of `(changed stock, watcher)` pairs, and the expensive part (serialisation) is proportional only to the number of changed stocks that have at least one watcher.

### 2.5 Isolation between users

Every connection has its own `Set` of symbols in the registry, keyed by the socket object. There is no shared or global selection, so one user's changes cannot affect another's. On disconnect, `removeClient` deletes the socket from every symbol's watcher set in one pass, and empty sets are removed so the map does not grow.

This is checked three ways: unit tests on the registry, an end-to-end test where 60 real sockets with overlapping selections each assert they received exactly their own symbols, and the load test, which counts any delivery of an unrequested symbol as a failure.

### 2.6 Slow clients are conflated, not queued

**Decision.** If a socket's `bufferedAmount` exceeds `MAX_BUFFERED_BYTES`, its ticks are dropped. When the buffer drains, it receives one fresh snapshot of everything it watches.

**Why.** A phone on a weak connection cannot consume ticks as fast as they are produced. Queuing them grows server memory without bound and delivers old prices late. For market data the latest value replaces earlier ones, so skipping to the current state loses nothing a user would want.

A heartbeat (WebSocket ping every 30 seconds) terminates connections that disappeared without a close frame, which frees their subscriptions.

### 2.7 The simulator

- Each tick picks `UPDATE_RATIO × N` stocks with a partial Fisher-Yates shuffle, which selects `k` distinct items in `O(k)` without allocating.
- Price moves are a small bell-shaped random step plus a gentle pull towards the stock's starting price, snapped to a 0.05 tick size and clamped to a ±10% circuit. Without the pull, a random walk drifts until it hits the circuit and stays there.
- The random source is injectable (`simulator.rng`), so tests use a seeded generator and are repeatable.
- Interval and ratio can be changed while running (`PATCH /api/simulator`), which makes it easy to demonstrate behaviour under load.

### 2.8 Input is validated at the edge

Socket payloads go through `parseSymbols`, which accepts only an array of short strings and returns a de-duplicated, upper-cased list. Unknown symbols and over-limit requests get an `error` message and the connection stays open. The unknown-symbol error carries the rejected symbols as a list, so a client can drop them from a stale selection without parsing text. Malformed JSON is ignored by the adapter. REST input (the simulator body, the paging query) is checked by hand; with a handful of fields, a validation library would have been more code than the checks.

### 2.9 The stock list is paginated

**Decision.** `GET /api/stocks` returns one page (`page`, `limit`, optional `search`) with `total`, `totalPages` and `hasMore`. `limit` defaults to 50 and is capped at 200.

**Why.** The list was the one response whose size grew with N. At 50 stocks, returning everything is harmless; at 20,000 it is a multi-megabyte download and thousands of DOM nodes for a dropdown in which the user wants one name. With a cap on `limit`, response size and server work per request are bounded however large the catalogue gets, and no client can ask for the whole list by accident.

**Search on the server.** Once the browser no longer holds the full list it cannot filter it, so search moved to the server. The catalogue keeps lower-cased copies of every symbol and name (built once at start-up) and scans them per request, which is fast at this scale: 20,000 short strings. Results are ranked by match quality (symbol prefix, symbol substring, company name), so typing "tata" surfaces `TATAMOTORS` before a company that merely mentions Tata.

**Offset, not cursor.** `page`/`limit` is the simplest contract and is correct here because the catalogue does not change while the server runs. With live listings and delistings, offsets can skip or repeat items between requests, and a cursor (`after=<last symbol>`) would be the right change. The `Page<T>` shape and `paginate()` helper live in `common/pagination.ts`, independent of stocks, so another list endpoint can reuse them.

**What is not paginated.** The WebSocket stream. A client subscribes to named symbols, capped by `MAX_SUBSCRIPTIONS_PER_CLIENT`, and receives only those. Its cost follows the size of the selection, not the size of the catalogue.

### 2.10 Scaling past one process

Everything above is in memory in one Node process, which measured comfortably at 500 clients and 10,000 subscriptions. To go wider:

1. Run the simulator (or feed handler) once and publish ticks to a broker.
2. Run several gateway instances behind a load balancer; each subscribes to the broker and fans out to its own sockets using the same registry.
3. Optionally subscribe each instance only to symbols its clients watch.

No sticky sessions are needed, because a reconnecting client resends its selection and gets a fresh snapshot from whichever instance it lands on.

## 3. Frontend

### 3.1 Prices live outside React

**Decision.** `QuoteStore` is a plain class. Components read from it with `useSyncExternalStore`.

**Why.** React re-renders the component whose state changed and, by default, its whole subtree. Putting quotes in `useState` or context at the top would re-render the table on every tick, and `memo` on every cell would then be working against a tide of props comparisons. Subscribing each cell directly means a tick for one value causes exactly one component to render.

`useSyncExternalStore` is React's own API for this. It also handles details that a hand-rolled `useEffect` + `useState` subscription gets wrong, such as a value changing between render and subscribe.

**Alternatives considered.**

- *Redux / Zustand / Jotai.* All can do per-field selection. They would add a dependency to do what one file of under 200 lines does here, and the brief is partly about showing the mechanism.
- *Writing to the DOM directly* (`ref.textContent = ...`). Fastest possible, but it abandons React for the most important part of the UI and makes cells hard to compose (the change column renders an icon and a colour, not just text).
- *Context with `memo`.* Every consumer of a context re-renders when its value changes, so this cannot give per-cell updates.

### 3.2 The listener map

Listeners are stored as `symbol -> field -> Set<listener>`, a nested `Map`, so applying a delta is two lookups per changed field with no string keys built on the hot path. A delta for a stock that is no longer watched (it was in flight when the user deselected it) finds no quote and is dropped.

### 3.3 One flush per animation frame

`queueUpdates` merges incoming deltas into a `Map` keyed by symbol and schedules a single `flush` with `requestAnimationFrame`.

- Several messages inside one 16 ms frame become one pass over the store and one React render batch.
- If a value changes twice before the frame, only the last one is rendered.
- While the tab is in the background the browser pauses animation frames, so the queue simply keeps merging (it can never hold more than one entry per watched stock) and the page catches up in one step when it becomes visible again.

A snapshot flushes the queue first, so older queued deltas cannot overwrite it.

### 3.4 Subscribe to what is displayed

The snapshot a cell subscribes to is the **formatted string**, not the raw number. React compares snapshots with `Object.is` and skips the render when they are equal. Volume, turnover and last-trade time change on almost every tick as numbers, but their displayed text changes far less often. The header clock uses the same idea: it subscribes to the tick time rounded down to a second.

This requires the format functions to be stable references, which is why they are module-level functions referenced from the column definitions.

### 3.5 Three layers of rendering

| Component | Renders when | Why it does not render more often |
| --- | --- | --- |
| `App` | selection changes | owns no price data and no stock list |
| `MarketTable` | selection, sort or breakpoint changes | `memo`; `stocks` is memoised in `App` |
| `MarketRow` | once, when added | `memo`; props are two strings and the memoised column layout |
| `LiveCell` | its displayed text changes | `memo` + single-value subscription |

Rows are keyed by symbol. Removing a stock from the middle deletes one `<tr>`; React keeps the other DOM nodes, and their components do not render. The test suite asserts this by checking that a surviving row is the *same DOM node* afterwards.

### 3.6 The table

- **A real `<table>`**, with `<th scope>` on headers and on each row's symbol, so assistive technology reads it as a table.
- **`table-layout: fixed` with `<colgroup>`.** The browser takes column widths from the `<col>` elements instead of measuring every cell. Layout is cheaper and columns cannot shift as digits change. `font-variant-numeric: tabular-nums` keeps digits the same width for the same reason.
- **Sticky columns.** `position: sticky` with `left` equal to the summed width of the sticky columns before it, computed once per layout in `layoutColumns`. `border-collapse: separate` is required: with collapsed borders, borders belong to the table and do not move with a sticky cell. Sticky cells have opaque backgrounds and a `z-index` ladder (body 1, header 2, header corner 3).
- **Columns as data.** `COLUMNS` describes every column (width, compact width, field, formatter, sticky, sortable). The components contain no column-specific code, so adding a column is one line.
- **Phones.** Three pinned columns at their desktop widths (360px) would fill a phone screen. Each column therefore has a `compactWidth`, used below 640px, and the phone token set tightens cell padding and type. The pinned widths (86 + 70 + 80 = 236px) were chosen by measuring: the narrowest that still fit the widest ten-letter ticker and a five-digit price on one line. A `compactWidth` of 0 hides a column on phones, which is how the design's blank column is dropped there.
- **Scrolling inside the card.** The card is a flex column limited to the viewport height; the table container takes the remaining space and scrolls in both directions, so the header and stock selector stay visible.

### 3.7 The connection

`MarketClient` is created once at module load and started in `main.tsx`, not in a component effect. A socket is a page-lifetime resource; tying it to a component's lifecycle invites double connections under React's StrictMode and reconnects on unrelated re-renders.

It keeps the *desired* set of symbols. `setSymbols` sends only additions and removals; on every (re)connect it sends the whole set and receives fresh snapshots. If the server reports symbols it does not know, the client stops asking for them and notifies the app, which removes them from the saved selection. Reconnection uses exponential backoff with jitter (0.5 s doubling to 10 s) and retries immediately when the browser reports it is back online. While disconnected, the last known values stay on screen and the header shows "Offline", which is more useful than an empty table.

### 3.8 The multi-select

Built without a library. Points worth noting:

- **Controlled component.** The selection lives in `App`; the dropdown owns only UI state (open, query, highlighted option).
- **"+N" overflow.** How many chips fit cannot be known until they are laid out. Every chip is also rendered in an invisible row, measured in `useLayoutEffect` (before paint, so nothing jumps), and re-measured by a `ResizeObserver` on resize or font load. The arithmetic is a pure function with its own tests.
- **Accessibility.** The search field is a `combobox` controlling a `listbox` with `aria-multiselectable`; options expose `aria-selected`; the highlighted option is announced through `aria-activedescendant` while focus stays in the field. Arrow keys, Home, End, Enter, Escape and Tab all work, and focus returns to the opener on close.
- **Two components.** `StockSelect` knows how a multi-select looks and behaves and nothing about where options come from: given only `options` it filters them itself; given `onSearch` / `onLoadMore` it reports what the user typed and when they reached the end. `StockPicker` is a thin container that connects it to `GET /api/stocks` through the `useStockSearch` hook. The split keeps the dropdown reusable and testable without a network, and it means typing in the search box re-renders only the picker, not `App` or the table.
- **Paged, lazily.** The first page is requested when the dropdown is first opened, not on page load. Scrolling near the end of the list (or arrowing past the last option, or pressing "Load more") appends the next page.
- **One effect per request.** `useStockSearch` keeps `{ search, page }` in state and a single effect turns it into a fetch. Changing the search resets the page to 1; the effect's cleanup aborts the previous request, so a slow answer to an old search cannot overwrite a newer one. Search input is debounced by 250 ms, so typing a word sends one request. `loadMore` sets an absolute page number, which makes a burst of scroll events request the next page once.
- **The table does not need the list.** The selection is stored as `{ symbol, company }`, so rows render immediately from `localStorage` on load, with no request, and a selected stock does not have to be on any page the dropdown has loaded.

### 3.9 Styling

Plain CSS with custom properties, no framework. All colours, type sizes and spacing are tokens in `styles/tokens.css`, sampled from the reference image, so matching a revised design is an edit in one file. The phone layout overrides a handful of tokens in a media query instead of restyling components. Class names are prefixed `mw-` and grouped per component file.

## 4. Testing strategy

| Level | What it covers |
| --- | --- |
| Backend unit (Vitest) | registry bookkeeping, simulator deltas / tick size / circuit limits / timer, payload validation, pagination maths and query parsing, paged search and its ranking |
| Backend end-to-end | a real Nest app and real sockets: snapshot then deltas, unsubscribe, bad input, 60 concurrent users with isolated selections, cleanup on disconnect, runtime reconfiguration; REST paging, search and 400 responses |
| Load test (script) | configurable number of clients; latency percentiles; isolation; leak check |
| Frontend unit | store notification rules and batching, formatting, chip-fit maths, column layout for desktop and phone, WebSocket client (with a fake socket): diffing, reconnect, late messages, rejected symbols; `useStockSearch` (with a fake `fetch`): paging, debounce, stale answers, errors and retry |
| Frontend component | **render counts per cell**, add/remove without re-rendering siblings, sticky offsets, sorting, dropdown mouse and keyboard behaviour, load-more by scroll / keyboard / button; `App` end to end with a fake server |

The render-count tests are the ones that protect the central requirement. They wrap each column's render function in a spy, apply updates to the store, and assert the exact number of cell renders.
