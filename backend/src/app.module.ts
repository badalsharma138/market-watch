import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { marketConfig } from './config/market.config.js';
import { MarketModule } from './market/market.module.js';

@Module({
  imports: [
    // Loads `.env` (if present) and exposes the typed `market` config to
    // every module without re-importing ConfigModule each time.
    ConfigModule.forRoot({ isGlobal: true, load: [marketConfig] }),
    MarketModule,
  ],
})
export class AppModule {}
