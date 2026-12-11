import test from 'node:test';
import assert from 'node:assert/strict';
import { featureFlag } from '../src/loop8-target.mjs';

test('featureFlag returns active', () => {
  assert.strictEqual(featureFlag(), 'active');
});
