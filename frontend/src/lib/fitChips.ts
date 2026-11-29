/**
 * How many chips fit in a row of the given width?
 *
 * If not all of them fit, room is kept for the "+N" chip that stands in
 * for the hidden ones. Pure function: easy to reason about and to test.
 *
 * @param chipWidths  width of every chip, in order
 * @param moreWidth   width of the "+N" chip
 * @param available   width of the row
 * @param gap         space between chips
 */
export function countFittingChips(
  chipWidths: readonly number[],
  moreWidth: number,
  available: number,
  gap: number,
): number {
  let used = 0;
  for (let i = 0; i < chipWidths.length; i++) {
    const next = used + (i > 0 ? gap : 0) + chipWidths[i];
    const isLast = i === chipWidths.length - 1;
    const reserved = isLast ? 0 : gap + moreWidth;
    if (next + reserved > available) return i;
    used = next;
  }
  return chipWidths.length;
}
