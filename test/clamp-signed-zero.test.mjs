import assert from 'node:assert/strict';
import test from 'node:test';
import { clamp } from '../src/math.mjs';

test('clamp preserves signed zero', () => {
  assert.equal(Object.is(clamp(-0, -1, 1), -0), true);
  assert.equal(Object.is(clamp(-2, -0, 1), -0), true);
  assert.equal(Object.is(clamp(2, -1, +0), +0), true);
});
