import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { keepX } from '../src/loop8-keep-x.mjs';

test('keepX works and incompatible loop8-target is absent', () => {
  assert.equal(keepX(), 'X-ok');
  assert.equal(fs.existsSync(new URL('../src/loop8-target.mjs', import.meta.url)), false);
});
