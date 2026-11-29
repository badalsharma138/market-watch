import type { MarketConfig } from '../config/market.config.js';
import { StockCatalogService } from './stock-catalog.service.js';

function createCatalog(stockCount: number): StockCatalogService {
  return new StockCatalogService({ stockCount } as MarketConfig);
}

describe('StockCatalogService.findPage', () => {
  it('returns the requested slice with paging details', () => {
    const catalog = createCatalog(120);

    const first = catalog.findPage({ page: 1, limit: 50 });
    expect(first.items).toHaveLength(50);
    expect(first.items[0].symbol).toBe('RELIANCE');
    expect(first).toMatchObject({ page: 1, limit: 50, total: 120, totalPages: 3, hasMore: true });

    const last = catalog.findPage({ page: 3, limit: 50 });
    expect(last.items).toHaveLength(20);
    expect(last.items.at(-1)?.symbol).toBe('SIM0120');
    expect(last).toMatchObject({ page: 3, total: 120, totalPages: 3, hasMore: false });
  });

  it('covers every stock exactly once across the pages', () => {
    const catalog = createCatalog(205);
    const seen: string[] = [];

    for (let page = 1; ; page++) {
      const result = catalog.findPage({ page, limit: 40 });
      seen.push(...result.items.map((stock) => stock.symbol));
      if (!result.hasMore) break;
    }

    expect(seen).toHaveLength(205);
    expect(new Set(seen).size).toBe(205);
    expect(seen).toEqual(catalog.list().map((stock) => stock.symbol));
  });

  it('returns an empty page, not an error, past the end', () => {
    const page = createCatalog(30).findPage({ page: 9, limit: 50 });
    expect(page).toEqual({
      items: [],
      page: 9,
      limit: 50,
      total: 30,
      totalPages: 1,
      hasMore: false,
    });
  });

  it('searches symbols and company names, ignoring case', () => {
    const catalog = createCatalog(50);

    const bySymbol = catalog.findPage({ page: 1, limit: 50, search: 'tcs' });
    expect(bySymbol.items).toEqual([{ symbol: 'TCS', company: 'Tata Consultancy Services' }]);

    const byCompany = catalog.findPage({ page: 1, limit: 50, search: 'Mahindra' });
    expect(byCompany.items.map((stock) => stock.symbol).sort()).toEqual([
      'KOTAKBANK',
      'M&M',
      'TECHM',
    ]);
    expect(byCompany.total).toBe(3);

    expect(catalog.findPage({ page: 1, limit: 50, search: 'zzz' })).toMatchObject({
      items: [],
      total: 0,
      totalPages: 0,
      hasMore: false,
    });
  });

  it('ranks symbol-prefix matches first, then other symbol matches, then company matches', () => {
    const catalog = createCatalog(50);

    const symbols = catalog
      .findPage({ page: 1, limit: 50, search: 'tata' })
      .items.map((stock) => stock.symbol);

    // TATAMOTORS / TATASTEEL / TATACONSUM start with "tata"; TCS only matches by company name.
    expect(symbols.slice(0, 3).sort()).toEqual(['TATACONSUM', 'TATAMOTORS', 'TATASTEEL']);
    expect(symbols).toContain('TCS');
    expect(symbols.indexOf('TCS')).toBeGreaterThan(2);
  });

  it('pages through search results', () => {
    const catalog = createCatalog(300); // 250 generated "Simulated Company N" stocks

    const first = catalog.findPage({ page: 1, limit: 100, search: 'simulated' });
    const third = catalog.findPage({ page: 3, limit: 100, search: 'simulated' });

    expect(first).toMatchObject({ total: 250, totalPages: 3, hasMore: true });
    expect(first.items).toHaveLength(100);
    expect(third.items).toHaveLength(50);
    expect(third.hasMore).toBe(false);
  });
});
