/**
 * Turning numbers into the text the table shows.
 *
 * `Intl.NumberFormat` objects are expensive to create and cheap to reuse, so
 * each one is built once here instead of inside a component that renders
 * many times a second.
 */

/** Shown while a value has not arrived yet. */
export const PLACEHOLDER = '—';

const priceFormat = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const integerFormat = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

const compactFormat = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const timeFormat = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
});

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: '2-digit',
  year: 'numeric',
});

/** 1425.6 -> "₹ 1,425.60" */
export function formatPrice(value: number | undefined): string {
  if (value === undefined) return PLACEHOLDER;
  return `₹ ${priceFormat.format(value)}`;
}

/** 2.35 -> "+2.35%", -0.72 -> "-0.72%" */
export function formatChangePct(value: number | undefined): string {
  if (value === undefined) return PLACEHOLDER;
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${sign}${priceFormat.format(Math.abs(value))}%`;
}

/** 32.75 -> "+32.75", -13.7 -> "-13.70" */
export function formatChange(value: number | undefined): string {
  if (value === undefined) return PLACEHOLDER;
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${sign}${priceFormat.format(Math.abs(value))}`;
}

/** 12_500_000 -> "12.5M", 950_200 -> "950.2K", 850 -> "850" */
export function formatVolume(value: number | undefined): string {
  if (value === undefined) return PLACEHOLDER;
  if (value >= 1_000_000_000) return `${compactFormat.format(value / 1_000_000_000)}B`;
  if (value >= 1_000_000) return `${compactFormat.format(value / 1_000_000)}M`;
  if (value >= 1_000) return `${compactFormat.format(value / 1_000)}K`;
  return integerFormat.format(value);
}

/** 2620 -> "2,620" */
export function formatQuantity(value: number | undefined): string {
  if (value === undefined) return PLACEHOLDER;
  return integerFormat.format(value);
}

/** Rupees to crores: 17_751_551_163 -> "₹ 1,775.16 Cr" */
export function formatTurnover(value: number | undefined): string {
  if (value === undefined) return PLACEHOLDER;
  return `₹ ${priceFormat.format(value / 10_000_000)} Cr`;
}

/** Epoch milliseconds -> "02:30:45 PM" */
export function formatTime(value: number | undefined): string {
  if (value === undefined) return PLACEHOLDER;
  return timeFormat.format(value);
}

/** Epoch milliseconds -> "Nov 17, 2025" */
export function formatDate(value: number): string {
  return dateFormat.format(value);
}
