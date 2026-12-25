import assert from 'node:assert/strict';
import test from 'node:test';
import { chunk } from '../src/math.mjs';

test('chunk splits evenly divisible arrays into consecutive chunks in order', () => {
  assert.deepEqual(chunk([1, 2, 3, 4], 2), [[1, 2], [3, 4]]);
  assert.deepEqual(chunk([1, 2, 3], 1), [[1], [2], [3]]);
  assert.deepEqual(chunk(['a', 'b', 'c', 'd', 'e', 'f'], 3), [['a', 'b', 'c'], ['d', 'e', 'f']]);
});

test('chunk places remaining elements in a shorter final chunk', () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 3), [[1, 2, 3], [4, 5]]);
});

test('chunk returns an empty array for an empty input array', () => {
  assert.deepEqual(chunk([], 1), []);
  assert.deepEqual(chunk([], 3), []);
  assert.deepEqual(chunk([], Number.MAX_SAFE_INTEGER), []);
});

test('chunk handles single-element arrays and sizes >= array length', () => {
  assert.deepEqual(chunk([42], 1), [[42]]);
  assert.deepEqual(chunk([42], 5), [[42]]);

  const input = [1, 2, 3];
  const equalSize = chunk(input, 3);
  const largerSize = chunk(input, 10);
  assert.deepEqual(equalSize, [[1, 2, 3]]);
  assert.deepEqual(largerSize, [[1, 2, 3]]);
  assert.notEqual(equalSize[0], input);
  assert.notEqual(largerSize[0], input);
});

test('chunk handles extreme positive integer sizes and large arrays', () => {
  assert.deepEqual(chunk([1, 2, 3], Number.MAX_SAFE_INTEGER), [[1, 2, 3]]);
  assert.deepEqual(chunk([1, 2, 3], 2 ** 53), [[1, 2, 3]]);
  assert.deepEqual(chunk([1, 2, 3], Number.MAX_VALUE), [[1, 2, 3]]);

  const large = Array.from({ length: 10000 }, (_, i) => i);
  const byThree = chunk(large, 3);
  assert.equal(byThree.length, 3334);
  assert.deepEqual(byThree[0], [0, 1, 2]);
  assert.deepEqual(byThree[3332], [9996, 9997, 9998]);
  assert.deepEqual(byThree[3333], [9999]);

  const byOne = chunk(large, 1);
  assert.equal(byOne.length, 10000);
  assert.deepEqual(byOne[0], [0]);
  assert.deepEqual(byOne[9999], [9999]);
});

test('chunk works on arrays containing undefined values', () => {
  const single = chunk([undefined], 1);
  assert.deepEqual(single, [[undefined]]);
  assert.equal(0 in single[0], true);
  assert.equal(single[0][0], undefined);

  const mixedInput = [1, undefined, 2, undefined, 3];
  const mixed = chunk(mixedInput, 2);
  assert.deepEqual(mixed, [[1, undefined], [2, undefined], [3]]);
  assert.equal(1 in mixed[0], true);
  assert.equal(mixed[0][1], undefined);
  assert.equal(1 in mixed[1], true);
  assert.equal(mixed[1][1], undefined);
  assert.deepEqual(mixedInput, [1, undefined, 2, undefined, 3]);

  const allUndefined = chunk([undefined, undefined, undefined], 2);
  assert.deepEqual(allUndefined, [[undefined, undefined], [undefined]]);
  assert.equal(0 in allUndefined[0], true);
  assert.equal(1 in allUndefined[0], true);
  assert.equal(0 in allUndefined[1], true);
});

test('chunk preserves repeated, falsy, special, nested, object, and sparse values', () => {
  assert.deepEqual(chunk([7, 7, 7, 7, 7], 2), [[7, 7], [7, 7], [7]]);

  const shared = [1, 2, 3, 4];
  assert.deepEqual(chunk(shared, 2), [[1, 2], [3, 4]]);
  assert.deepEqual(chunk(shared, 3), [[1, 2, 3], [4]]);

  const obj = { key: 'value' };
  const nested = [10, 20];
  const specials = [undefined, null, NaN, -0, 0, false, '', nested, obj];
  const result = chunk(specials, 4);
  assert.equal(result.length, 3);
  assert.equal(result[0][0], undefined);
  assert.equal(result[0][1], null);
  assert.ok(Number.isNaN(result[0][2]));
  assert.ok(Object.is(result[0][3], -0));
  assert.ok(Object.is(result[1][0], 0));
  assert.equal(result[1][1], false);
  assert.equal(result[1][2], '');
  assert.equal(result[1][3], nested);
  assert.deepEqual(result[2], [obj]);
  assert.equal(result[2][0], obj);

  // eslint-disable-next-line no-sparse-arrays
  const sparse = [1, , 3, 4];
  const sparseChunks = chunk(sparse, 2);
  assert.equal(sparseChunks.length, 2);
  assert.equal(sparseChunks[0].length, 2);
  assert.equal(sparseChunks[0][0], 1);
  assert.equal(1 in sparseChunks[0], false);
  assert.deepEqual(sparseChunks[1], [3, 4]);
});

test('chunk throws RangeError when size is not a positive integer', () => {
  const invalidSizes = [
    0,
    -0,
    -1,
    -5,
    -Number.MAX_SAFE_INTEGER,
    -Number.MAX_VALUE,
    0.5,
    1.5,
    -0.5,
    -1.5,
    Number.MIN_VALUE,
    Number.EPSILON,
    NaN,
    Infinity,
    -Infinity,
    undefined,
    null,
    '2',
    '',
    true,
    false,
    2n,
    {},
    [2],
    Symbol('2'),
    new Number(2),
  ];

  for (const size of invalidSizes) {
    assert.throws(() => chunk([1, 2, 3], size), RangeError);
    assert.throws(() => chunk([], size), RangeError);
  }

  assert.throws(() => chunk([1, 2]), RangeError);
  assert.throws(() => chunk(null, 0), RangeError);
});

test('chunk throws TypeError when values is not an array', () => {
  const invalidValues = [null, undefined, 'abcd', 123, { length: 2, 0: 'a', 1: 'b' }];
  for (const values of invalidValues) {
    assert.throws(() => chunk(values, 2), TypeError);
  }
});

test('chunk does not mutate the input array and returns independent chunks', () => {
  const input = [1, 2, 3, 4, 5];
  const chunks = chunk(input, 2);
  assert.deepEqual(input, [1, 2, 3, 4, 5]);

  chunks[0][0] = 999;
  chunks.push([6]);
  assert.deepEqual(input, [1, 2, 3, 4, 5]);

  const frozen = Object.freeze([1, 2, 3, 4]);
  const frozenChunks = chunk(frozen, 2);
  assert.deepEqual(frozenChunks, [[1, 2], [3, 4]]);
  assert.deepEqual(frozen, [1, 2, 3, 4]);
});
