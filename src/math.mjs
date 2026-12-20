export const add = (a, b) => a + b;

export function weightedAverage(values, weights) {
  if (!Array.isArray(values) || !Array.isArray(weights)) {
    throw new TypeError('values and weights must be arrays');
  }

  for (let i = 0; i < values.length; i += 1) {
    const value = values[i];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new TypeError('values must contain only finite numbers');
    }
  }

  for (let i = 0; i < weights.length; i += 1) {
    const weight = weights[i];
    if (typeof weight !== 'number' || !Number.isFinite(weight)) {
      throw new TypeError('weights must contain only finite numbers');
    }
  }

  if (values.length === 0 || weights.length === 0) {
    throw new RangeError('values and weights must be nonempty arrays');
  }

  if (values.length !== weights.length) {
    throw new RangeError('values and weights must have equal length');
  }

  let weightedSum = 0;
  let totalWeight = 0;

  for (let i = 0; i < values.length; i += 1) {
    const weight = weights[i];
    if (weight < 0) {
      throw new RangeError('weights must be nonnegative');
    }
    weightedSum += values[i] * weight;
    totalWeight += weight;
  }

  if (totalWeight === 0) {
    throw new RangeError('total weight must be positive');
  }

  return weightedSum / totalWeight;
}

