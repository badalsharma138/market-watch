/**
 * Remembers who is watching what.
 *
 * Two indexes are kept in step with each other:
 *
 *   byClient:  client -> the symbols it watches   (used on unsubscribe/disconnect)
 *   bySymbol:  symbol -> the clients watching it  (used on every price tick)
 *
 * The second index is what makes fan-out cheap. When RELIANCE moves, the
 * gateway asks "who watches RELIANCE?" and gets the answer in O(1), instead
 * of looping over every connected client and checking its list.
 *
 * Each client owns its own Set, so one user's selection can never leak
 * into another's. The class is generic and free of framework code, which
 * keeps it trivial to unit test.
 */
export class SubscriptionRegistry<Client> {
  private readonly byClient = new Map<Client, Set<string>>();
  private readonly bySymbol = new Map<string, Set<Client>>();
  private total = 0;

  addClient(client: Client): void {
    if (!this.byClient.has(client)) this.byClient.set(client, new Set());
  }

  /** Forgets a client and every subscription it held. */
  removeClient(client: Client): void {
    const symbols = this.byClient.get(client);
    if (!symbols) return;
    for (const symbol of symbols) this.detach(symbol, client);
    this.total -= symbols.size;
    this.byClient.delete(client);
  }

  /** Returns only the symbols that were newly added for this client. */
  subscribe(client: Client, symbols: Iterable<string>): string[] {
    let own = this.byClient.get(client);
    if (!own) {
      own = new Set();
      this.byClient.set(client, own);
    }

    const added: string[] = [];
    for (const symbol of symbols) {
      if (own.has(symbol)) continue;
      own.add(symbol);

      let watchers = this.bySymbol.get(symbol);
      if (!watchers) {
        watchers = new Set();
        this.bySymbol.set(symbol, watchers);
      }
      watchers.add(client);
      added.push(symbol);
    }
    this.total += added.length;
    return added;
  }

  /** Returns only the symbols that were actually removed for this client. */
  unsubscribe(client: Client, symbols: Iterable<string>): string[] {
    const own = this.byClient.get(client);
    if (!own) return [];

    const removed: string[] = [];
    for (const symbol of symbols) {
      if (!own.delete(symbol)) continue;
      this.detach(symbol, client);
      removed.push(symbol);
    }
    this.total -= removed.length;
    return removed;
  }

  /** Clients watching a symbol, or `undefined` when nobody is. */
  subscribersOf(symbol: string): ReadonlySet<Client> | undefined {
    return this.bySymbol.get(symbol);
  }

  symbolsOf(client: Client): ReadonlySet<string> {
    return this.byClient.get(client) ?? EMPTY;
  }

  isSubscribed(client: Client, symbol: string): boolean {
    return this.byClient.get(client)?.has(symbol) ?? false;
  }

  get clientCount(): number {
    return this.byClient.size;
  }

  /** Total (client, symbol) pairs across all clients. */
  get subscriptionCount(): number {
    return this.total;
  }

  /** Number of distinct symbols watched by at least one client. */
  get activeSymbolCount(): number {
    return this.bySymbol.size;
  }

  private detach(symbol: string, client: Client): void {
    const watchers = this.bySymbol.get(symbol);
    if (!watchers) return;
    watchers.delete(client);
    // Drop empty sets so the map does not grow with symbols nobody watches.
    if (watchers.size === 0) this.bySymbol.delete(symbol);
  }
}

const EMPTY: ReadonlySet<string> = new Set();
