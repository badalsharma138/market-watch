/**
 * Load test: opens many WebSocket connections at once, gives each one its
 * own random stock selection, and checks that
 *
 *   - every connection is accepted and receives live data,
 *   - no connection ever receives a symbol it did not ask for,
 *   - updates arrive promptly (latency percentiles).
 *
 * Usage (backend must be running):
 *   npm run loadtest
 *   npm run loadtest -- --clients 200 --symbols 15 --duration 20
 *   npm run loadtest -- --url ws://localhost:3000/ws
 */
import WebSocket from 'ws';

interface Options {
  url: string;
  clients: number;
  symbols: number;
  duration: number;
}

interface ClientReport {
  connected: boolean;
  snapshotQuotes: number;
  frames: number;
  updates: number;
  violations: number;
  errors: number;
}

function readOptions(argv: string[]): Options {
  const options: Options = {
    url: 'ws://localhost:3000/ws',
    clients: 100,
    symbols: 8,
    duration: 10,
  };
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/, '') as keyof Options;
    const value = argv[i + 1];
    if (!(key in options) || value === undefined) {
      throw new Error(`Unknown or incomplete option: ${argv[i]}`);
    }
    if (key === 'url') options.url = value;
    else options[key] = Number(value);
  }
  return options;
}

function pickRandom<T>(items: readonly T[], count: number): T[] {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

async function main(): Promise<void> {
  const options = readOptions(process.argv.slice(2));
  const httpBase = options.url.replace(/^ws/, 'http').replace(/\/ws\/?$/, '');

  const getJson = async (path: string) => (await fetch(`${httpBase}${path}`)).json();
  const before = (await getJson('/api/health')) as any;

  // The stock list is paginated: keep asking for the next page until the
  // server says there are no more.
  const allSymbols: string[] = [];
  for (let page = 1; ; page++) {
    const result = (await getJson(`/api/stocks?page=${page}&limit=200`)) as {
      items: { symbol: string }[];
      hasMore: boolean;
    };
    allSymbols.push(...result.items.map((stock) => stock.symbol));
    if (!result.hasMore) break;
  }

  console.log(
    `\nConnecting ${options.clients} clients to ${options.url}\n` +
      `each watching ${Math.min(options.symbols, allSymbols.length)} random stocks ` +
      `out of ${allSymbols.length}, for ${options.duration}s ` +
      `(server tick: ${before.simulator.tickIntervalMs} ms)\n`,
  );

  const latencies: number[] = [];
  const reports: ClientReport[] = [];
  const sockets: WebSocket[] = [];

  await Promise.all(
    Array.from({ length: options.clients }, () => {
      const mine = new Set(pickRandom(allSymbols, options.symbols));
      const report: ClientReport = {
        connected: false,
        snapshotQuotes: 0,
        frames: 0,
        updates: 0,
        violations: 0,
        errors: 0,
      };
      reports.push(report);

      return new Promise<void>((resolve) => {
        const socket = new WebSocket(options.url);
        sockets.push(socket);

        socket.on('open', () => {
          report.connected = true;
          socket.send(JSON.stringify({ event: 'subscribe', data: { symbols: [...mine] } }));
          resolve();
        });
        socket.on('error', () => {
          report.errors++;
          resolve();
        });
        socket.on('message', (raw) => {
          const message = JSON.parse(raw.toString());
          if (message.type === 'tick') {
            report.frames++;
            report.updates += message.updates.length;
            latencies.push(Date.now() - message.ts);
            for (const update of message.updates) {
              if (!mine.has(update.symbol)) report.violations++;
            }
          } else if (message.type === 'snapshot') {
            report.snapshotQuotes += message.quotes.length;
            for (const quote of message.quotes) {
              if (!mine.has(quote.symbol)) report.violations++;
            }
          } else {
            report.errors++;
          }
        });
      });
    }),
  );

  const connected = reports.filter((report) => report.connected).length;
  console.log(`Connected: ${connected}/${options.clients}. Measuring...`);
  // Ignore anything that arrived while connections were still being opened.
  latencies.length = 0;
  for (const report of reports) {
    report.frames = 0;
    report.updates = 0;
  }

  await new Promise((resolve) => setTimeout(resolve, options.duration * 1000));
  const during = (await getJson('/api/health')) as any;
  for (const socket of sockets) socket.close();
  await new Promise((resolve) => setTimeout(resolve, 500));
  const after = (await getJson('/api/health')) as any;

  latencies.sort((a, b) => a - b);
  const sum = (pick: (report: ClientReport) => number) =>
    reports.reduce((total, report) => total + pick(report), 0);
  const frames = sum((report) => report.frames);
  const updates = sum((report) => report.updates);
  const violations = sum((report) => report.violations);
  const errors = sum((report) => report.errors);
  const silent = reports.filter((report) => report.connected && report.frames === 0).length;

  console.log(`
Results
  clients connected          ${connected}/${options.clients}
  clients with no live data  ${silent}
  frames received            ${frames} (${Math.round(frames / options.duration)}/s)
  quote updates received     ${updates} (${Math.round(updates / options.duration)}/s)
  latency  p50 / p95 / p99   ${percentile(latencies, 50)} / ${percentile(latencies, 95)} / ${percentile(latencies, 99)} ms (max ${latencies.at(-1) ?? 0} ms)
  isolation violations       ${violations}
  errors                     ${errors}

Server
  subscriptions during run   ${during.realtime.subscriptions} across ${during.realtime.clients} clients
  frames skipped (slow)      ${during.realtime.framesSkipped - before.realtime.framesSkipped}
  memory (RSS)               ${before.memoryMb} MB -> ${during.memoryMb} MB
  after disconnect           ${after.realtime.clients} clients, ${after.realtime.subscriptions} subscriptions
`);

  const passed =
    connected === options.clients &&
    silent === 0 &&
    violations === 0 &&
    errors === 0 &&
    after.realtime.clients === before.realtime.clients;
  console.log(passed ? 'PASS' : 'FAIL');
  process.exit(passed ? 0 : 1);
}

main().catch((error) => {
  console.error(`Load test could not run: ${error.message}`);
  console.error('Is the backend running? Start it with: npm run start:dev');
  process.exit(1);
});
