import assert from 'node:assert/strict';
import test from 'node:test';
import { median } from '../src/math.mjs';

test('median returns the middle value for odd-length arrays', () => {
  assert.equal(median([42]), 42);
  assert.equal(median([10, 2, 30]), 10);
  assert.equal(median([100, -5, 0, 2.5, -10.5]), 0);
  assert.equal(median([10, 9, 100, 2, 1]), 9);
});

test('median returns the mean of the two middle values for even-length arrays', () => {
  assert.equal(median([1, 3]), 2);
  assert.equal(median([10, 2, 30, 4]), 7);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.equal(median([-4, -1, 2, 5]), 0.5);
  assert.equal(median([-0, -0]), -0);
});

test('median avoids double rounding on unequal same-sign values', () => {
  assert.equal(median([1, 1e16]), 5000000000000000);
  assert.equal(median([-1e16, -1]), -5000000000000000);
});

test('median handles extreme finite values without overflow or precision loss', () => {
  assert.equal(median([Number.MAX_VALUE, Number.MAX_VALUE]), Number.MAX_VALUE);
  assert.equal(median([-Number.MAX_VALUE, -Number.MAX_VALUE]), -Number.MAX_VALUE);
  assert.equal(median([Number.MAX_VALUE * 0.75, Number.MAX_VALUE]), Number.MAX_VALUE * 0.875);
  assert.equal(median([-Number.MAX_VALUE, Number.MAX_VALUE]), 0);
  assert.equal(median([Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]), Number.MAX_SAFE_INTEGER);
  assert.equal(median([Number.MIN_VALUE, Number.MIN_VALUE]), Number.MIN_VALUE);
});

test('median throws RangeError on empty array', () => {
  assert.throws(() => median([]), RangeError);
});

test('median does not mutate the caller array', () => {
  const input = [10, -2, 5, 1];
  assert.equal(median(input), 3);
  assert.deepEqual(input, [10, -2, 5, 1]);
});
