import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { countFittingChips } from '../../lib/fitChips';

/** Must match the `gap` of `.mw-select__chips` in StockSelect.css. */
const CHIP_GAP = 8;

interface FittingChips {
  /** Attach to the visible chip row. */
  rowRef: RefObject<HTMLDivElement | null>;
  /** Attach to the hidden row that holds every chip plus the "+N" chip. */
  ghostRef: RefObject<HTMLDivElement | null>;
  /** How many chips to show before collapsing the rest into "+N". */
  visibleCount: number;
}

/**
 * Works out how many chips fit in the select box.
 *
 * CSS alone cannot say "show as many as fit, then +N", because the browser
 * has to lay the chips out before their widths are known. So every chip is
 * also rendered in an invisible "ghost" row, measured there, and the count
 * that fits is stored in state.
 *
 * `useLayoutEffect` (not `useEffect`) runs after the DOM is updated but
 * BEFORE the browser paints, so the corrected count is on screen in the
 * very first frame and nothing visibly jumps. A ResizeObserver re-measures
 * when the box is resized (rotating a phone) or the web font finishes
 * loading and changes the chip widths.
 */
export function useFittingChipCount(selected: readonly string[]): FittingChips {
  const rowRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const [visibleCount, setVisibleCount] = useState(selected.length);

  useLayoutEffect(() => {
    const row = rowRef.current;
    const ghost = ghostRef.current;
    if (!row || !ghost) return;

    const measure = () => {
      // Width 0 means the box is not laid out (hidden, or a test without a
      // real browser): there is nothing to measure, so show everything.
      if (row.clientWidth === 0) {
        setVisibleCount(Number.MAX_SAFE_INTEGER);
        return;
      }
      const widths = Array.from(ghost.children, (child) => (child as HTMLElement).offsetWidth);
      const moreWidth = widths.pop() ?? 0; // the last ghost is the "+N" chip
      setVisibleCount(countFittingChips(widths, moreWidth, row.clientWidth, CHIP_GAP));
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    observer.observe(ghost);
    return () => observer.disconnect();
  }, [selected]);

  return { rowRef, ghostRef, visibleCount: Math.min(visibleCount, selected.length) };
}
