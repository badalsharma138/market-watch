import { WS_URL } from '../config';
import { MarketClient } from './marketClient';
import { QuoteStore } from './quoteStore';

/**
 * The single store and connection used by the whole app. They are created
 * once, when this module is first imported, and live for as long as the page.
 */
export const quoteStore = new QuoteStore();
export const marketClient = new MarketClient(WS_URL, quoteStore);
