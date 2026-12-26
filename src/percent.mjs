export function percent(part, whole) {
  if (!Number.isFinite(part) || !Number.isFinite(whole)) {
    throw new TypeError('percent needs two finite numbers');
  }
  if (whole === 0) {
    return 0;
  }
  return Math.round((part / whole) * 100);
}
