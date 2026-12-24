export const add = (a, b) => a + b;

export function average(values) {
  if (values.length === 0) {
    throw new RangeError('values must not be empty');
  }
  const sum = values.reduce((acc, value) => acc + value, 0);
  return sum / values.length;
}
