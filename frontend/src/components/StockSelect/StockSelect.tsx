import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type UIEvent,
} from 'react';
import { useClickOutside } from '../../hooks/useClickOutside';
import type { StockInfo } from '../../types/market';
import { CheckIcon, ChevronDownIcon, CloseIcon, SearchIcon } from '../icons/Icons';
import './StockSelect.css';
import { useFittingChipCount } from './useFittingChipCount';

/** Ask for the next page when the list is scrolled this close to its end. */
const LOAD_MORE_THRESHOLD_PX = 120;

const numberFormat = new Intl.NumberFormat('en-IN');

export interface StockSelectProps {
  /** The stocks to list. With `onSearch`, the ones loaded so far. */
  options: readonly StockInfo[];
  /** Symbols currently picked, in pick order. */
  selected: readonly string[];
  onToggle: (stock: StockInfo) => void;
  onRemove: (symbol: string) => void;
  onClear: () => void;
  /** id of the visible label, for screen readers. */
  labelledBy?: string;

  /* ---- Optional: let the parent load options from a server ---- */

  /**
   * Called with the search text as the user types. When given, the parent
   * is responsible for filtering (it passes back matching `options`).
   * When omitted, the component filters `options` itself.
   */
  onSearch?: (query: string) => void;
  /** True when more options exist than are in `options` yet. */
  hasMore?: boolean;
  /** Called when the user reaches the end of the list and `hasMore` is true. */
  onLoadMore?: () => void;
  /** Where the options are in their loading life cycle. Defaults to "ready". */
  status?: 'loading' | 'loading-more' | 'ready' | 'error';
  /** Total number of options matching the current search, if known. */
  total?: number;
  /** Called when the user asks to retry after `status` is "error". */
  onRetry?: () => void;
  /** Called each time the list is opened. */
  onOpen?: () => void;
}

/**
 * Multi-select dropdown, built from scratch.
 *
 * Closed: a box of chips for the picked stocks ("+N" for those that do not
 * fit) and a chevron. Open: a search field and a checklist.
 *
 * It is a "controlled" component: it does not own the selection. The parent
 * passes `selected` down and is told about changes through `onToggle`,
 * `onRemove` and `onClear`. The only state kept here is UI state that
 * nobody else cares about: whether the list is open, the search text and
 * which option the keyboard is on.
 *
 * It also does not know where options come from. Given just `options`, it
 * searches them itself. Given `onSearch` / `onLoadMore` as well, it reports
 * what the user typed and when they reached the end of the list, and the
 * parent fetches matching pages from a server (see StockPicker.tsx).
 */
export const StockSelect = memo(function StockSelect({
  options,
  selected,
  onToggle,
  onRemove,
  onClear,
  labelledBy,
  onSearch,
  hasMore = false,
  onLoadMore,
  status = 'ready',
  total,
  onRetry,
  onOpen,
}: StockSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const { rowRef, ghostRef, visibleCount } = useFittingChipCount(selected);
  const visibleChips = selected.slice(0, visibleCount);
  const hiddenCount = selected.length - visibleChips.length;

  // A Set answers "is this picked?" instantly; an array would be scanned
  // once per option. useMemo rebuilds it only when the selection changes.
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  const searchesOnServer = onSearch !== undefined;
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    // With server-side search the options handed in are already the matches.
    if (searchesOnServer || !needle) return options;
    return options.filter(
      (option) =>
        option.symbol.toLowerCase().includes(needle) ||
        option.company.toLowerCase().includes(needle),
    );
  }, [options, query, searchesOnServer]);
  const active = Math.min(activeIndex, Math.max(0, shown.length - 1));
  const canLoadMore = hasMore && status === 'ready';

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
    setActiveIndex(0);
    onSearch?.(''); // the next time it opens, the full list is back
  }, [onSearch]);

  useClickOutside(rootRef, close, open);

  // When the list opens, put the cursor in the search field.
  useEffect(() => {
    if (open) searchRef.current?.focus();
  }, [open]);

  // Keep the keyboard-highlighted option visible while arrowing through.
  useEffect(() => {
    if (!open) return;
    document.getElementById(optionId(listId, active))?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active, listId]);

  const handleControlClick = () => {
    if (open) {
      close();
    } else {
      setOpen(true);
      onOpen?.();
    }
  };

  const handleSearchChange = (text: string) => {
    setQuery(text);
    setActiveIndex(0);
    // A new search starts at the top. Left scrolled down, the shorter list
    // of results would count as "near the end" and fetch a page too many.
    if (listRef.current) listRef.current.scrollTop = 0;
    onSearch?.(text);
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        // Arrowing past the last loaded option fetches the next page.
        if (active >= shown.length - 1 && canLoadMore) onLoadMore?.();
        setActiveIndex(Math.min(active + 1, shown.length - 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActiveIndex(Math.max(active - 1, 0));
        break;
      case 'Home':
        event.preventDefault();
        setActiveIndex(0);
        break;
      case 'End':
        event.preventDefault();
        setActiveIndex(shown.length - 1);
        break;
      case 'Enter': {
        event.preventDefault();
        const option = shown[active];
        if (option) onToggle(option);
        break;
      }
    }
  };

  // Infinite scroll: nearing the end of the list asks for the next page.
  const handleListScroll = (event: UIEvent<HTMLUListElement>) => {
    if (!canLoadMore) return;
    const list = event.currentTarget;
    const distanceToEnd = list.scrollHeight - list.scrollTop - list.clientHeight;
    if (distanceToEnd < LOAD_MORE_THRESHOLD_PX) onLoadMore?.();
  };

  // Escape closes the list wherever the focus is inside the component, and
  // hands the focus back to the button that opened it.
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      close();
      toggleRef.current?.focus();
    }
  };

  // Tabbing on to something outside the component closes the list too.
  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (open && next instanceof Node && !event.currentTarget.contains(next)) close();
  };

  return (
    <div className="mw-select" ref={rootRef} onKeyDown={handleKeyDown} onBlur={handleBlur}>
      <div className="mw-select__control" data-open={open} onClick={handleControlClick}>
        <div className="mw-select__chips" ref={rowRef}>
          {visibleChips.map((symbol) => (
            <Chip key={symbol} symbol={symbol} onRemove={onRemove} />
          ))}
          {hiddenCount > 0 && (
            <span className="mw-chip mw-chip--more" title={selected.slice(visibleCount).join(', ')}>
              +{hiddenCount}
            </span>
          )}
          {selected.length === 0 && (
            <span className="mw-select__placeholder">Select stocks to watch</span>
          )}

          {/* Invisible copy of every chip, used only for measuring widths. */}
          <div className="mw-select__ghost" ref={ghostRef} aria-hidden="true" inert>
            {selected.map((symbol) => (
              <Chip key={symbol} symbol={symbol} />
            ))}
            <span className="mw-chip mw-chip--more">+{selected.length}</span>
          </div>
        </div>

        <button
          type="button"
          className="mw-select__toggle"
          ref={toggleRef}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-label={`${open ? 'Close' : 'Open'} stock list, ${selected.length} selected`}
        >
          <ChevronDownIcon />
        </button>
      </div>

      {open && (
        <div className="mw-select__panel">
          <div className="mw-select__search">
            <SearchIcon />
            <input
              ref={searchRef}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={shown.length > 0 ? optionId(listId, active) : undefined}
              aria-label="Search stocks"
              aria-autocomplete="list"
              placeholder="Search symbol or company"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(event) => handleSearchChange(event.target.value)}
              onKeyDown={handleSearchKeyDown}
            />
          </div>

          <div className="mw-select__summary">
            <span>
              {describeCounts(
                selected.length,
                // While the first server answer is on its way the total is unknown.
                total ?? (searchesOnServer ? undefined : shown.length),
                query,
              )}
            </span>
            <button type="button" onClick={onClear} disabled={selected.length === 0}>
              Clear all
            </button>
          </div>

          <ul
            className="mw-select__list"
            ref={listRef}
            id={listId}
            role="listbox"
            aria-multiselectable="true"
            aria-labelledby={labelledBy}
            aria-busy={status === 'loading' || status === 'loading-more'}
            onScroll={handleListScroll}
          >
            {shown.map((option, index) => (
              <Option
                key={option.symbol}
                id={optionId(listId, index)}
                index={index}
                option={option}
                selected={selectedSet.has(option.symbol)}
                active={index === active}
                onToggle={onToggle}
                onActivate={setActiveIndex}
              />
            ))}
            <ListFooter
              status={status}
              shownCount={shown.length}
              total={total}
              hasMore={hasMore}
              query={query.trim()}
              onLoadMore={onLoadMore}
              onRetry={onRetry}
            />
          </ul>
        </div>
      )}
    </div>
  );
});

function optionId(listId: string, index: number): string {
  return `${listId}-option-${index}`;
}

function describeCounts(
  selectedCount: number,
  matchCount: number | undefined,
  query: string,
): string {
  const picked = `${numberFormat.format(selectedCount)} selected`;
  if (matchCount === undefined) return picked;
  const noun = query.trim() ? (matchCount === 1 ? 'match' : 'matches') : 'stocks';
  return `${picked} · ${numberFormat.format(matchCount)} ${noun}`;
}

interface ListFooterProps {
  status: NonNullable<StockSelectProps['status']>;
  shownCount: number;
  total: number | undefined;
  hasMore: boolean;
  query: string;
  onLoadMore?: () => void;
  onRetry?: () => void;
}

/** The last line of the list: loading, error, "nothing found" or "more below". */
function ListFooter({
  status,
  shownCount,
  total,
  hasMore,
  query,
  onLoadMore,
  onRetry,
}: ListFooterProps) {
  // Buttons here must not take the focus away from the search field.
  const keepFocus = (event: MouseEvent) => event.preventDefault();

  if (status === 'error') {
    return (
      <li className="mw-select__note" role="presentation">
        <span role="alert">Could not load stocks.</span>
        {onRetry && (
          <button type="button" onMouseDown={keepFocus} onClick={onRetry}>
            Try again
          </button>
        )}
      </li>
    );
  }

  if (status === 'loading' && shownCount === 0) {
    return (
      <li className="mw-select__note" role="presentation">
        Loading stocks…
      </li>
    );
  }

  if (status === 'loading-more') {
    return (
      <li className="mw-select__note" role="presentation">
        Loading more…
      </li>
    );
  }

  if (shownCount === 0) {
    return (
      <li className="mw-select__note" role="presentation">
        {query ? `No stocks match “${query}”` : 'No stocks available'}
      </li>
    );
  }

  if (hasMore) {
    return (
      <li className="mw-select__note" role="presentation">
        <span>
          Showing {numberFormat.format(shownCount)}
          {total !== undefined && ` of ${numberFormat.format(total)}`}
        </span>
        <button type="button" onMouseDown={keepFocus} onClick={onLoadMore}>
          Load more
        </button>
      </li>
    );
  }

  return null;
}

interface ChipProps {
  symbol: string;
  /** Omitted for the measuring copies, which must not be interactive. */
  onRemove?: (symbol: string) => void;
}

const Chip = memo(function Chip({ symbol, onRemove }: ChipProps) {
  const handleRemove = (event: MouseEvent) => {
    // Without this the click would also reach the box and open the list.
    event.stopPropagation();
    onRemove?.(symbol);
  };

  return (
    <span className="mw-chip">
      <span className="mw-chip__label">{symbol}</span>
      <button
        type="button"
        className="mw-chip__remove"
        onClick={handleRemove}
        aria-label={`Remove ${symbol}`}
        tabIndex={onRemove ? undefined : -1}
      >
        <CloseIcon />
      </button>
    </span>
  );
});

interface OptionProps {
  id: string;
  index: number;
  option: StockInfo;
  selected: boolean;
  active: boolean;
  onToggle: (stock: StockInfo) => void;
  onActivate: (index: number) => void;
}

/**
 * One row of the checklist. Memoised, and every prop is either a primitive,
 * a stable function or an object that keeps its identity while more pages
 * are appended, so ticking one stock or loading another page re-renders
 * only the rows that changed, not the whole list.
 */
const Option = memo(function Option({
  id,
  index,
  option,
  selected,
  active,
  onToggle,
  onActivate,
}: OptionProps) {
  return (
    <li
      id={id}
      className="mw-option"
      role="option"
      aria-selected={selected}
      data-active={active}
      onClick={() => onToggle(option)}
      onPointerMove={() => {
        if (!active) onActivate(index);
      }}
      // Keep focus in the search field so typing and arrow keys keep working.
      onMouseDown={(event) => event.preventDefault()}
    >
      <span className="mw-option__check">{selected && <CheckIcon />}</span>
      <span className="mw-option__symbol">{option.symbol}</span>
      <span className="mw-option__company">{option.company}</span>
    </li>
  );
});
