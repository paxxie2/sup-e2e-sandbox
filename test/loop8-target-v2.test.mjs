import test from 'node:test';
import assert from 'node:assert/strict';
import { featureVersion } from '../src/loop8-target.mjs';

test('featureVersion returns 2', () => {
  assert.strictEqual(featureVersion(), 2);
});
