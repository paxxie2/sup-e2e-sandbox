import assert from 'node:assert/strict';
import test from 'node:test';
import { add, countInRange } from '../src/math.mjs';

test('preserves add export', () => {
  assert.equal(add(2, 3), 5);
});

test('counts values equal to boundaries and single-point bounds', () => {
  assert.equal(countInRange([0, 1, 2, 5, 6], 1, 5), 3);
  assert.equal(countInRange([3, 2, 3, 4], 3, 3), 2);
  assert.equal(countInRange([-0, 0, 1], 0, 0), 2);
});

test('counts duplicate values individually inside range and ignores duplicates outside', () => {
  assert.equal(countInRange([1, 2, 2, 2, 3, 3, 5, 5], 2, 3), 5);
});

test('handles negative numbers and negative bounds', () => {
  assert.equal(countInRange([-10, -5, -3, -1, 0, 2], -5, -1), 3);
  assert.equal(countInRange([-10, -5, -1, 0, 2], -5, 0), 3);
});

test('handles decimal and floating-point values and bounds', () => {
  assert.equal(countInRange([0.1, 0.2, 0.25, 0.3, 1.5], 0.2, 0.3), 3);
  assert.equal(countInRange([-1.5, -0.5, 0.5, 1.5], -0.5, 0.5), 2);
});

test('returns 0 for empty array with valid bounds', () => {
  assert.equal(countInRange([], 0, 10), 0);
  assert.equal(countInRange([], -5, -5), 0);
});

test('throws TypeError for sparse arrays', () => {
  const deleted = [1, 2, 3];
  delete deleted[1];

  // eslint-disable-next-line no-sparse-arrays
  assert.throws(() => countInRange([1, , 3], 0, 5), TypeError);
  assert.throws(() => countInRange(new Array(2), 0, 5), TypeError);
  // eslint-disable-next-line no-sparse-arrays
  assert.throws(() => countInRange([1, 2, ,], 0, 5), TypeError);
  assert.throws(() => countInRange(deleted, 0, 5), TypeError);
});

test('throws TypeError for non-finite numbers and invalid types', () => {
  for (const badNum of [NaN, Infinity, -Infinity]) {
    assert.throws(() => countInRange([1, badNum, 2], 0, 5), TypeError);
    assert.throws(() => countInRange([1, 2], badNum, 5), TypeError);
    assert.throws(() => countInRange([1, 2], 0, badNum), TypeError);
  }

  for (const badValues of [null, undefined, '123', { 0: 1, length: 1 }, new Float64Array([1, 2])]) {
    assert.throws(() => countInRange(badValues, 0, 5), TypeError);
  }

  for (const badVal of ['2', null, undefined, true, 1n, {}]) {
    assert.throws(() => countInRange([1, badVal], 0, 5), TypeError);
    assert.throws(() => countInRange([1, 2], badVal, 5), TypeError);
    assert.throws(() => countInRange([1, 2], 0, badVal), TypeError);
  }
});

test('throws RangeError for reversed bounds after type and finiteness checks', () => {
  assert.throws(() => countInRange([1, 2, 3], 5, 1), RangeError);
  assert.throws(() => countInRange([], 2, 1), RangeError);

  // TypeError takes precedence over RangeError when types/density/finiteness fail
  assert.throws(() => countInRange([1, NaN], 5, 1), TypeError);
  // eslint-disable-next-line no-sparse-arrays
  assert.throws(() => countInRange([1, , 3], 5, 1), TypeError);
  assert.throws(() => countInRange([1, '2'], 5, 1), TypeError);
  assert.throws(() => countInRange('bad', 5, 1), TypeError);
  assert.throws(() => countInRange([1, 2], Infinity, 1), TypeError);
});

test('does not mutate input array', () => {
  const values = [3, 1, 2, 2, 5];
  const snapshot = [...values];
  assert.equal(countInRange(values, 2, 3), 3);
  assert.deepEqual(values, snapshot);

  const frozen = Object.freeze([3, 1, 2, 2]);
  assert.equal(countInRange(frozen, 2, 3), 3);
});
