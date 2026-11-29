import { COLUMNS, layoutColumns } from './columns';

describe('layoutColumns', () => {
  it('uses the design widths on desktop, including the blank column', () => {
    const layout = layoutColumns(COLUMNS, false);
    const ids = layout.columns.map((column) => column.def.id);

    expect(ids.slice(0, 5)).toEqual(['symbol', 'company', 'ltp', 'changePct', 'spacer']);
    expect(layout.columns.slice(0, 3).map((column) => column.style?.left)).toEqual([0, 108, 266]);
    expect(layout.totalWidth).toBe(COLUMNS.reduce((sum, column) => sum + column.width, 0));
  });

  it('keeps the pinned columns narrow enough on a phone to leave room for the rest', () => {
    const layout = layoutColumns(COLUMNS, true);
    const pinned = layout.columns.filter((column) => column.def.sticky);
    const pinnedWidth = pinned.reduce((sum, column) => sum + column.width, 0);

    expect(pinned.map((column) => column.def.id)).toEqual(['symbol', 'company', 'ltp']);
    expect(pinned.map((column) => column.style?.left)).toEqual([0, 86, 156]);
    // On a 360px-wide phone at least a third of the screen stays free for
    // the scrolling columns, enough to show the first one in full.
    const firstScrolling = layout.columns[pinned.length];
    expect(pinnedWidth).toBeLessThanOrEqual(240);
    expect(360 - pinnedWidth).toBeGreaterThanOrEqual(firstScrolling.width);
  });

  it('leaves out columns whose phone width is 0', () => {
    const layout = layoutColumns(COLUMNS, true);
    const ids = layout.columns.map((column) => column.def.id);

    expect(ids).not.toContain('spacer');
    expect(ids).toHaveLength(COLUMNS.length - 1);
    expect(layout.columns.at(-1)?.def.id).toBe('lastTradeTime');
  });

  it('marks only the last pinned column for the edge shadow', () => {
    for (const compact of [false, true]) {
      const marked = layoutColumns(COLUMNS, compact).columns.filter((column) =>
        column.className.includes('is-sticky-last'),
      );
      expect(marked.map((column) => column.def.id)).toEqual(['ltp']);
    }
  });
});
