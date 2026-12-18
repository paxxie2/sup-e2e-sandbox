import assert from 'node:assert/strict';
import test from 'node:test';
import { percentageChange } from '../src/math.mjs';

test('percentageChange calculates increase', () => {
  assert.equal(percentageChange(100, 125), 25);
});

test('percentageChange calculates decrease', () => {
  assert.equal(percentageChange(100, 75), -25);
});

test('percentageChange returns 0 for no change', () => {
  assert.equal(percentageChange(42, 42), 0);
});

test('percentageChange preserves fractional results without rounding', () => {
  assert.equal(percentageChange(8, 9), 12.5);
  assert.equal(percentageChange(3, 4), ((4 - 3) / 3) * 100);
});

test('percentageChange handles negative starting values', () => {
  assert.equal(percentageChange(-100, -50), 50);
  assert.equal(percentageChange(-100, -150), -50);
  assert.equal(percentageChange(-50, 50), 200);
});

test('percentageChange throws RangeError when previous is zero', () => {
  assert.throws(() => percentageChange(0, 10), RangeError);
  assert.throws(() => percentageChange(-0, 10), RangeError);
  assert.throws(() => percentageChange(0, 0), RangeError);
});

test('percentageChange rejects non-finite numeric inputs', () => {
  assert.throws(() => percentageChange(Number.NaN, 10), TypeError);
  assert.throws(() => percentageChange(10, Number.POSITIVE_INFINITY), TypeError);
  assert.throws(() => percentageChange(Number.NEGATIVE_INFINITY, 10), TypeError);
  assert.throws(() => percentageChange('10', 20), TypeError);
});
