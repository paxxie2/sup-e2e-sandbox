export const add = (a, b) => a + b;

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function countInRange(values, min, max) {
  if (!Array.isArray(values)) {
    throw new TypeError('values must be a dense array of finite numbers');
  }
  if (!isFiniteNumber(min) || !isFiniteNumber(max)) {
    throw new TypeError('min and max must be finite numbers');
  }

  let count = 0;
  for (let i = 0; i < values.length; i += 1) {
    if (!Object.hasOwn(values, i)) {
      throw new TypeError(`values must be a dense array (hole at index ${i})`);
    }
    const value = values[i];
    if (!isFiniteNumber(value)) {
      throw new TypeError(`values[${i}] must be a finite number`);
    }
    if (value >= min && value <= max) {
      count += 1;
    }
  }

  if (min > max) {
    throw new RangeError('min must be less than or equal to max');
  }

  return count;
}
