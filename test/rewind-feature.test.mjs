import test from 'node:test';
import assert from 'node:assert/strict';
import { greet } from '../src/rewind-feature.mjs';

test('greet returns hello with the provided name', () => {
  assert.equal(greet('world'), 'hello world');
  assert.equal(greet('Alice'), 'hello Alice');
});

test('greet handles empty string and multi-word names', () => {
  assert.equal(greet(''), 'hello ');
  assert.equal(greet('Bob Smith'), 'hello Bob Smith');
});
