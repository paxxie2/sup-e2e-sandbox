import assert from 'node:assert/strict';
import test from 'node:test';
import { add, clamp } from '../src/math.mjs';

test('add works', () => { assert.equal(add(2, 3), 5); });

test('clamp returns interior values unchanged', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-5, -10, -2), -5);
});

test('clamp preserves inclusive boundary values', () => {
  assert.equal(clamp(0, 0, 10), 0);
  assert.equal(clamp(10, 0, 10), 10);
  assert.equal(clamp(-10, -10, -2), -10);
  assert.equal(clamp(-2, -10, -2), -2);
});

test('clamp returns nearest bound for values outside the interval', () => {
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(15, 0, 10), 10);
  assert.equal(clamp(-20, -10, -2), -10);
  assert.equal(clamp(0, -10, -2), -2);
});

test('clamp supports equal endpoints', () => {
  assert.equal(clamp(5, 5, 5), 5);
  assert.equal(clamp(2, 5, 5), 5);
  assert.equal(clamp(9, 5, 5), 5);
  assert.equal(clamp(-1, -4, -4), -4);
});

test('clamp throws RangeError for reversed bounds', () => {
  assert.throws(() => clamp(5, 10, 0), RangeError);
  assert.throws(() => clamp(-5, -2, -10), RangeError);
});

test('clamp handles fractional bounds and infinite inputs', () => {
  assert.equal(clamp(-1.5, -1.25, 2.75), -1.25);
  assert.equal(clamp(0.125, -1.25, 2.75), 0.125);
  assert.equal(clamp(3.5, -1.25, 2.75), 2.75);
  assert.equal(clamp(-Infinity, -1.25, 2.75), -1.25);
  assert.equal(clamp(Infinity, -1.25, 2.75), 2.75);
});
