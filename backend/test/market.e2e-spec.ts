import type { INestApplication } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { AppModule } from '../src/app.module.js';
import type { Page } from '../src/common/pagination.js';
import type { Quote, QuoteDelta, ServerMessage, StockInfo } from '../src/market/market.types.js';

/** A small test client that records everything the server sends it. */
class TestClient {
  readonly snapshots = new Map<string, Quote>();
  readonly updates: QuoteDelta[] = [];
  readonly errors: Extract<ServerMessage, { type: 'error' }>[] = [];
  private socket!: WebSocket;

  async connect(url: string): Promise<this> {
    this.socket = new WebSocket(url);
    this.socket.on('message', (raw) => {
      const message = JSON.parse(raw.toString()) as ServerMessage;
      if (message.type === 'snapshot') {
        for (const quote of message.quotes) this.snapshots.set(quote.symbol, quote);
      } else if (message.type === 'tick') {
        this.updates.push(...message.updates);
      } else {
        this.errors.push(message);
      }
    });
    await new Promise<void>((resolve, reject) => {
      this.socket.once('open', () => resolve());
      this.socket.once('error', reject);
    });
    return this;
  }

  subscribe(symbols: string[]): void {
    this.socket.send(JSON.stringify({ event: 'subscribe', data: { symbols } }));
  }

  unsubscribe(symbols: string[]): void {
    this.socket.send(JSON.stringify({ event: 'unsubscribe', data: { symbols } }));
  }

  sendRaw(text: string): void {
    this.socket.send(text);
  }

  updatedSymbols(): Set<string> {
    return new Set(this.updates.map((update) => update.symbol));
  }

  async close(): Promise<void> {
    if (this.socket.readyState === WebSocket.CLOSED) return;
    await new Promise<void>((resolve) => {
      this.socket.once('close', () => resolve());
      this.socket.close();
    });
  }
}

async function waitFor(condition: () => boolean, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Market Watch backend (e2e)', () => {
  let app: INestApplication;
  let httpUrl: string;
  let wsUrl: string;
  let stocks: StockInfo[];
  const clients: TestClient[] = [];

  async function connect(): Promise<TestClient> {
    const client = await new TestClient().connect(wsUrl);
    clients.push(client);
    return client;
  }

  async function getStocks(queryString = ''): Promise<Page<StockInfo>> {
    const response = await fetch(`${httpUrl}/api/stocks${queryString}`);
    expect(response.status).toBe(200);
    return (await response.json()) as Page<StockInfo>;
  }

  async function health() {
    const response = await fetch(`${httpUrl}/api/health`);
    return (await response.json()) as {
      simulator: { tickIntervalMs: number; updateRatio: number };
      realtime: { clients: number; subscriptions: number; activeSymbols: number };
    };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.setGlobalPrefix('api');
    await app.listen(0);

    const { port } = app.getHttpServer().address() as AddressInfo;
    httpUrl = `http://127.0.0.1:${port}`;
    wsUrl = `ws://127.0.0.1:${port}/ws`;

    stocks = (await getStocks('?limit=200')).items;
  });

  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists the configured number of stocks over REST', () => {
    expect(stocks).toHaveLength(60);
    expect(stocks[0]).toEqual({ symbol: 'RELIANCE', company: 'Reliance Industries' });
    expect(stocks.at(-1)?.symbol).toBe('SIM0060');
  });

  describe('GET /api/stocks pagination', () => {
    it('returns the first 50 by default, with paging details', async () => {
      const page = await getStocks();

      expect(page.items).toHaveLength(50);
      expect(page).toMatchObject({ page: 1, limit: 50, total: 60, totalPages: 2, hasMore: true });
    });

    it('walks through the pages without gaps or repeats', async () => {
      const first = await getStocks('?page=1&limit=25');
      const second = await getStocks('?page=2&limit=25');
      const third = await getStocks('?page=3&limit=25');

      expect(third).toMatchObject({ page: 3, limit: 25, total: 60, totalPages: 3, hasMore: false });
      expect([...first.items, ...second.items, ...third.items]).toEqual(stocks);
    });

    it('returns an empty page past the end', async () => {
      expect(await getStocks('?page=7')).toMatchObject({ items: [], total: 60, hasMore: false });
    });

    it('searches by symbol or company name and pages the matches', async () => {
      const banks = await getStocks('?search=bank');
      expect(banks.total).toBeGreaterThan(3);
      expect(banks.items.every((stock) => /bank/i.test(stock.symbol + stock.company))).toBe(true);

      const simulated = await getStocks('?search=simulated&limit=4&page=3');
      expect(simulated).toMatchObject({
        page: 3,
        limit: 4,
        total: 10,
        totalPages: 3,
        hasMore: false,
      });
      expect(simulated.items.map((stock) => stock.symbol)).toEqual(['SIM0059', 'SIM0060']);

      expect(await getStocks('?search=no-such-stock')).toMatchObject({ items: [], total: 0 });
    });

    it.each([
      '?page=0',
      '?page=abc',
      '?limit=0',
      '?limit=201',
      '?limit=1.5',
      `?search=${'x'.repeat(65)}`,
    ])('answers 400 to %s', async (queryString) => {
      const response = await fetch(`${httpUrl}/api/stocks${queryString}`);
      expect(response.status).toBe(400);
      expect(((await response.json()) as { message: string }).message).toMatch(/must be/);
    });
  });

  it('sends a full snapshot on subscribe, then only deltas for those symbols', async () => {
    const client = await connect();
    client.subscribe(['TCS', 'INFY']);

    await waitFor(() => client.snapshots.size === 2);
    expect(client.snapshots.get('TCS')).toMatchObject({
      symbol: 'TCS',
      company: 'Tata Consultancy Services',
      ltp: expect.any(Number),
      volume: expect.any(Number),
    });

    await waitFor(() => client.updatedSymbols().size === 2);
    expect([...client.updatedSymbols()].sort()).toEqual(['INFY', 'TCS']);
    for (const update of client.updates) {
      // A delta never repeats static data.
      expect(update).not.toHaveProperty('company');
    }
  });

  it('stops sending a symbol after unsubscribe', async () => {
    const client = await connect();
    client.subscribe(['TCS', 'INFY']);
    await waitFor(() => client.updatedSymbols().size === 2);

    client.unsubscribe(['TCS']);
    await pause(100); // let in-flight frames arrive
    client.updates.length = 0;
    await pause(250);

    expect([...client.updatedSymbols()]).toEqual(['INFY']);
  });

  it('rejects bad requests without dropping the connection', async () => {
    const client = await connect();
    client.sendRaw('not json at all');
    client.sendRaw(JSON.stringify({ event: 'subscribe', data: { symbols: 'TCS' } }));
    client.subscribe(['TCS', 'DOES_NOT_EXIST']);
    client.subscribe(stocks.slice(0, 30).map((stock) => stock.symbol)); // limit is 20

    await waitFor(() => client.errors.length === 3);
    expect(client.errors.map((error) => error.code).sort()).toEqual([
      'BAD_REQUEST',
      'SUBSCRIPTION_LIMIT',
      'UNKNOWN_SYMBOL',
    ]);
    // The rejected symbols come back as data, so a client can act on them.
    expect(client.errors.find((error) => error.code === 'UNKNOWN_SYMBOL')?.symbols).toEqual([
      'DOES_NOT_EXIST',
    ]);

    // Still connected and still served.
    await waitFor(() => client.updatedSymbols().has('TCS'));
    expect([...client.updatedSymbols()]).toEqual(['TCS']);
  });

  it('serves 60 concurrent users with independent selections', async () => {
    const USERS = 60;
    const users = await Promise.all(Array.from({ length: USERS }, () => connect()));

    // Every user watches a different, overlapping window of 5 stocks.
    const selections = users.map((_, i) =>
      Array.from({ length: 5 }, (_unused, k) => stocks[(i * 3 + k) % stocks.length].symbol),
    );
    users.forEach((user, i) => user.subscribe(selections[i]));

    await waitFor(() =>
      users.every((user, i) => user.updatedSymbols().size === selections[i].length),
    );

    users.forEach((user, i) => {
      const expected = [...selections[i]].sort();
      expect([...user.snapshots.keys()].sort()).toEqual(expected);
      // Nothing from anyone else's selection ever reached this user.
      expect([...user.updatedSymbols()].sort()).toEqual(expected);
    });

    expect((await health()).realtime).toMatchObject({
      clients: USERS,
      subscriptions: USERS * 5,
    });

    // One user changing their selection leaves everyone else untouched.
    users[0].unsubscribe(selections[0]);
    await pause(100);
    users.forEach((user) => (user.updates.length = 0));
    await pause(250);

    expect(users[0].updates).toHaveLength(0);
    users.slice(1).forEach((user, index) => {
      expect([...user.updatedSymbols()].sort()).toEqual([...selections[index + 1]].sort());
    });
  });

  it('frees a user’s subscriptions when they disconnect', async () => {
    const client = await connect();
    client.subscribe(['TCS', 'INFY', 'ITC']);
    await waitFor(() => client.snapshots.size === 3);
    expect((await health()).realtime).toMatchObject({ clients: 1, subscriptions: 3 });

    await client.close();
    await pause(50);

    expect((await health()).realtime).toMatchObject({
      clients: 0,
      subscriptions: 0,
      activeSymbols: 0,
    });
  });

  it('changes the tick interval at runtime over REST', async () => {
    const patch = (body: unknown) =>
      fetch(`${httpUrl}/api/simulator`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

    const ok = await patch({ tickIntervalMs: 40, updateRatio: 0.5 });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ tickIntervalMs: 40, updateRatio: 0.5 });
    expect((await health()).simulator).toEqual({ tickIntervalMs: 40, updateRatio: 0.5 });

    expect((await patch({ tickIntervalMs: 1 })).status).toBe(400);
    expect((await patch({ updateRatio: 'fast' })).status).toBe(400);
    expect((await patch({})).status).toBe(400);
  });
});
