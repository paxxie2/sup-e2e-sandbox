export const add = (a, b) => a + b;

export const percentageChange = (previous, current) => {
  if (!Number.isFinite(previous) || !Number.isFinite(current)) {
    throw new TypeError('previous and current must be finite numbers');
  }
  if (previous === 0) {
    throw new RangeError('previous must not be zero');
  }
  return ((current - previous) / Math.abs(previous)) * 100;
};
