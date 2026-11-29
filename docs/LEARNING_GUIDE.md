# Learning guide: reading this project as a React beginner

You said you know the basics and want to get better at React. This guide tells you what order to read the code in, which React idea each file teaches, and gives you exercises that make you change the code yourself. Reading alone will not make it stick; the exercises will.

Every file has comments written for you, explaining *why* as well as *what*. Keep the app running (`npm run dev`) with the browser's React DevTools installed while you read.

## The one idea to take away

> **Put state where it changes, and no higher.**

When state changes, React re-renders the component that owns it and everything inside that component. So the question to ask about any piece of data is: *who needs to re-render when this changes?*

| Data | How often it changes | Where it lives | What re-renders |
| --- | --- | --- | --- |
| Selected stocks | on a click | `useState` in a hook used by `App` | `App`, dropdown, table |
| Pages of the stock list, search results | when the dropdown is opened, scrolled or searched | `useState` in a hook used by `StockPicker` | only the dropdown |
| Is the dropdown open, search text | on a click or keystroke | `useState` inside `StockSelect` | only the dropdown |
| Sort column | on a click | `useState` inside `MarketTable` | only the table |
| A price | many times a second | **outside React**, in `QuoteStore` | only the one cell showing it |

Everything else in the project is a consequence of that table.

## Suggested reading order

### Step 1: the entry point (10 minutes)

1. `frontend/src/main.tsx`: how a React app starts. Notice `marketClient.start()` sits *outside* the component tree.
2. `frontend/src/App.tsx`: the whole screen in about 70 lines.

**Concepts:** components, props, JSX, `useState` (inside the two custom hooks), `useEffect`, `useMemo`.

Look at this effect in `App.tsx`:

```tsx
useEffect(() => {
  marketClient.setSymbols(symbols);
}, [symbols]);
```

This is what `useEffect` is for: keeping something *outside* React (a WebSocket) in step with React state. The array at the end says "run again only when `symbols` changes".

### Step 2: custom hooks (20 minutes)

A custom hook is just a function whose name starts with `use` and which calls other hooks. It lets you pull logic out of a component and give it a name.

1. `hooks/useSelectedStocks.ts`: state plus `localStorage`.
   - `useState(readStoredSelection)` passes a *function*, so reading storage happens once, not on every render.
   - `setSelected(current => ...)` is the "updater" form. It is why `toggle` and `remove` can be wrapped in `useCallback` with an empty dependency list and stay the same function forever.
2. `hooks/useStockSearch.ts`: fetching data in an effect. This one is worth reading slowly, because it shows the pattern for any "list from a server" you will build:
   - a small `request` object in state (`{ search, page }`), and **one** effect that turns it into a `fetch`;
   - a cleanup function that aborts the previous request, so an old, slow answer can never replace a newer one (a "race condition");
   - *debouncing*: waiting until typing pauses before asking the server;
   - *pagination*: page 1 replaces the list, later pages are added to the end;
   - loading, error and retry states.
3. `hooks/useClickOutside.ts`: an effect that adds an event listener and removes it in its cleanup.

**Try it:**

1. In `useSelectedStocks.ts`, change `toggle` to read `selected` directly instead of using the updater form (you will have to add `selected` to the dependency array). Then use React DevTools' Profiler to record yourself ticking a stock in the dropdown, and see how many `Option` components render compared with before. Put it back afterwards.
2. In `useStockSearch.ts`, delete the `return () => controller.abort();` line and the two `if (controller.signal.aborted) return;` checks. Run `npm --prefix frontend test` and read the test that fails: it describes exactly the bug you just introduced. Put the lines back.
3. Start the backend with many stocks (`STOCK_COUNT=2000 npm --prefix backend run start:dev`), open the browser's Network tab, and watch the requests as you open the dropdown, scroll to the end of the list, and type a search.

### Step 3: a component with its own state (30 minutes)

Read `components/StockSelect/StockSelect.tsx`, then the much shorter `StockPicker.tsx` next to it.

**Concepts:**

- **Controlled component.** It receives `selected` and reports changes through callbacks. It never stores the selection itself.
- **Presentational and container components.** `StockSelect` draws a dropdown and knows nothing about servers. `StockPicker` knows the options come from an API and nothing about how they are drawn. Splitting them this way keeps each one small, and lets the dropdown be tested without a network.
- **Local UI state.** `open`, `query` and `activeIndex` are nobody else's business, so they live here.
- **`useRef`** to reach a DOM node (focusing the search field).
- **`useMemo`** to avoid rebuilding a `Set` and re-filtering the list on every render.
- **`memo`** on `Chip` and `Option`, and why it only works if their props stay the same between renders.
- **`key`** on list items.
- **Event bubbling:** clicking a chip's × calls `stopPropagation()` so the click does not also open the list.

Then read `useFittingChipCount.ts` for the difference between `useEffect` and `useLayoutEffect`: the layout version runs before the browser paints, so a measurement can correct the UI without a visible flicker.

**Try it:**

1. Add a small × button inside the search field that clears the text. You will need to call the same function the field's `onChange` calls, and a test in `StockSelect.test.tsx`.
2. Make Backspace in an empty search field remove the last chip.
3. The dropdown loads 50 stocks per page. Change it to 20 (`STOCK_PAGE_SIZE` in `config.ts`) and check that scrolling still loads every stock.

### Step 4: the important part, data outside React (45 minutes)

Read in this order:

1. `lib/quoteStore.ts`: no React at all. A `Map` of quotes and a `Map` of listeners.
2. `hooks/useQuoteText.ts`: fifteen lines that connect one cell to one value.
3. `components/MarketTable/LiveCell.tsx`: the cell.

`useSyncExternalStore(subscribe, getSnapshot)` asks you for two things:

- `subscribe(callback)`: "call this when something might have changed", returning a function that stops listening;
- `getSnapshot()`: "what is the value right now?"

React calls `getSnapshot()` after every notification and re-renders the component **only if the result is different from last time**. Because our snapshot is the formatted text of one field of one stock, a cell re-renders only when the text it shows would change.

**See it happen:** React DevTools -> Components -> settings (gear icon) -> *Highlight updates when components render*. Only single cells flash. Now break it on purpose:

1. In `LiveCell.tsx`, remove the `memo(...)` wrapper. Nothing changes during ticks. Why? (Because ticks never re-render the parent row, there is nothing for `memo` to block. `memo` matters when you add or remove a stock.)
2. Put `memo` back. In `MarketTable.tsx`, replace `useMemo(() => layoutColumns(columns, compact), [columns, compact])` with a plain `layoutColumns(columns, compact)` call. Now select a stock in the dropdown and watch every row flash: each row received a brand-new `columns` array, so `memo` saw a changed prop. This is the most common reason `memo` "doesn't work".
3. Run `npm --prefix frontend test`. The render-count tests fail, telling you exactly what regressed. Undo the change and watch them pass.

### Step 5: the table (30 minutes)

1. `components/MarketTable/columns.tsx`: the table described as data. Notice how TypeScript's union type (`ColumnDef`) forces each kind of column to carry the right fields.
2. `MarketTable.tsx` and `MarketRow.tsx`: three layers, each with a different reason to render.
3. `MarketTable.css`: how sticky columns work. Read the comments on `table-layout`, `border-collapse` and the sticky rules.
4. `useSortedStocks.ts`: `setRanking(previous => same ? previous : next)`. Returning the *same* value from a state updater tells React nothing changed, and it skips the render.

**Try it:**

1. Add a "Day Range" column showing `dayLow` to `dayHigh` (hint: one cell needs two values, so write a small hook that subscribes to both fields, or a new cell component that calls `useQuoteText` twice).
2. Make the fourth column sticky too. What needs to change? (Only one line in `COLUMNS`. Check the test that asserts sticky offsets and update it.)
3. Make the *Volume* column sortable.

### Step 6: the connection (20 minutes)

Read `lib/marketClient.ts`. It is ordinary TypeScript, with no React in it. Notice:

- it stores what the user *wants* (`desired`) separately from what the socket has been told, so reconnecting is just "send `desired` again";
- `useConnectionStatus.ts` reads its status with the same `useSyncExternalStore` hook as the cells. One pattern, three uses (cells, status, clock).

**Try it:** stop the backend (Ctrl+C in its terminal) while the page is open. Watch the status go to "Offline" and the last prices stay on screen. Start it again and watch the page recover by itself.

### Step 7: the tests (30 minutes)

- `MarketTable.test.tsx`: how to prove a performance property with a test, by counting renders.
- `StockSelect.test.tsx`: testing a component the way a user uses it (click, type, press keys), finding elements by their accessible role instead of by CSS class.
- `marketClient.test.ts`: replacing the browser's `WebSocket` with a fake so the test controls time and the network.
- `useStockSearch.test.tsx`: testing a hook on its own with `renderHook`, a fake `fetch` and fake timers, including the awkward cases (a burst of calls, an answer that arrives too late, a failure followed by a retry).

### Step 8 (optional): the backend

If you want to see the other side: `backend/src/market/market.gateway.ts`, then `subscription-registry.ts`, then `market-simulator.service.ts`. [`ARCHITECTURE.md`](ARCHITECTURE.md) explains the decisions.

## Hooks used in this project, and where to find a good example

| Hook | Purpose in one line | Best example here |
| --- | --- | --- |
| `useState` | remember a value between renders; changing it re-renders | `useSelectedStocks.ts` |
| `useEffect` | synchronise with something outside React, after render | `App.tsx`, `useStockSearch.ts` |
| `useLayoutEffect` | same, but before the browser paints (for measuring) | `useFittingChipCount.ts` |
| `useRef` | hold a DOM node, or a value that must not cause a render | `LiveCell.tsx` (`previous`), `StockSelect.tsx` |
| `useMemo` | reuse a computed value until its inputs change | `App.tsx` (`selectedStocks`), `MarketTable.tsx` (`layout`) |
| `useCallback` | reuse a function until its inputs change | `useSelectedStocks.ts`, `useStockSearch.ts` |
| `memo` | skip rendering a component when its props are unchanged | `MarketRow.tsx`, `LiveCell.tsx` |
| `useId` | generate ids that are unique per component instance | `StockSelect.tsx`, `App.tsx` |
| `useSyncExternalStore` | read data that lives outside React | `useQuoteText.ts` |

## Questions to test yourself

Answer these without looking, then check against the code.

1. A price tick arrives for TCS. List every React component that renders.
2. The user deselects INFY. Which components render? Which DOM nodes are removed?
3. Why is `format` passed to `useQuoteText` a module-level function and not an inline arrow function?
4. Why does `Option` in the dropdown call `event.preventDefault()` on `mousedown`?
5. What would go wrong if `marketClient.start()` were moved into a `useEffect` in `App`? (Hint: read the comment in `main.tsx` about StrictMode.)
6. The volume cell's number changes on nearly every tick. Why does the cell rarely render?
7. Why does the table use `border-collapse: separate`?
8. You type "tata" quickly into the dropdown. How many requests reach the server, and why not four?
9. On page load the table shows nine rows with company names before any request for the stock list has been made. Where do the names come from?

## Where to go next

Once the exercises feel comfortable, good follow-ups on the same codebase are:

- **Row virtualisation:** render only the rows in view, for a table of 2,000 stocks (set `STOCK_COUNT=2000` and raise `MAX_SUBSCRIPTIONS_PER_CLIENT`).
- **A second screen:** add routing and a detail page for one stock with a small price chart drawn on `<canvas>`.
- **Column chooser:** let the user hide and reorder columns, saved in `localStorage`. `COLUMNS` being data makes this approachable.
- **Dark theme:** every colour is a CSS variable in `tokens.css`, so this is mostly one new block of token values.
