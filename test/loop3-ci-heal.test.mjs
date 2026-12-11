import test from 'node:test';
import assert from 'node:assert/strict';
import { addPair } from '../src/loop3-ci-heal.mjs';

test('addPair returns sum of two numbers', () => {
  assert.equal(addPair(2, 3), 5);
});
