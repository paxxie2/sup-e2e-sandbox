export const add = (a, b) => a + b;

export function median(values) {
  if (values.length === 0) {
    throw new RangeError('Cannot compute median of an empty array');
  }

  const sorted = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const mid = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }

  const low = sorted[mid - 1];
  const high = sorted[mid];
  const sum = low + high;
  return Number.isFinite(sum) ? sum / 2 : low / 2 + high / 2;
}
