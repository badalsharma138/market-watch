import { Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { WsAdapter } from '@nestjs/platform-ws';
import { AppModule } from './app.module.js';
import { marketConfig } from './config/market.config.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get<ConfigType<typeof marketConfig>>(marketConfig.KEY);

  // Plain WebSockets (the `ws` library) instead of Socket.IO: the browser's
  // built-in `WebSocket` can talk to it directly, with no client library and
  // no extra protocol on top of each frame.
  app.useWebSocketAdapter(new WsAdapter(app, { gracefulShutdown: true }));

  app.setGlobalPrefix('api');
  app.enableCors({
    origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(','),
  });
  // Lets Ctrl+C / SIGTERM run the OnModuleDestroy hooks (stop timers, close sockets).
  app.enableShutdownHooks();

  await app.listen(config.port);

  const logger = new Logger('Bootstrap');
  logger.log(`REST API   http://localhost:${config.port}/api`);
  logger.log(`WebSocket  ws://localhost:${config.port}/ws`);
}

await bootstrap();
