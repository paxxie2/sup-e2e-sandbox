export function divide(a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    throw new RangeError('Inputs must be finite numbers');
  }
  if (b === 0) {
    throw new RangeError('Division by zero is not allowed');
  }
  return a / b;
}
