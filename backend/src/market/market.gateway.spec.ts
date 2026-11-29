import { parseSymbols } from './market.gateway.js';

describe('parseSymbols', () => {
  it('accepts a list of symbols, trimming, upper-casing and de-duplicating', () => {
    expect(parseSymbols({ symbols: ['tcs', ' INFY ', 'TCS'] })).toEqual(['TCS', 'INFY']);
  });

  it('accepts an empty list', () => {
    expect(parseSymbols({ symbols: [] })).toEqual([]);
  });

  it.each([
    ['null', null],
    ['a string', 'TCS'],
    ['missing symbols', {}],
    ['symbols not an array', { symbols: 'TCS' }],
    ['a non-string entry', { symbols: ['TCS', 42] }],
    ['an empty symbol', { symbols: ['  '] }],
    ['an over-long symbol', { symbols: ['X'.repeat(33)] }],
    ['too many symbols', { symbols: Array.from({ length: 5001 }, (_, i) => `S${i}`) }],
  ])('rejects %s', (_label, body) => {
    expect(parseSymbols(body)).toBeUndefined();
  });
});
