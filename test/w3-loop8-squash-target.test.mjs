import test from "node:test";
import assert from "node:assert/strict";
import { squashTarget } from "../src/w3-loop8-squash-target.mjs";

test("squashTarget() returns squash-target-v1", () => {
  assert.strictEqual(squashTarget(), "squash-target-v1");
});
