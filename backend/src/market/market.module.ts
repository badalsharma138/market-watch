import { Module } from '@nestjs/common';
import { MarketSimulatorService } from './market-simulator.service.js';
import { MarketController } from './market.controller.js';
import { MarketGateway } from './market.gateway.js';
import { StockCatalogService } from './stock-catalog.service.js';

/**
 * Everything about market data, wired together:
 *
 *   StockCatalogService      which stocks exist
 *   MarketSimulatorService   moves their prices, publishes ticks
 *   MarketGateway            WebSocket endpoint, per-client subscriptions
 *   MarketController         REST: stock list, health, simulator settings
 */
@Module({
  controllers: [MarketController],
  providers: [StockCatalogService, MarketSimulatorService, MarketGateway],
})
export class MarketModule {}
