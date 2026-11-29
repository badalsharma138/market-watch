import { memo } from 'react';
import type { PlacedColumn } from './columns';
import { LiveCell } from './LiveCell';

interface MarketRowProps {
  symbol: string;
  company: string;
  columns: readonly PlacedColumn[];
}

/**
 * One stock.
 *
 * The row receives only things that do not change while prices move: two
 * strings and the (memoised) column layout. Wrapped in `memo`, it renders
 * when it is added to the table and then stays out of the way: live values
 * flow straight from the store into the individual cells, bypassing the row.
 * Adding or removing another stock re-renders the table's list, but React
 * sees this row's props are unchanged and skips it.
 */
export const MarketRow = memo(function MarketRow({ symbol, company, columns }: MarketRowProps) {
  return (
    <tr>
      {columns.map((column) => {
        const { def } = column;
        switch (def.kind) {
          case 'symbol':
            return (
              <th key={def.id} scope="row" className={column.className} style={column.style}>
                {symbol}
              </th>
            );
          case 'company':
            return (
              <td key={def.id} className={column.className} style={column.style} title={company}>
                <span className="mw-cell__clamp">{company}</span>
              </td>
            );
          case 'blank':
            return <td key={def.id} className={column.className} style={column.style} />;
          case 'live':
            return <LiveCell key={def.id} symbol={symbol} column={column} def={def} />;
        }
      })}
    </tr>
  );
});
