import { BadRequestException, Body, Controller, Get, Patch, Query } from '@nestjs/common';
import { parsePageRequest, type Page } from '../common/pagination.js';
import { TICK_INTERVAL_RANGE, UPDATE_RATIO_RANGE } from '../config/market.config.js';
import { MarketSimulatorService, type SimulatorSettings } from './market-simulator.service.js';
import { MarketGateway } from './market.gateway.js';
import type { StockInfo } from './market.types.js';
import { StockCatalogService } from './stock-catalog.service.js';

/**
 * Plain HTTP endpoints for things that are not a stream:
 * the list of stocks, a health/metrics view, and the simulator's pace.
 */
@Controller()
export class MarketController {
  constructor(
    private readonly catalog: StockCatalogService,
    private readonly simulator: MarketSimulatorService,
    private readonly gateway: MarketGateway,
  ) {}

  /**
   * The stock list behind the multi-select dropdown, one page at a time:
   *
   *   GET /api/stocks                       first 50 stocks
   *   GET /api/stocks?page=2&limit=100      stocks 101-200
   *   GET /api/stocks?search=bank           matches on symbol or company
   *
   * `limit` is capped (see MAX_PAGE_SIZE) so no request can ask for the
   * whole catalogue at once.
   */
  @Get('stocks')
  getStocks(@Query() query: Record<string, unknown>): Page<StockInfo> {
    return this.catalog.findPage(parsePageRequest(query));
  }

  /** Live numbers that show how the server is coping. */
  @Get('health')
  getHealth() {
    return {
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      stocks: this.catalog.size,
      ticksGenerated: this.simulator.ticksGenerated,
      memoryMb: Math.round(process.memoryUsage().rss / 1_048_576),
      simulator: this.simulator.getSettings(),
      realtime: this.gateway.getStats(),
    };
  }

  @Get('simulator')
  getSimulator(): SimulatorSettings {
    return this.simulator.getSettings();
  }

  /**
   * Changes the tick interval or update ratio while the server runs, e.g.
   *   curl -X PATCH localhost:3000/api/simulator \
   *     -H 'content-type: application/json' -d '{"tickIntervalMs":100}'
   */
  @Patch('simulator')
  updateSimulator(@Body() body: unknown): SimulatorSettings {
    return this.simulator.updateSettings(parseSettings(body));
  }
}

function parseSettings(body: unknown): Partial<SimulatorSettings> {
  if (typeof body !== 'object' || body === null) {
    throw new BadRequestException('Expected a JSON object');
  }
  const { tickIntervalMs, updateRatio } = body as Record<string, unknown>;
  const changes: Partial<SimulatorSettings> = {};

  if (tickIntervalMs !== undefined) {
    changes.tickIntervalMs = requireNumberInRange(
      'tickIntervalMs',
      tickIntervalMs,
      TICK_INTERVAL_RANGE,
    );
  }
  if (updateRatio !== undefined) {
    changes.updateRatio = requireNumberInRange('updateRatio', updateRatio, UPDATE_RATIO_RANGE);
  }
  if (Object.keys(changes).length === 0) {
    throw new BadRequestException('Provide tickIntervalMs and/or updateRatio');
  }
  return changes;
}

function requireNumberInRange(
  name: string,
  value: unknown,
  range: { min: number; max: number },
): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < range.min ||
    value > range.max
  ) {
    throw new BadRequestException(`${name} must be a number between ${range.min} and ${range.max}`);
  }
  return value;
}
