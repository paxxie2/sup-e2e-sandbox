import assert from 'node:assert/strict';
import test from 'node:test';
import * as percentModule from '../src/percent.mjs';
import { percent } from '../src/percent.mjs';

const isPercentTypeError = (err) =>
  err instanceof TypeError && err.message === 'percent needs two finite numbers';

test('exports only the percent(part, whole) function', () => {
  assert.deepEqual(Object.keys(percentModule), ['percent']);
  assert.equal(typeof percent, 'function');
  assert.equal(percent.length, 2);
});

test('computes rounded percentages for ordinary, negative, fractional, and tie inputs', () => {
  const cases = [
    [1, 4, 25], [1, 3, 33], [2, 3, 67], [5, 5, 100], [3, 2, 150], [0, 5, 0], [0.1, 0.2, 50],
    [-1, 4, -25], [1, -4, -25], [-1, -4, 25], [-1, 3, -33], [-2, 3, -67],
    [1, 200, 1], [3, 200, 2], [-1, 200, -0], [-3, 200, -1],
    [-1, 1000, -0], [0, -5, -0], [-0, 5, -0],
  ];
  for (const [part, whole, expected] of cases) {
    const actual = percent(part, whole);
    assert.equal(actual, expected);
    assert.equal(Object.is(actual, expected), true);
  }
  assert.equal(percent(1, 4), 25);
  assert.equal(percent(1, 4), 25);
  assert.equal(percent(1, 4, Number.NaN), 25);
});

test('returns +0 when whole is 0 or -0 for any finite part', () => {
  const parts = [0, -0, 5, -5, 0.5, Number.MAX_VALUE, -Number.MAX_VALUE, Number.MIN_VALUE];
  for (const part of parts) {
    assert.equal(Object.is(percent(part, 0), 0), true);
    assert.equal(Object.is(percent(part, -0), 0), true);
  }
});

test('handles extreme finite values consistently with Math.round((part / whole) * 100)', () => {
  assert.equal(percent(Number.MAX_VALUE, Number.MAX_VALUE), 100);
  assert.equal(percent(-Number.MAX_VALUE, Number.MAX_VALUE), -100);
  assert.equal(percent(Number.MIN_VALUE, Number.MIN_VALUE), 100);
  assert.equal(percent(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER), 100);
  assert.equal(Object.is(percent(Number.MIN_VALUE, Number.MAX_VALUE), 0), true);
  assert.equal(Object.is(percent(-Number.MIN_VALUE, Number.MAX_VALUE), -0), true);
  assert.equal(percent(Number.MAX_VALUE, Number.MIN_VALUE), Infinity);
  assert.equal(percent(-Number.MAX_VALUE, Number.MIN_VALUE), -Infinity);
  assert.equal(percent(Number.MAX_VALUE, 10), Infinity);
});

test('throws TypeError for non-finite, non-number, or missing inputs', () => {
  assert.throws(() => percent(), isPercentTypeError);
  assert.throws(() => percent(1), isPercentTypeError);
  const invalid = [
    Number.NaN, Infinity, -Infinity, undefined, null, '10', '', true, false,
    10n, Symbol('1'), {}, [10], new Number(10),
  ];
  for (const bad of invalid) {
    assert.throws(() => percent(bad, 10), isPercentTypeError);
    assert.throws(() => percent(10, bad), isPercentTypeError);
    assert.throws(() => percent(bad, bad), isPercentTypeError);
    assert.throws(() => percent(bad, 0), isPercentTypeError);
    assert.throws(() => percent(bad, -0), isPercentTypeError);
  }
});
