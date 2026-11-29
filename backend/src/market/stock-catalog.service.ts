import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { paginate, type Page, type PageRequest } from '../common/pagination.js';
import { marketConfig } from '../config/market.config.js';
import type { StockInfo } from './market.types.js';
import { STOCK_SEEDS, type StockSeed } from './stock-seeds.js';

/**
 * Knows which stocks exist. Builds exactly `STOCK_COUNT` of them: the
 * curated seed list first, then generated ones (SIM0051, SIM0052, ...) when
 * N is larger than the list. That is what makes "N stocks" configurable.
 */
@Injectable()
export class StockCatalogService {
  private readonly seeds: StockSeed[];
  private readonly infos: StockInfo[];
  private readonly symbols: Set<string>;
  /** Lower-cased copies, made once, so a search does not redo it per request. */
  private readonly searchIndex: { info: StockInfo; symbol: string; company: string }[];

  constructor(@Inject(marketConfig.KEY) config: ConfigType<typeof marketConfig>) {
    this.seeds = buildSeeds(config.stockCount);
    this.infos = this.seeds.map(({ symbol, company }) => ({ symbol, company }));
    this.symbols = new Set(this.infos.map((info) => info.symbol));
    this.searchIndex = this.infos.map((info) => ({
      info,
      symbol: info.symbol.toLowerCase(),
      company: info.company.toLowerCase(),
    }));
  }

  /** Symbol and company name of every stock, in display order. */
  list(): readonly StockInfo[] {
    return this.infos;
  }

  /**
   * One page of the catalogue, optionally narrowed by a search.
   *
   * The response size depends on `limit`, never on how many stocks exist,
   * so the endpoint stays fast and light whether N is 50 or 20,000.
   *
   * A search matches the symbol or the company name, ignoring case, and
   * orders results by how good the match is: symbols starting with the
   * text, then symbols containing it, then company names containing it.
   */
  findPage({ page, limit, search }: PageRequest): Page<StockInfo> {
    return paginate(search ? this.search(search) : this.infos, page, limit);
  }

  private search(text: string): StockInfo[] {
    const needle = text.toLowerCase();
    const symbolStarts: StockInfo[] = [];
    const symbolContains: StockInfo[] = [];
    const companyContains: StockInfo[] = [];

    for (const entry of this.searchIndex) {
      const at = entry.symbol.indexOf(needle);
      if (at === 0) symbolStarts.push(entry.info);
      else if (at > 0) symbolContains.push(entry.info);
      else if (entry.company.includes(needle)) companyContains.push(entry.info);
    }
    return [...symbolStarts, ...symbolContains, ...companyContains];
  }

  /** Starting values the simulator uses to create its quotes. */
  getSeeds(): readonly StockSeed[] {
    return this.seeds;
  }

  has(symbol: string): boolean {
    return this.symbols.has(symbol);
  }

  get size(): number {
    return this.infos.length;
  }
}

export function buildSeeds(count: number): StockSeed[] {
  const seeds: StockSeed[] = STOCK_SEEDS.slice(0, count);
  for (let i = seeds.length; i < count; i++) {
    const n = i + 1;
    seeds.push({
      symbol: `SIM${String(n).padStart(4, '0')}`,
      company: `Simulated Company ${n}`,
      // Spread generated prices and moves deterministically over a range.
      ltp: 100 + ((n * 37) % 4900),
      changePct: (((n * 13) % 400) - 200) / 100,
    });
  }
  return seeds;
}
