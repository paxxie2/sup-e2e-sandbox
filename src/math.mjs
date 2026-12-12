export const add = (a, b) => a + b;

export const countOutsideRange = (values, min, max) => {
  if (!Array.isArray(values)) {
    throw new TypeError('values must be a dense array of finite numbers');
  }
  if (typeof min !== 'number' || !Number.isFinite(min)) {
    throw new TypeError('min must be a finite number');
  }
  if (typeof max !== 'number' || !Number.isFinite(max)) {
    throw new TypeError('max must be a finite number');
  }

  let count = 0;
  for (let i = 0; i < values.length; i += 1) {
    if (!Object.hasOwn(values, i)) {
      throw new TypeError('values must be a dense array without sparse holes');
    }
    const value = values[i];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new TypeError('values must contain only finite numbers');
    }
    if (value < min || value > max) {
      count += 1;
    }
  }

  if (min > max) {
    throw new RangeError('min must be less than or equal to max');
  }

  return count;
};
