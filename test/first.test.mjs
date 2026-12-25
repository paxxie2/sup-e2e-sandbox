import assert from 'node:assert/strict';
import test from 'node:test';
import { first } from '../src/first.mjs';

test('first returns the element at index 0 for an array with two elements', () => {
  assert.equal(first([10, 20]), 10);
  assert.equal(first(['alpha', 'beta']), 'alpha');
  const head = { id: 1 };
  const tail = { id: 2 };
  assert.equal(first([head, tail]), head);
});

test('first returns the element at index 0 for an array with one element', () => {
  assert.equal(first(['only']), 'only');
  assert.equal(first([42]), 42);
  const nested = [1, 2];
  assert.equal(first([nested]), nested);
});

test('first returns undefined for an empty array', () => {
  assert.equal(first([]), undefined);
});

test('first preserves falsy, special, and sparse index-0 values', () => {
  assert.equal(first([undefined, 1]), undefined);
  assert.equal(first([null, 1]), null);
  assert.equal(first([false, true]), false);
  assert.equal(first([0, 1]), 0);
  assert.equal(Object.is(first([-0, 1]), -0), true);
  assert.equal(first(['', 'non-empty']), '');
  assert.equal(Number.isNaN(first([Number.NaN, 1])), true);
  assert.equal(first(new Array(2)), undefined);
  // eslint-disable-next-line no-sparse-arrays
  assert.equal(first([, 'b']), undefined);
});

test('first handles repeated elements and repeated calls without mutating input', () => {
  const values = [7, 7, 7];
  assert.equal(first(values), 7);
  assert.equal(first(values), 7);
  assert.deepEqual(values, [7, 7, 7]);
});

test('first handles large arrays and extreme numeric values', () => {
  const large = new Array(100_000);
  large[0] = 'start';
  large[99_999] = 'end';
  assert.equal(first(large), 'start');

  assert.equal(first([Number.MAX_SAFE_INTEGER, 0]), Number.MAX_SAFE_INTEGER);
  assert.equal(first([Number.MIN_SAFE_INTEGER, 0]), Number.MIN_SAFE_INTEGER);
  assert.equal(first([Infinity, -Infinity]), Infinity);
  assert.equal(first([-Infinity, Infinity]), -Infinity);
});

test('first passes through non-array inputs using native index-0 access without custom checks', () => {
  assert.equal(first({ 0: 'x', length: 1 }), 'x');
  assert.equal(first('ab'), 'a');
  assert.equal(first(42), undefined);
  assert.throws(() => first(null), TypeError);
  assert.throws(() => first(undefined), TypeError);
});
