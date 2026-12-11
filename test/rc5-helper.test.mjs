import assert from 'node:assert/strict';
import test from 'node:test';
import { rc5Flag } from '../src/rc5-helper.mjs';

test('rc5Flag returns true for truthy values', () => {
  assert.equal(rc5Flag(true), true);
  assert.equal(rc5Flag(1), true);
  assert.equal(rc5Flag(-1), true);
  assert.equal(rc5Flag('non-empty'), true);
  assert.equal(rc5Flag('0'), true);
  assert.equal(rc5Flag({}), true);
  assert.equal(rc5Flag([]), true);
});

test('rc5Flag returns false for falsy values', () => {
  assert.equal(rc5Flag(false), false);
  assert.equal(rc5Flag(0), false);
  assert.equal(rc5Flag(-0), false);
  assert.equal(rc5Flag(0n), false);
  assert.equal(rc5Flag(''), false);
  assert.equal(rc5Flag(null), false);
  assert.equal(rc5Flag(undefined), false);
  assert.equal(rc5Flag(NaN), false);
  assert.equal(rc5Flag(), false);
});
