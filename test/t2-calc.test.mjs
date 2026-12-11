import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { divide } from '../src/t2-calc.mjs';

describe('divide', () => {
  it('divides positive numbers', () => {
    assert.equal(divide(10, 2), 5);
    assert.equal(divide(7, 2), 3.5);
    assert.equal(divide(0, 5), 0);
  });

  it('divides negative numbers', () => {
    assert.equal(divide(-10, 2), -5);
    assert.equal(divide(10, -2), -5);
    assert.equal(divide(-10, -2), 5);
    assert.equal(divide(-7.5, 2.5), -3);
  });

  it('throws RangeError for non-finite inputs', () => {
    assert.throws(() => divide(NaN, 2), RangeError);
    assert.throws(() => divide(2, NaN), RangeError);
    assert.throws(() => divide(NaN, NaN), RangeError);
    assert.throws(() => divide(Infinity, 2), RangeError);
    assert.throws(() => divide(2, Infinity), RangeError);
    assert.throws(() => divide(-Infinity, 2), RangeError);
    assert.throws(() => divide(2, -Infinity), RangeError);
    assert.throws(() => divide(Infinity, -Infinity), RangeError);
    assert.throws(() => divide('10', 2), RangeError);
    assert.throws(() => divide(10, '2'), RangeError);
    assert.throws(() => divide(undefined, 2), RangeError);
    assert.throws(() => divide(10, null), RangeError);
  });

  it('throws RangeError when dividing by zero', () => {
    assert.throws(() => divide(10, 0), RangeError);
    assert.throws(() => divide(-10, 0), RangeError);
    assert.throws(() => divide(0, 0), RangeError);
    assert.throws(() => divide(10, -0), RangeError);
    assert.throws(() => divide(-10, -0), RangeError);
  });
});
