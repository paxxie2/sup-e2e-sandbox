import assert from 'node:assert/strict';
import test from 'node:test';
import { subtract } from '../src/math.mjs';

test('subtract handles positive inputs', () => {
  assert.equal(subtract(5, 3), 2);
  assert.equal(subtract(3, 5), -2);
});

test('subtract handles negative inputs', () => {
  assert.equal(subtract(-5, -3), -2);
  assert.equal(subtract(-2, 3), -5);
  assert.equal(subtract(2, -3), 5);
});

test('subtract handles zero inputs', () => {
  assert.equal(subtract(0, 0), 0);
  assert.equal(subtract(5, 0), 5);
  assert.equal(subtract(0, 5), -5);
});
