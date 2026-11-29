import { SubscriptionRegistry } from './subscription-registry.js';

describe('SubscriptionRegistry', () => {
  let registry: SubscriptionRegistry<string>;

  beforeEach(() => {
    registry = new SubscriptionRegistry<string>();
  });

  it('reports only newly added symbols', () => {
    expect(registry.subscribe('alice', ['TCS', 'INFY'])).toEqual(['TCS', 'INFY']);
    expect(registry.subscribe('alice', ['INFY', 'ITC'])).toEqual(['ITC']);
    expect([...registry.symbolsOf('alice')]).toEqual(['TCS', 'INFY', 'ITC']);
    expect(registry.subscriptionCount).toBe(3);
  });

  it('keeps each client’s selection independent', () => {
    registry.subscribe('alice', ['TCS', 'INFY']);
    registry.subscribe('bob', ['INFY', 'SBIN']);

    registry.unsubscribe('alice', ['INFY']);

    expect([...registry.symbolsOf('alice')]).toEqual(['TCS']);
    expect([...registry.symbolsOf('bob')]).toEqual(['INFY', 'SBIN']);
    expect([...(registry.subscribersOf('INFY') ?? [])]).toEqual(['bob']);
  });

  it('answers "who watches this symbol?" for fan-out', () => {
    registry.subscribe('alice', ['TCS']);
    registry.subscribe('bob', ['TCS']);
    registry.subscribe('carol', ['ITC']);

    expect([...(registry.subscribersOf('TCS') ?? [])].sort()).toEqual(['alice', 'bob']);
    expect(registry.subscribersOf('WIPRO')).toBeUndefined();
  });

  it('ignores unsubscribing from something that was never subscribed', () => {
    registry.subscribe('alice', ['TCS']);
    expect(registry.unsubscribe('alice', ['ITC'])).toEqual([]);
    expect(registry.unsubscribe('nobody', ['TCS'])).toEqual([]);
    expect(registry.subscriptionCount).toBe(1);
  });

  it('removes every trace of a client on disconnect', () => {
    registry.subscribe('alice', ['TCS', 'INFY']);
    registry.subscribe('bob', ['TCS']);

    registry.removeClient('alice');

    expect(registry.clientCount).toBe(1);
    expect(registry.subscriptionCount).toBe(1);
    expect(registry.subscribersOf('INFY')).toBeUndefined();
    expect(registry.activeSymbolCount).toBe(1);
    expect(registry.symbolsOf('alice').size).toBe(0);
  });
});
