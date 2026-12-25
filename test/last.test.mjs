import assert from 'node:assert/strict';
import test from 'node:test';
import { last } from '../src/last.mjs';

test('last returns the element at the highest index for two-element arrays', () => {
  assert.equal(last([1, 2]), 2);
  assert.equal(last(['a', 'b']), 'b');

  const objA = { id: 'a' };
  const objB = { id: 'b' };
  assert.equal(last([objA, objB]), objB);
});

test('last returns the single element for one-element arrays', () => {
  assert.equal(last([42]), 42);
  assert.equal(last(['only']), 'only');
  assert.equal(last([null]), null);
  assert.equal(last([undefined]), undefined);
  assert.equal(Object.is(last([-0]), -0), true);
});

test('last returns undefined for an empty array', () => {
  assert.equal(last([]), undefined);
});

test('last preserves multi-element, falsy, and special last elements verbatim', () => {
  assert.equal(last([10, 20, 30, 40]), 40);
  assert.equal(last([1, undefined]), undefined);
  assert.equal(last([1, null]), null);
  assert.equal(last([1, false]), false);
  assert.equal(Object.is(last([1, 0]), 0), true);
  assert.equal(Object.is(last([1, -0]), -0), true);
  assert.equal(last([1, '']), '');
  assert.equal(Number.isNaN(last([1, NaN])), true);
});

test('last handles repeated values, repeated calls, frozen arrays, and does not mutate input', () => {
  assert.equal(last([5, 5]), 5);
  assert.equal(last([5, 5, 5]), 5);

  const input = [1, 2, 3];
  assert.equal(last(input), 3);
  assert.equal(last(input), 3);
  assert.deepEqual(input, [1, 2, 3]);

  const frozen = Object.freeze([1, 2]);
  assert.equal(last(frozen), 2);
});

test('last handles large dense arrays and sparse arrays in O(1)', () => {
  const large = Array.from({ length: 100_000 }, (_, i) => i);
  assert.equal(last(large), 99_999);

  // Sparse arrays with interior holes
  // eslint-disable-next-line no-sparse-arrays
  const leadingHole = [, 'b'];
  assert.equal(last(leadingHole), 'b');

  const interiorHole = [];
  interiorHole[0] = 'a';
  interiorHole[2] = 'c';
  assert.equal(last(interiorHole), 'c');

  // Sparse arrays with trailing hole
  // eslint-disable-next-line no-sparse-arrays
  const trailingHole = [1, , ];
  assert.equal(last(trailingHole), undefined);
  assert.equal(last(new Array(3)), undefined);

  // Max valid array index (2 ** 32 - 2, length === 2 ** 32 - 1)
  const maxSparse = [];
  maxSparse[2 ** 32 - 2] = 'max';
  assert.equal(last(maxSparse), 'max');
});
