import { memo, useEffect, useRef, type RefObject } from 'react';
import { useQuoteText } from '../../hooks/useQuoteText';
import { quoteStore } from '../../lib/market';
import type { LiveQuoteField } from '../../types/market';
import type { LiveColumn, PlacedColumn } from './columns';

const FLASH_UP = '#dcf5e9';
const FLASH_DOWN = '#fde6e7';
const FLASH_MS = 650;

interface LiveCellProps {
  symbol: string;
  column: PlacedColumn;
  def: LiveColumn;
}

/**
 * One cell showing one live value. This is where the requirement
 * "only cells whose value changed re-render" is met:
 *
 *  1. `memo` stops the cell re-rendering because its parent did. Its props
 *     (`symbol`, `column`, `def`) are the same values on every render.
 *  2. `useQuoteText` subscribes the cell to a single (symbol, field) pair,
 *     so the only thing that can re-render it is that value changing.
 *
 * A tick that moves RELIANCE's LTP therefore renders exactly one component:
 * this one, for ("RELIANCE", "ltp").
 */
export const LiveCell = memo(function LiveCell({ symbol, column, def }: LiveCellProps) {
  const text = useQuoteText(symbol, def.field, def.format);
  const cellRef = useRef<HTMLTableCellElement>(null);
  useFlashOnChange(cellRef, symbol, def.field, text, def.flash === true);

  return (
    <td ref={cellRef} className={column.className} style={column.style}>
      {def.render ? def.render(text) : text}
    </td>
  );
});

/**
 * Tints the cell green or red for a moment when its value goes up or down.
 *
 * The effect runs after React has updated the DOM, each time `text`
 * changes. A ref remembers the previous number between renders without
 * causing a render itself. The animation uses the browser's Web Animations
 * API directly on the DOM node: no state, no extra render, and starting a
 * new flash simply replaces a running one.
 */
function useFlashOnChange(
  ref: RefObject<HTMLTableCellElement | null>,
  symbol: string,
  field: LiveQuoteField,
  text: string,
  enabled: boolean,
): void {
  const previous = useRef<number | undefined>(undefined);

  useEffect(() => {
    const value = quoteStore.getField(symbol, field);
    const before = previous.current;
    previous.current = value;

    if (!enabled || value === undefined || before === undefined || value === before) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    // One keyframe at offset 0: the browser animates from the tint back to
    // whatever the cell's normal background is.
    ref.current?.animate?.(
      [{ backgroundColor: value > before ? FLASH_UP : FLASH_DOWN, offset: 0 }],
      { duration: FLASH_MS, easing: 'ease-out' },
    );
  }, [ref, symbol, field, text, enabled]);
}
