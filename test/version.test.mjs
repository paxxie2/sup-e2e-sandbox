import test from 'node:test';
import assert from 'node:assert/strict';
import { API_VERSION } from '../src/version.mjs';

test('API_VERSION is v1', () => {
  assert.equal(API_VERSION, 'v1');
});
