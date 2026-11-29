import { countFittingChips } from './fitChips';

describe('countFittingChips', () => {
  const GAP = 8;
  const MORE = 36;

  it('shows every chip when they all fit', () => {
    expect(countFittingChips([96, 64, 106], MORE, 400, GAP)).toBe(3);
  });

  it('does not reserve room for "+N" when the last chip fits exactly', () => {
    // 96 + 8 + 64 + 8 + 106 = 282
    expect(countFittingChips([96, 64, 106], MORE, 282, GAP)).toBe(3);
  });

  it('keeps room for the "+N" chip when some are hidden', () => {
    // Three chips need 282, plus 8 + 36 for "+N" = 326. A fourth needs more.
    expect(countFittingChips([96, 64, 106, 60, 90], MORE, 380, GAP)).toBe(3);
    expect(countFittingChips([96, 64, 106, 60, 90], MORE, 325, GAP)).toBe(2);
  });

  it('can show none at all in a very narrow box', () => {
    expect(countFittingChips([96, 64], MORE, 100, GAP)).toBe(0);
  });

  it('handles an empty selection', () => {
    expect(countFittingChips([], MORE, 300, GAP)).toBe(0);
  });
});
