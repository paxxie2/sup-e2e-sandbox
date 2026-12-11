import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { w3KeepX } from '../src/w3-keep-x.mjs';

test('w3KeepX works and incompatible w3 loop8 targets are absent', () => {
  assert.equal(w3KeepX(), 'w3-X-ok');
  assert.equal(fs.existsSync(new URL('../src/w3-loop8-merge-target.mjs', import.meta.url)), false);
  assert.equal(fs.existsSync(new URL('../src/w3-loop8-squash-target.mjs', import.meta.url)), false);
});
