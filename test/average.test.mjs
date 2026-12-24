import assert from 'node:assert/strict';
import test from 'node:test';
import { average } from '../src/math.mjs';

test('average computes arithmetic mean for arrays of numbers', () => {
  assert.equal(average([42]), 42);
  assert.equal(average([2, 4, 6, 8]), 5);
  assert.equal(average([-5, 0, 5]), 0);
  assert.equal(average([-10, -20]), -15);
  assert.equal(average([1.5, 2.5, 3.5]), 2.5);
});

test('average throws RangeError for an empty array', () => {
  assert.throws(() => average([]), RangeError);
});
