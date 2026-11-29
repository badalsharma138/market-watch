import type { CSSProperties, ReactNode } from 'react';
import {
  formatChange,
  formatChangePct,
  formatPrice,
  formatQuantity,
  formatTime,
  formatTurnover,
  formatVolume,
} from '../../lib/format';
import type { LiveQuoteField } from '../../types/market';
import { TrendIcon } from '../icons/Icons';

/**
 * The table is described as data. Adding, removing or reordering a column
 * means editing the COLUMNS array below; the components never change.
 */
interface BaseColumn {
  /** Unique key, also used for sorting. */
  id: string;
  /** Text in the header row. */
  header: string;
  /** Width in pixels on desktop. */
  width: number;
  /** Width in pixels on phones. 0 hides the column there. */
  compactWidth: number;
  /** Stays pinned to the left while the rest scrolls. Sticky columns must come first. */
  sticky?: boolean;
  sortable?: boolean;
}

/** The stock's ticker. Never changes, so it needs no subscription. */
interface SymbolColumn extends BaseColumn {
  kind: 'symbol';
}

/** The company name. Also static. */
interface CompanyColumn extends BaseColumn {
  kind: 'company';
}

/** An intentionally empty column (present in the reference design). */
interface BlankColumn extends BaseColumn {
  kind: 'blank';
}

/** A value streamed from the server. */
export interface LiveColumn extends BaseColumn {
  kind: 'live';
  /** Which quote field this column shows. */
  field: LiveQuoteField;
  /** Raw number -> displayed text. Must be a stable, module-level function. */
  format: (value: number | undefined) => string;
  /** Optional custom content built from the formatted text. */
  render?: (text: string) => ReactNode;
  /** Bold, like the LTP column. */
  strong?: boolean;
  /** Briefly tint the cell green/red when the value moves. */
  flash?: boolean;
}

export type ColumnDef = SymbolColumn | CompanyColumn | BlankColumn | LiveColumn;

/** Green with an up arrow for gains, red with a down arrow for losses. */
function renderChangePct(text: string): ReactNode {
  const direction = text.startsWith('+') ? 'up' : text.startsWith('-') ? 'down' : 'flat';
  return (
    <span className={`mw-change mw-change--${direction}`}>
      {direction !== 'flat' && <TrendIcon trend={direction} />}
      {text}
    </span>
  );
}

function renderSigned(text: string): ReactNode {
  const direction = text.startsWith('+') ? 'up' : text.startsWith('-') ? 'down' : 'flat';
  return <span className={`mw-change mw-change--${direction}`}>{text}</span>;
}

/** Column order and desktop widths are measured from the reference design. */
// prettier-ignore
export const COLUMNS: readonly ColumnDef[] = [
  { id: 'symbol', kind: 'symbol', header: 'Symbol', width: 108, compactWidth: 86, sticky: true, sortable: true },
  { id: 'company', kind: 'company', header: 'Company', width: 158, compactWidth: 70, sticky: true },
  { id: 'ltp', kind: 'live', header: 'LTP', field: 'ltp', format: formatPrice, width: 94, compactWidth: 80, sticky: true, sortable: true, strong: true, flash: true },
  { id: 'changePct', kind: 'live', header: 'Change %', field: 'changePct', format: formatChangePct, render: renderChangePct, width: 96, compactWidth: 80, sortable: true },
  { id: 'spacer', kind: 'blank', header: '', width: 83, compactWidth: 0 },
  { id: 'dayHigh', kind: 'live', header: 'Day High', field: 'dayHigh', format: formatPrice, width: 102, compactWidth: 84, flash: true },
  { id: 'dayLow', kind: 'live', header: 'Day Low', field: 'dayLow', format: formatPrice, width: 93, compactWidth: 84, flash: true },
  { id: 'volume', kind: 'live', header: 'Volume', field: 'volume', format: formatVolume, width: 84, compactWidth: 62 },
  { id: 'high52w', kind: 'live', header: '52W High', field: 'high52w', format: formatPrice, width: 93, compactWidth: 84, flash: true },
  { id: 'low52w', kind: 'live', header: '52W Low', field: 'low52w', format: formatPrice, width: 93, compactWidth: 84, flash: true },
  { id: 'open', kind: 'live', header: 'Open', field: 'open', format: formatPrice, width: 96, compactWidth: 84 },
  { id: 'prevClose', kind: 'live', header: 'Prev Close', field: 'prevClose', format: formatPrice, width: 100, compactWidth: 84 },
  { id: 'change', kind: 'live', header: 'Change', field: 'change', format: formatChange, render: renderSigned, width: 92, compactWidth: 70 },
  { id: 'bid', kind: 'live', header: 'Bid', field: 'bid', format: formatPrice, width: 96, compactWidth: 84 },
  { id: 'bidQty', kind: 'live', header: 'Bid Qty', field: 'bidQty', format: formatQuantity, width: 84, compactWidth: 60 },
  { id: 'ask', kind: 'live', header: 'Ask', field: 'ask', format: formatPrice, width: 96, compactWidth: 84 },
  { id: 'askQty', kind: 'live', header: 'Ask Qty', field: 'askQty', format: formatQuantity, width: 84, compactWidth: 60 },
  { id: 'avgPrice', kind: 'live', header: 'Avg Price', field: 'avgPrice', format: formatPrice, width: 100, compactWidth: 84 },
  { id: 'turnover', kind: 'live', header: 'Turnover', field: 'turnover', format: formatTurnover, width: 124, compactWidth: 104 },
  { id: 'lastTradeTime', kind: 'live', header: 'Last Trade', field: 'lastTradeTime', format: formatTime, width: 108, compactWidth: 88 },
];

/** A column plus everything worked out from its position in the table. */
export interface PlacedColumn {
  def: ColumnDef;
  width: number;
  /** CSS classes shared by this column's header and body cells. */
  className: string;
  /** `left` offset for sticky columns; undefined for the others. */
  style: CSSProperties | undefined;
}

export interface TableLayout {
  columns: readonly PlacedColumn[];
  totalWidth: number;
}

/**
 * Resolves widths for the current screen size and the `left` offset of
 * each sticky column (the sum of the widths of the sticky columns before
 * it). Done once per layout change, not once per cell render.
 */
export function layoutColumns(columns: readonly ColumnDef[], compact: boolean): TableLayout {
  // A column whose width resolves to 0 is left out of this layout.
  const visible = columns.filter((column) => (compact ? column.compactWidth : column.width) > 0);
  const stickyCount = visible.filter((column) => column.sticky).length;
  let offset = 0;

  const placed = visible.map((def, index): PlacedColumn => {
    const width = compact ? def.compactWidth : def.width;
    const classes = ['mw-cell', `mw-cell--${def.kind}`];
    let style: CSSProperties | undefined;

    if (def.sticky) {
      classes.push('is-sticky');
      if (index === stickyCount - 1) classes.push('is-sticky-last');
      style = { left: offset };
    }
    if (index === 0) classes.push('is-first');
    if (def.kind === 'live' && def.strong) classes.push('is-strong');

    offset += width;
    return { def, width, className: classes.join(' '), style };
  });

  return { columns: placed, totalWidth: offset };
}
