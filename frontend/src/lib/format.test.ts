import {
  formatChange,
  formatChangePct,
  formatPrice,
  formatQuantity,
  formatTurnover,
  formatVolume,
  PLACEHOLDER,
} from './format';

describe('format', () => {
  it('formats prices as in the design', () => {
    expect(formatPrice(1425.6)).toBe('₹ 1,425.60');
    expect(formatPrice(812.4)).toBe('₹ 812.40');
    expect(formatPrice(3480)).toBe('₹ 3,480.00');
  });

  it('formats percentage change with an explicit sign', () => {
    expect(formatChangePct(2.35)).toBe('+2.35%');
    expect(formatChangePct(-0.72)).toBe('-0.72%');
    expect(formatChangePct(0)).toBe('0.00%');
  });

  it('formats absolute change with an explicit sign', () => {
    expect(formatChange(32.75)).toBe('+32.75');
    expect(formatChange(-13.7)).toBe('-13.70');
  });

  it('abbreviates volume', () => {
    expect(formatVolume(12_500_000)).toBe('12.5M');
    expect(formatVolume(8_700_000)).toBe('8.7M');
    expect(formatVolume(950_200)).toBe('950.2K');
    expect(formatVolume(850)).toBe('850');
    expect(formatVolume(2_340_000_000)).toBe('2.3B');
  });

  it('formats quantities and turnover', () => {
    expect(formatQuantity(2620)).toBe('2,620');
    expect(formatTurnover(17_751_551_163)).toBe('₹ 1,775.16 Cr');
  });

  it('shows a placeholder until a value arrives', () => {
    expect(formatPrice(undefined)).toBe(PLACEHOLDER);
    expect(formatChangePct(undefined)).toBe(PLACEHOLDER);
    expect(formatVolume(undefined)).toBe(PLACEHOLDER);
  });
});
