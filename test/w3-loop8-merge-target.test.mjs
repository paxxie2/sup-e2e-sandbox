import test from "node:test";
import assert from "node:assert/strict";
import { mergeTarget } from "../src/w3-loop8-merge-target.mjs";

test('mergeTarget() returns "merge-target-v1"', () => {
  assert.strictEqual(mergeTarget(), "merge-target-v1");
});
