import assert from 'node:assert/strict';
import test from 'node:test';
import { add, countOutsideRange } from '../src/math.mjs';

test('excludes values equal to boundaries including degenerate interval', () => {
  assert.equal(countOutsideRange([1, 2, 3, 4], 1, 4), 0);
  assert.equal(countOutsideRange([0, 1, 4, 5], 1, 4), 2);
  assert.equal(countOutsideRange([1, 2, 2, 3], 2, 2), 2);
  assert.equal(countOutsideRange([-0, 0], 0, 0), 0);
});

test('counts duplicate elements individually', () => {
  assert.equal(countOutsideRange([0, 0, 1, 1, 2, 2, 5, 5, 5], 1, 2), 5);
});

test('handles negative numbers', () => {
  assert.equal(countOutsideRange([-10, -5, -3, -1, 0], -5, -1), 2);
});

test('handles floating-point numbers', () => {
  assert.equal(countOutsideRange([-1.5, -0.5, 0.25, 1.5, 1.500001], -0.5, 1.5), 2);
});

test('handles empty array with valid, reversed, and invalid bounds', () => {
  assert.equal(countOutsideRange([], 0, 10), 0);
  assert.equal(countOutsideRange([], -2.5, -2.5), 0);
  assert.throws(() => countOutsideRange([], 5, 1), RangeError);
  assert.throws(() => countOutsideRange([], NaN, 1), TypeError);
});

test('rejects sparse arrays with TypeError', () => {
  // eslint-disable-next-line no-sparse-arrays
  assert.throws(() => countOutsideRange([1, , 3], 0, 5), TypeError);
  assert.throws(() => countOutsideRange(new Array(2), 0, 5), TypeError);

  const deleted = [1, 2, 3];
  delete deleted[1];
  assert.throws(() => countOutsideRange(deleted, 0, 5), TypeError);

  const trailingHole = [1];
  trailingHole.length = 2;
  assert.throws(() => countOutsideRange(trailingHole, 0, 5), TypeError);
});

test('rejects non-array, non-number, and non-finite inputs with TypeError', () => {
  for (const invalidValues of [
    null,
    undefined,
    '123',
    { 0: 1, length: 1 },
    new Int32Array([1, 2]),
    new Set([1, 2]),
  ]) {
    assert.throws(() => countOutsideRange(invalidValues, 0, 5), TypeError);
  }

  for (const invalidBound of [NaN, Infinity, -Infinity, '1', null, undefined, 1n, new Number(1)]) {
    assert.throws(() => countOutsideRange([1, 2], invalidBound, 5), TypeError);
    assert.throws(() => countOutsideRange([1, 2], 0, invalidBound), TypeError);
  }

  for (const invalidElement of [NaN, Infinity, -Infinity, '2', null, undefined, 1n, new Number(1)]) {
    assert.throws(() => countOutsideRange([1, invalidElement, 3], 0, 5), TypeError);
  }
});

test('throws RangeError for reversed bounds and prioritizes TypeError over RangeError', () => {
  assert.throws(() => countOutsideRange([1, 2, 3], 5, 1), RangeError);
  assert.throws(() => countOutsideRange([-2, -1], -1, -2), RangeError);

  // eslint-disable-next-line no-sparse-arrays
  assert.throws(() => countOutsideRange([1, , 3], 5, 1), TypeError);
  assert.throws(() => countOutsideRange([1, NaN], 5, 1), TypeError);
  assert.throws(() => countOutsideRange('bad', 5, 1), TypeError);
  assert.throws(() => countOutsideRange([1], NaN, 1), TypeError);
  assert.throws(() => countOutsideRange([1], 5, Infinity), TypeError);
});

test('does not mutate input array', () => {
  const input = [0, 1, 2, 3, 4];
  const snapshot = [...input];
  assert.equal(countOutsideRange(input, 1, 3), 2);
  assert.deepEqual(input, snapshot);

  const frozen = Object.freeze([0, 1, 2, 3, 4]);
  assert.equal(countOutsideRange(frozen, 1, 3), 2);
});

test('preserves add export', () => {
  assert.equal(add(2, 3), 5);
});
