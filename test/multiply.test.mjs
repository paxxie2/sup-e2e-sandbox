import assert from 'node:assert/strict';
import test from 'node:test';
import { multiply } from '../src/math.mjs';

test('multiply handles positive inputs', () => {
  assert.equal(multiply(2, 3), 6);
  assert.equal(multiply(5, 4), 20);
});

test('multiply handles negative inputs', () => {
  assert.equal(multiply(-2, -3), 6);
  assert.equal(multiply(-2, 3), -6);
  assert.equal(multiply(2, -3), -6);
});

test('multiply handles zero inputs', () => {
  assert.equal(multiply(0, 0), 0);
  assert.equal(multiply(5, 0), 0);
  assert.equal(multiply(0, 5), 0);
});
