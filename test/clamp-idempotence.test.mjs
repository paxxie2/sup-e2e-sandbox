import assert from 'node:assert/strict';
import test from 'node:test';
import { clamp } from '../src/math.mjs';

test('clamp is idempotent on bounds [-3, 4]', () => {
  const cases = [
    [-5, -3],
    [-3, -3],
    [0, 0],
    [4, 4],
    [7, 4],
  ];

  for (const [input, expected] of cases) {
    const first = clamp(input, -3, 4);
    assert.equal(first, expected);
    assert.equal(clamp(first, -3, 4), first);
  }
});
