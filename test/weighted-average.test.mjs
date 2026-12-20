import assert from 'node:assert/strict';
import test from 'node:test';
import { add, weightedAverage } from '../src/math.mjs';

test('preserves add export', () => {
  assert.equal(add(2, 3), 5);
});

test('computes unrounded fractional result for unequal weights', () => {
  const result = weightedAverage([10, 20], [1, 2]);
  assert.equal(result, 50 / 3);

  const multiResult = weightedAverage([1, 2, 5], [1, 2, 4]);
  assert.equal(multiResult, 25 / 7);
});

test('handles zero weights alongside positive weights', () => {
  assert.equal(weightedAverage([100, 10, 20], [0, 1, 3]), 17.5);
  assert.equal(weightedAverage([42, 999], [5, 0]), 42);
});

test('handles negative, zero, mixed-sign, and single-element values', () => {
  assert.equal(weightedAverage([-5], [2]), -5);
  assert.equal(weightedAverage([0], [3]), 0);
  assert.equal(weightedAverage([-10, -20], [1, 3]), -17.5);
  assert.equal(weightedAverage([-4, 10], [3, 1]), -0.5);
  assert.equal(weightedAverage([-10, 0, 20], [2, 5, 1]), 0);
});

test('does not mutate input arrays', () => {
  const values = [10, -5, 25];
  const weights = [2, 0, 3];
  const valuesCopy = [...values];
  const weightsCopy = [...weights];

  const result = weightedAverage(values, weights);

  assert.equal(result, 95 / 5);
  assert.deepStrictEqual(values, valuesCopy);
  assert.deepStrictEqual(weights, weightsCopy);
});

test('throws TypeError for non-array inputs', () => {
  const nonArrays = [null, undefined, 42, '123', { 0: 1, length: 1 }, new Float64Array([1])];

  for (const invalid of nonArrays) {
    assert.throws(() => weightedAverage(invalid, [1]), TypeError);
    assert.throws(() => weightedAverage([1], invalid), TypeError);
  }
});

test('throws TypeError for non-number elements', () => {
  const invalidElements = ['1', null, undefined, true, {}, [], 1n];

  for (const invalid of invalidElements) {
    assert.throws(() => weightedAverage([invalid, 2], [1, 2]), TypeError);
    assert.throws(() => weightedAverage([1, 2], [1, invalid]), TypeError);
  }

  // Sparse array holes evaluate to undefined and must throw TypeError
  const sparse = [1, , 3]; // eslint-disable-line no-sparse-arrays
  assert.throws(() => weightedAverage(sparse, [1, 1, 1]), TypeError);
  assert.throws(() => weightedAverage([1, 2, 3], sparse), TypeError);
});

test('throws TypeError for non-finite number elements', () => {
  for (const nonFinite of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.throws(() => weightedAverage([nonFinite, 1], [1, 1]), TypeError);
    assert.throws(() => weightedAverage([1, 2], [1, nonFinite]), TypeError);
  }
});

test('enforces TypeError precedence over RangeError on mixed violations', () => {
  assert.throws(() => weightedAverage('not-an-array', []), TypeError);
  assert.throws(() => weightedAverage([], null), TypeError);
  assert.throws(() => weightedAverage([1, '2'], [1]), TypeError);
  assert.throws(() => weightedAverage([1], [1, Number.NaN]), TypeError);
  assert.throws(() => weightedAverage([Number.POSITIVE_INFINITY], [-1]), TypeError);
  assert.throws(() => weightedAverage([1, Number.NEGATIVE_INFINITY], [0, 0]), TypeError);
  assert.throws(() => weightedAverage([1, 2], [-1, 'bad']), TypeError);
});

test('throws RangeError for empty arrays', () => {
  assert.throws(() => weightedAverage([], []), RangeError);
  assert.throws(() => weightedAverage([], [1]), RangeError);
  assert.throws(() => weightedAverage([1], []), RangeError);
});

test('throws RangeError for unequal array lengths', () => {
  assert.throws(() => weightedAverage([1, 2], [1]), RangeError);
  assert.throws(() => weightedAverage([1], [1, 2]), RangeError);
});

test('throws RangeError for negative weights', () => {
  assert.throws(() => weightedAverage([1, 2], [-1, 2]), RangeError);
  assert.throws(() => weightedAverage([1, 2], [1, -0.001]), RangeError);
  assert.throws(() => weightedAverage([1], [-5]), RangeError);
});

test('throws RangeError for all-zero weights', () => {
  assert.throws(() => weightedAverage([1], [0]), RangeError);
  assert.throws(() => weightedAverage([1, 2, 3], [0, 0, 0]), RangeError);
  assert.throws(() => weightedAverage([-5, 5], [-0, 0]), RangeError);
});
