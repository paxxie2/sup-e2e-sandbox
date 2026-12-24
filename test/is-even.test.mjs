import assert from 'node:assert/strict';
import test from 'node:test';
import { isEven } from '../src/is-even.mjs';

test('isEven returns true for even integers including zero and negative even integers', () => {
  assert.equal(isEven(0), true);
  assert.equal(isEven(-0), true);
  assert.equal(isEven(2), true);
  assert.equal(isEven(42), true);
  assert.equal(isEven(-2), true);
  assert.equal(isEven(-100), true);
  assert.equal(isEven(Number.MAX_SAFE_INTEGER - 1), true);
  assert.equal(isEven(Number.MIN_SAFE_INTEGER + 1), true);
});

test('isEven returns false for odd integers including negative odd integers', () => {
  assert.equal(isEven(1), false);
  assert.equal(isEven(3), false);
  assert.equal(isEven(99), false);
  assert.equal(isEven(-1), false);
  assert.equal(isEven(-3), false);
  assert.equal(isEven(Number.MAX_SAFE_INTEGER), false);
  assert.equal(isEven(Number.MIN_SAFE_INTEGER), false);
});

test('isEven returns false for floats, NaN, and Infinity', () => {
  assert.equal(isEven(0.5), false);
  assert.equal(isEven(2.5), false);
  assert.equal(isEven(-2.5), false);
  assert.equal(isEven(Number.NaN), false);
  assert.equal(isEven(Number.POSITIVE_INFINITY), false);
  assert.equal(isEven(Number.NEGATIVE_INFINITY), false);
});

test('isEven returns false for non-numeric inputs', () => {
  assert.equal(isEven('0'), false);
  assert.equal(isEven('2'), false);
  assert.equal(isEven(''), false);
  assert.equal(isEven(null), false);
  assert.equal(isEven(undefined), false);
  assert.equal(isEven(true), false);
  assert.equal(isEven(false), false);
  assert.equal(isEven({}), false);
  assert.equal(isEven([]), false);
  assert.equal(isEven([2]), false);
  assert.equal(isEven(2n), false);
  assert.equal(isEven(Symbol('2')), false);
});
