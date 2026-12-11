import test from "node:test";
import assert from "node:assert/strict";
import { formatTag } from "../src/frozen-cert.mjs";

test("formatTag normalizes normal strings", () => {
  assert.equal(formatTag("Release"), "release");
  assert.equal(formatTag("My Tag"), "my-tag");
  assert.equal(formatTag("already-formatted"), "already-formatted");
});

test("formatTag trims and collapses extra whitespace runs", () => {
  assert.equal(formatTag("  Hello   World\t\nTest  "), "hello-world-test");
  assert.equal(formatTag("   Leading and   trailing   "), "leading-and-trailing");
});

test("formatTag throws TypeError for empty and whitespace-only strings", () => {
  assert.throws(() => formatTag(""), TypeError);
  assert.throws(() => formatTag("   "), TypeError);
  assert.throws(() => formatTag("\t\n"), TypeError);
  assert.throws(() => formatTag(" \r\n\t "), TypeError);
});

test("formatTag throws TypeError for non-string inputs", () => {
  assert.throws(() => formatTag(null), TypeError);
  assert.throws(() => formatTag(undefined), TypeError);
  assert.throws(() => formatTag(123), TypeError);
});
