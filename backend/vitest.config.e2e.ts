import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    testTimeout: 20_000,
    // Fast ticks so the tests finish quickly; small catalogue plus generated stocks.
    env: {
      STOCK_COUNT: '60',
      TICK_INTERVAL_MS: '25',
      UPDATE_RATIO: '1',
      MAX_SUBSCRIPTIONS_PER_CLIENT: '20',
    },
  },
});
