import { act, renderHook } from '@testing-library/react';
import { DEFAULT_STOCKS, SELECTION_STORAGE_KEY } from '../config';
import { useSelectedStocks } from './useSelectedStocks';

const WIPRO = { symbol: 'WIPRO', company: 'Wipro' };
const stored = () => JSON.parse(window.localStorage.getItem(SELECTION_STORAGE_KEY) ?? 'null');

describe('useSelectedStocks', () => {
  it('starts with the default stocks on a first visit', () => {
    const { result } = renderHook(() => useSelectedStocks());
    expect(result.current.selected).toEqual(DEFAULT_STOCKS);
  });

  it('adds and removes stocks, remembering symbol and company name', () => {
    const { result } = renderHook(() => useSelectedStocks());

    act(() => result.current.toggle(WIPRO));
    expect(result.current.selected.at(-1)).toEqual(WIPRO);
    expect(stored().at(-1)).toEqual(WIPRO);

    act(() => result.current.toggle(WIPRO));
    expect(result.current.selected).toEqual(DEFAULT_STOCKS);

    act(() => result.current.remove('TCS'));
    expect(result.current.selected.map((stock) => stock.symbol)).not.toContain('TCS');

    act(() => result.current.clear());
    expect(result.current.selected).toEqual([]);
    expect(stored()).toEqual([]);
  });

  it('restores a saved selection', () => {
    window.localStorage.setItem(SELECTION_STORAGE_KEY, JSON.stringify([WIPRO]));
    const { result } = renderHook(() => useSelectedStocks());
    expect(result.current.selected).toEqual([WIPRO]);
  });

  it.each([
    ['text that is not JSON', 'not json'],
    ['a list of bare symbols', JSON.stringify(['TCS', 'INFY'])],
    ['entries without a company', JSON.stringify([{ symbol: 'TCS' }])],
  ])('falls back to the defaults when storage holds %s', (_label, value) => {
    window.localStorage.setItem(SELECTION_STORAGE_KEY, value);
    const { result } = renderHook(() => useSelectedStocks());
    expect(result.current.selected).toEqual(DEFAULT_STOCKS);
  });

  it('drops several stocks at once and leaves state untouched when none match', () => {
    const { result } = renderHook(() => useSelectedStocks());

    act(() => result.current.removeMany(['TCS', 'INFY', 'NOT_SELECTED']));
    const afterFirst = result.current.selected;
    expect(afterFirst.map((stock) => stock.symbol)).toEqual([
      'RELIANCE',
      'HDFCBANK',
      'ICICIBANK',
      'SBIN',
      'BHARTIARTL',
      'ITC',
      'KOTAKBANK',
    ]);

    act(() => result.current.removeMany(['NOT_SELECTED']));
    expect(result.current.selected).toBe(afterFirst); // same array: no re-render
  });

  it('keeps the same callbacks across renders', () => {
    const { result } = renderHook(() => useSelectedStocks());
    const before = { ...result.current };

    act(() => result.current.toggle(WIPRO));

    expect(result.current.toggle).toBe(before.toggle);
    expect(result.current.remove).toBe(before.remove);
    expect(result.current.removeMany).toBe(before.removeMany);
    expect(result.current.clear).toBe(before.clear);
  });
});
