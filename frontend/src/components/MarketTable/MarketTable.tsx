import { memo, useCallback, useMemo, useState, type ReactNode, type UIEvent } from 'react';
import { COMPACT_MEDIA_QUERY } from '../../config';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import type { StockInfo } from '../../types/market';
import { SortIcon } from '../icons/Icons';
import { COLUMNS, layoutColumns, type ColumnDef, type PlacedColumn } from './columns';
import { MarketRow } from './MarketRow';
import './MarketTable.css';
import { useSortedStocks, type SortDirection, type SortState } from './useSortedStocks';

export interface MarketTableProps {
  /** The stocks to show, in the order the user selected them. */
  stocks: readonly StockInfo[];
  /** Column definitions. Defaults to the full market watch layout. */
  columns?: readonly ColumnDef[];
  /** Shown under the header when there are no rows (loading, empty, error). */
  placeholder?: ReactNode;
}

/**
 * The market watch grid: a plain HTML <table>, no table library.
 *
 * Render responsibilities are split in three layers:
 *
 *   MarketTable   renders when the selection, the sort or the screen size changes
 *   MarketRow     renders once, when its stock is added
 *   LiveCell      renders when its own value changes
 *
 * Price ticks never reach this component at all.
 */
export const MarketTable = memo(function MarketTable({
  stocks,
  columns = COLUMNS,
  placeholder,
}: MarketTableProps) {
  const compact = useMediaQuery(COMPACT_MEDIA_QUERY);
  // The layout is recalculated only when the columns or the breakpoint
  // change. The same array is then handed to every row, so `memo` on the
  // rows sees an unchanged prop.
  const layout = useMemo(() => layoutColumns(columns, compact), [columns, compact]);

  const [sort, setSort] = useState<SortState | null>(null);
  const rows = useSortedStocks(stocks, sort, columns);

  // Click cycle: ascending -> descending -> back to selection order.
  const handleSort = useCallback((columnId: string) => {
    setSort((current) => {
      if (current?.columnId !== columnId) return { columnId, direction: 'asc' };
      if (current.direction === 'asc') return { columnId, direction: 'desc' };
      return null;
    });
  }, []);

  return (
    <>
      <div
        className="mw-table-scroll"
        role="region"
        aria-label="Market watch table"
        tabIndex={0}
        onScroll={markScrolled}
      >
        <table className="mw-table" style={{ width: layout.totalWidth }}>
          <colgroup>
            {layout.columns.map((column) => (
              <col key={column.def.id} style={{ width: column.width }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {layout.columns.map((column) => (
                <HeaderCell
                  key={column.def.id}
                  column={column}
                  direction={sort?.columnId === column.def.id ? sort.direction : null}
                  onSort={handleSort}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((stock) => (
              <MarketRow
                key={stock.symbol}
                symbol={stock.symbol}
                company={stock.company}
                columns={layout.columns}
              />
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && placeholder && <div className="mw-table-empty">{placeholder}</div>}
    </>
  );
});

/**
 * Flags the container once it is scrolled sideways, so CSS can draw a
 * shadow on the edge of the pinned columns. Writing a data attribute
 * directly avoids putting scroll position into React state, which would
 * re-render the table on every scroll event.
 */
function markScrolled(event: UIEvent<HTMLDivElement>): void {
  const element = event.currentTarget;
  const scrolled = element.scrollLeft > 0 ? 'true' : 'false';
  if (element.dataset.scrolled !== scrolled) element.dataset.scrolled = scrolled;
}

interface HeaderCellProps {
  column: PlacedColumn;
  direction: SortDirection | null;
  onSort: (columnId: string) => void;
}

const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const;

const HeaderCell = memo(function HeaderCell({ column, direction, onSort }: HeaderCellProps) {
  const { def } = column;

  if (!def.sortable) {
    return (
      <th scope="col" className={column.className} style={column.style}>
        {def.header}
      </th>
    );
  }

  return (
    <th
      scope="col"
      className={column.className}
      style={column.style}
      aria-sort={direction ? ARIA_SORT[direction] : 'none'}
    >
      <button type="button" className="mw-sort" onClick={() => onSort(def.id)}>
        <span>{def.header}</span>
        <SortIcon sorted={direction} />
      </button>
    </th>
  );
});
