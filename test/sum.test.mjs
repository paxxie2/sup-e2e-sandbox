import assert from 'node:assert/strict';
import test from 'node:test';
import { sum } from '../src/math.mjs';

test('sum adds three-element arrays from left to right starting with 0', () => {
  assert.equal(sum([1, 2, 3]), 6);
  assert.equal(sum([-1, -2, -3]), -6);
  assert.equal(sum([-10, 4, 6]), 0);
  assert.equal(sum([0.1, 0.2, 0.3]), ((0 + 0.1) + 0.2) + 0.3);
  assert.equal(sum([1e16, 1, 1]), 1e16);
  assert.equal(sum([1, 1, 1e16]), 1e16 + 2);
});

test('sum returns the single element added to 0 for one-element arrays', () => {
  assert.equal(sum([42]), 42);
  assert.equal(sum([-3.5]), -3.5);
  assert.equal(Object.is(sum([0]), 0), true);
  assert.equal(Object.is(sum([-0]), 0), true);
});

test('sum returns +0 for an empty array', () => {
  const result = sum([]);
  assert.equal(result, 0);
  assert.equal(Object.is(result, 0), true);
});

test('sum handles repeated values, repeated calls, and does not mutate caller array', () => {
  assert.equal(sum([5, 5, 5]), 15);
  assert.equal(Object.is(sum([0, 0, 0]), 0), true);
  assert.equal(sum([-2.5, -2.5, -2.5]), -7.5);
  assert.equal(Object.is(sum([-0, -0, -0]), 0), true);

  const input = [1.5, -0.5, 2];
  assert.equal(sum(input), 3);
  assert.equal(sum(input), 3);
  assert.deepEqual(input, [1.5, -0.5, 2]);
});

test('sum handles extreme finite values and large arrays in left-to-right order', () => {
  assert.equal(sum([Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER]), 0);
  assert.equal(sum([Number.MIN_SAFE_INTEGER]), Number.MIN_SAFE_INTEGER);
  assert.equal(sum([Number.MIN_VALUE, Number.MIN_VALUE]), 2 * Number.MIN_VALUE);

  assert.equal(sum([Number.MAX_VALUE, Number.MAX_VALUE]), Infinity);
  assert.equal(sum([-Number.MAX_VALUE, -Number.MAX_VALUE]), -Infinity);
  assert.equal(sum([Number.MAX_VALUE, Number.MAX_VALUE, -Number.MAX_VALUE]), Infinity);
  assert.equal(sum([-Number.MAX_VALUE, Number.MAX_VALUE, Number.MAX_VALUE]), Number.MAX_VALUE);

  const large = Array.from({ length: 100_000 }, () => 1);
  assert.equal(sum(large), 100_000);
});
