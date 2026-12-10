import assert from 'node:assert/strict';
import test from 'node:test';
import { countTokens } from '../src/freq.mjs';

test('countTokens handles empty input', () => {
  const result = countTokens([]);
  assert.ok(result instanceof Map);
  assert.equal(result.size, 0);
  assert.deepEqual(result, new Map());
});

test('countTokens counts distinct tokens', () => {
  const result = countTokens(['a', 'b', 'c']);
  assert.deepEqual(result, new Map([['a', 1], ['b', 1], ['c', 1]]));
});

test('countTokens counts repeated tokens', () => {
  const result = countTokens(['a', 'b', 'a', 'c', 'a', 'b']);
  assert.deepEqual(result, new Map([['a', 3], ['b', 2], ['c', 1]]));
});
