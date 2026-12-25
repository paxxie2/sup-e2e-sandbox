import assert from 'node:assert/strict';
import test from 'node:test';
import { toHex } from '../src/hex.mjs';

test('toHex encodes multiple bytes including 0, 10, and 255 as lowercase hex in order', () => {
  assert.equal(toHex(new Uint8Array([0, 10, 255])), '000aff');
  assert.equal(
    toHex(new Uint8Array([0, 1, 10, 15, 16, 171, 205, 255])),
    '00010a0f10abcdff',
  );
  assert.equal(toHex(new Uint8Array([255, 10, 0])), 'ff0a00');
});

test('toHex encodes single-byte Uint8Array values with two lowercase hex digits', () => {
  assert.equal(toHex(new Uint8Array([0])), '00');
  assert.equal(toHex(new Uint8Array([10])), '0a');
  assert.equal(toHex(new Uint8Array([15])), '0f');
  assert.equal(toHex(new Uint8Array([16])), '10');
  assert.equal(toHex(new Uint8Array([255])), 'ff');
});

test('toHex returns an empty string for an empty Uint8Array', () => {
  assert.equal(toHex(new Uint8Array(0)), '');
  assert.equal(toHex(new Uint8Array([1, 2, 3]).subarray(1, 1)), '');
});

test('toHex handles repeated bytes and repeated calls without mutating input', () => {
  const input = new Uint8Array([0, 0, 10, 10, 255, 255]);
  assert.equal(toHex(input), '00000a0affff');
  assert.equal(toHex(input), '00000a0affff');
  assert.deepEqual(input, new Uint8Array([0, 0, 10, 10, 255, 255]));
});

test('toHex encodes all 256 byte values 0..255 in lowercase', () => {
  const allBytes = new Uint8Array(256);
  let expected = '';
  for (let i = 0; i < 256; i++) {
    allBytes[i] = i;
    expected += i.toString(16).padStart(2, '0');
  }
  const actual = toHex(allBytes);
  assert.equal(actual.length, 512);
  assert.equal(actual, expected);
  assert.match(actual, /^[0-9a-f]{512}$/);
});

test('toHex respects non-zero byteOffset and partial byteLength views', () => {
  const backing = new Uint8Array([0xde, 0x00, 0x0a, 0xff, 0xad]);
  const subarray = backing.subarray(1, 4);
  const view = new Uint8Array(backing.buffer, 1, 3);
  assert.equal(toHex(subarray), '000aff');
  assert.equal(toHex(view), '000aff');
});

test('toHex encodes large Uint8Array inputs without truncation or stack overflow', () => {
  const size = 65536;
  const large = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    large[i] = i & 0xff;
  }
  const actual = toHex(large);
  assert.equal(actual.length, size * 2);
  assert.equal(actual.slice(0, 6), '000102');
  assert.equal(actual.slice(-6), 'fdfeff');
});
