import { BadRequestException } from '@nestjs/common';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, paginate, parsePageRequest } from './pagination.js';

describe('parsePageRequest', () => {
  it('applies defaults when nothing is given', () => {
    expect(parsePageRequest({})).toEqual({ page: 1, limit: DEFAULT_PAGE_SIZE });
  });

  it('reads page, limit and search from query-string text', () => {
    expect(parsePageRequest({ page: '3', limit: '25', search: '  bank ' })).toEqual({
      page: 3,
      limit: 25,
      search: 'bank',
    });
  });

  it('treats a blank search as no search', () => {
    expect(parsePageRequest({ search: '   ' })).toEqual({ page: 1, limit: DEFAULT_PAGE_SIZE });
  });

  it('accepts the largest allowed page size', () => {
    expect(parsePageRequest({ limit: String(MAX_PAGE_SIZE) }).limit).toBe(MAX_PAGE_SIZE);
  });

  it.each([
    ['page 0', { page: '0' }],
    ['a negative page', { page: '-1' }],
    ['a fractional page', { page: '1.5' }],
    ['a non-numeric page', { page: 'two' }],
    ['limit 0', { limit: '0' }],
    ['a limit above the maximum', { limit: String(MAX_PAGE_SIZE + 1) }],
    ['a repeated limit', { limit: ['10', '20'] }],
    ['an over-long search', { search: 'x'.repeat(65) }],
    ['a repeated search', { search: ['a', 'b'] }],
  ])('rejects %s', (_label, query) => {
    expect(() => parsePageRequest(query)).toThrow(BadRequestException);
  });
});

describe('paginate', () => {
  const letters = ['a', 'b', 'c', 'd', 'e'];

  it('reports whether more pages follow', () => {
    expect(paginate(letters, 1, 2)).toEqual({
      items: ['a', 'b'],
      page: 1,
      limit: 2,
      total: 5,
      totalPages: 3,
      hasMore: true,
    });
    expect(paginate(letters, 3, 2)).toMatchObject({ items: ['e'], hasMore: false });
  });

  it('handles an exact fit and an empty list', () => {
    expect(paginate(letters, 1, 5)).toMatchObject({ totalPages: 1, hasMore: false });
    expect(paginate([], 1, 5)).toEqual({
      items: [],
      page: 1,
      limit: 5,
      total: 0,
      totalPages: 0,
      hasMore: false,
    });
  });
});
