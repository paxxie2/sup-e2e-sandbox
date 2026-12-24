import assert from 'node:assert/strict';
import test from 'node:test';
import { clamp } from '../src/math.mjs';

test('clamp returns min when value is below min', () => {
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(-20, -10, -2), -10);
  assert.equal(clamp(0.4, 0.5, 1.5), 0.5);
});

test('clamp returns max when value is above max', () => {
  assert.equal(clamp(15, 0, 10), 10);
  assert.equal(clamp(0, -10, -2), -2);
  assert.equal(clamp(2.1, 0.5, 1.5), 1.5);
});

test('clamp returns value when within bounds including boundaries', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(0, 0, 10), 0);
  assert.equal(clamp(10, 0, 10), 10);
  assert.equal(clamp(7, 7, 7), 7);
  assert.equal(clamp(3, 7, 7), 7);
  assert.equal(clamp(12, 7, 7), 7);
});

test('clamp throws RangeError when min is greater than max', () => {
  assert.throws(() => clamp(5, 10, 0), RangeError);
  assert.throws(() => clamp(0, 2, -2), RangeError);
  assert.throws(() => clamp(1, 1.5, 1.4), RangeError);
});
