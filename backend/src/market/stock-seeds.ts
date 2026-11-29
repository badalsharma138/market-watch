/**
 * Starting values for the simulated market.
 *
 * The first nine entries reproduce the reference design exactly, so the
 * first frame the browser paints matches the mock-up. Everything is
 * simulated: none of these numbers is real market data.
 */
export interface StockSeed {
  symbol: string;
  company: string;
  /** Last traded price at start-up. */
  ltp: number;
  /** Change against the previous close at start-up, in percent. */
  changePct: number;
  dayHigh?: number;
  dayLow?: number;
  volume?: number;
  high52w?: number;
  low52w?: number;
}

// prettier-ignore
export const STOCK_SEEDS: readonly StockSeed[] = [
  // --- values taken from the reference design -------------------------
  { symbol: 'RELIANCE', company: 'Reliance Industries', ltp: 1425.6, changePct: 2.35, dayHigh: 1430.0, dayLow: 1398.2, volume: 12_500_000, high52w: 1620.0, low52w: 1210.3 },
  { symbol: 'TCS', company: 'Tata Consultancy Services', ltp: 3467.8, changePct: 1.21, dayHigh: 3480.0, dayLow: 3420.5, volume: 8_700_000, high52w: 3950.0, low52w: 2850.1 },
  { symbol: 'HDFCBANK', company: 'HDFC Bank', ltp: 1892.25, changePct: -0.72, dayHigh: 1905.0, dayLow: 1880.3, volume: 10_100_000, high52w: 2000.0, low52w: 1580.2 },
  { symbol: 'INFY', company: 'Infosys', ltp: 1523.1, changePct: 0.88, dayHigh: 1530.0, dayLow: 1505.2, volume: 7_300_000, high52w: 1780.0, low52w: 1320.4 },
  { symbol: 'ICICIBANK', company: 'ICICI Bank', ltp: 1305.75, changePct: -0.15, dayHigh: 1314.2, dayLow: 1298.0, volume: 6_200_000, high52w: 1520.5, low52w: 1180.25 },
  { symbol: 'SBIN', company: 'State Bank of India', ltp: 812.4, changePct: 1.47, dayHigh: 816.6, dayLow: 799.75, volume: 9_800_000, high52w: 950.0, low52w: 680.2 },
  { symbol: 'BHARTIARTL', company: 'Bharti Airtel', ltp: 1732.2, changePct: -0.33, dayHigh: 1739.0, dayLow: 1720.1, volume: 5_500_000, high52w: 1980.0, low52w: 1420.3 },
  { symbol: 'ITC', company: 'ITC Limited', ltp: 412.15, changePct: 0.56, dayHigh: 414.0, dayLow: 408.2, volume: 4_100_000, high52w: 460.0, low52w: 360.25 },
  { symbol: 'KOTAKBANK', company: 'Kotak Mahindra Bank', ltp: 2028.7, changePct: -1.12, dayHigh: 2046.3, dayLow: 2015.4, volume: 3_900_000, high52w: 2380.0, low52w: 1720.1 },
  // --- additional large caps (illustrative prices) ---------------------
  { symbol: 'LT', company: 'Larsen & Toubro', ltp: 3642.5, changePct: 0.42 },
  { symbol: 'AXISBANK', company: 'Axis Bank', ltp: 1164.3, changePct: -0.64 },
  { symbol: 'HINDUNILVR', company: 'Hindustan Unilever', ltp: 2418.9, changePct: 0.27 },
  { symbol: 'BAJFINANCE', company: 'Bajaj Finance', ltp: 7215.0, changePct: 1.05 },
  { symbol: 'MARUTI', company: 'Maruti Suzuki India', ltp: 12480.0, changePct: -0.38 },
  { symbol: 'ASIANPAINT', company: 'Asian Paints', ltp: 2356.4, changePct: -0.91 },
  { symbol: 'SUNPHARMA', company: 'Sun Pharmaceutical', ltp: 1688.2, changePct: 0.73 },
  { symbol: 'TITAN', company: 'Titan Company', ltp: 3512.6, changePct: 0.19 },
  { symbol: 'WIPRO', company: 'Wipro', ltp: 262.35, changePct: -0.44 },
  { symbol: 'HCLTECH', company: 'HCL Technologies', ltp: 1594.8, changePct: 0.96 },
  { symbol: 'ULTRACEMCO', company: 'UltraTech Cement', ltp: 11820.0, changePct: 0.31 },
  { symbol: 'NTPC', company: 'NTPC', ltp: 338.9, changePct: -0.22 },
  { symbol: 'POWERGRID', company: 'Power Grid Corporation', ltp: 291.45, changePct: 0.48 },
  { symbol: 'ONGC', company: 'Oil & Natural Gas Corporation', ltp: 246.7, changePct: -0.85 },
  { symbol: 'TATAMOTORS', company: 'Tata Motors', ltp: 708.55, changePct: 1.62 },
  { symbol: 'TATASTEEL', company: 'Tata Steel', ltp: 158.3, changePct: -1.34 },
  { symbol: 'ADANIENT', company: 'Adani Enterprises', ltp: 2412.0, changePct: 2.08 },
  { symbol: 'ADANIPORTS', company: 'Adani Ports & SEZ', ltp: 1386.75, changePct: 0.66 },
  { symbol: 'JSWSTEEL', company: 'JSW Steel', ltp: 1024.6, changePct: -0.57 },
  { symbol: 'NESTLEIND', company: 'Nestle India', ltp: 2284.1, changePct: 0.12 },
  { symbol: 'M&M', company: 'Mahindra & Mahindra', ltp: 3098.4, changePct: 1.18 },
  { symbol: 'TECHM', company: 'Tech Mahindra', ltp: 1512.25, changePct: -0.29 },
  { symbol: 'COALINDIA', company: 'Coal India', ltp: 394.6, changePct: 0.37 },
  { symbol: 'BAJAJFINSV', company: 'Bajaj Finserv', ltp: 1986.3, changePct: -0.76 },
  { symbol: 'DRREDDY', company: "Dr. Reddy's Laboratories", ltp: 1248.9, changePct: 0.54 },
  { symbol: 'CIPLA', company: 'Cipla', ltp: 1502.7, changePct: -0.18 },
  { symbol: 'GRASIM', company: 'Grasim Industries', ltp: 2764.0, changePct: 0.83 },
  { symbol: 'HEROMOTOCO', company: 'Hero MotoCorp', ltp: 4318.5, changePct: -1.02 },
  { symbol: 'EICHERMOT', company: 'Eicher Motors', ltp: 5486.0, changePct: 0.45 },
  { symbol: 'BRITANNIA', company: 'Britannia Industries', ltp: 5642.3, changePct: 0.09 },
  { symbol: 'DIVISLAB', company: "Divi's Laboratories", ltp: 6124.8, changePct: -0.61 },
  { symbol: 'APOLLOHOSP', company: 'Apollo Hospitals', ltp: 7284.0, changePct: 1.36 },
  { symbol: 'INDUSINDBK', company: 'IndusInd Bank', ltp: 824.15, changePct: -1.48 },
  { symbol: 'HINDALCO', company: 'Hindalco Industries', ltp: 692.4, changePct: 0.71 },
  { symbol: 'BPCL', company: 'Bharat Petroleum', ltp: 318.25, changePct: -0.4 },
  { symbol: 'SBILIFE', company: 'SBI Life Insurance', ltp: 1786.6, changePct: 0.24 },
  { symbol: 'HDFCLIFE', company: 'HDFC Life Insurance', ltp: 742.9, changePct: -0.53 },
  { symbol: 'TATACONSUM', company: 'Tata Consumer Products', ltp: 1098.35, changePct: 0.62 },
  { symbol: 'BAJAJ-AUTO', company: 'Bajaj Auto', ltp: 8642.0, changePct: -0.27 },
  { symbol: 'LTIM', company: 'LTIMindtree', ltp: 5318.4, changePct: 1.09 },
  { symbol: 'SHRIRAMFIN', company: 'Shriram Finance', ltp: 648.7, changePct: -0.95 },
];
