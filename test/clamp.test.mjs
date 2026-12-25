import assert from 'node:assert/strict';
import test from 'node:test';
import { clamp } from '../src/math.mjs';

test('clamp returns low when below low, high when above high, and value within range', () => {
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(15, 0, 10), 10);
  assert.equal(clamp(5, 0, 10), 5);

  assert.equal(clamp(-20, -10, -2), -10);
  assert.equal(clamp(-1, -10, -2), -2);
  assert.equal(clamp(-6, -10, -2), -6);

  assert.equal(clamp(-10, -5, 5), -5);
  assert.equal(clamp(10, -5, 5), 5);
  assert.equal(clamp(0, -5, 5), 0);

  assert.equal(clamp(0.1, 0.25, 0.75), 0.25);
  assert.equal(clamp(0.9, 0.25, 0.75), 0.75);
  assert.equal(clamp(0.5, 0.25, 0.75), 0.5);
});

test('clamp handles boundary values, zero-width ranges, signed zeros, repeated calls, and extra args', () => {
  assert.equal(clamp(0, 0, 10), 0);
  assert.equal(clamp(10, 0, 10), 10);

  assert.equal(clamp(5, 5, 5), 5);
  assert.equal(clamp(1, 5, 5), 5);
  assert.equal(clamp(9, 5, 5), 5);

  assert.ok(Object.is(clamp(-1, -0, 5), -0));
  assert.ok(Object.is(clamp(1, -5, -0), -0));
  assert.ok(Object.is(clamp(-0, 0, 5), -0));
  assert.ok(Object.is(clamp(0, -0, 5), 0));
  assert.ok(Object.is(clamp(0, -0, -0), 0));
  assert.ok(Object.is(clamp(-0, 0, -0), -0));

  for (const [value, low, high] of [
    [-3, 0, 10],
    [4, 0, 10],
    [12, 0, 10],
  ]) {
    const first = clamp(value, low, high);
    const second = clamp(value, low, high);
    assert.equal(first, second);
    assert.equal(clamp(first, low, high), first);
  }

  assert.equal(clamp(5, 0, 10, NaN), 5);
});

test('clamp handles extreme finite numbers accurately', () => {
  assert.equal(clamp(0, -Number.MAX_VALUE, Number.MAX_VALUE), 0);
  assert.equal(clamp(Number.MAX_VALUE, -Number.MAX_VALUE, Number.MAX_VALUE), Number.MAX_VALUE);
  assert.equal(clamp(-Number.MAX_VALUE, -Number.MAX_VALUE, Number.MAX_VALUE), -Number.MAX_VALUE);
  assert.equal(clamp(Number.MAX_VALUE, 0, 1), 1);
  assert.equal(clamp(-Number.MAX_VALUE, 0, 1), 0);
  assert.equal(clamp(0, Number.MAX_VALUE, Number.MAX_VALUE), Number.MAX_VALUE);
  assert.equal(clamp(0, -Number.MAX_VALUE, -Number.MAX_VALUE), -Number.MAX_VALUE);

  assert.equal(clamp(Number.MAX_SAFE_INTEGER, 0, Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER);
  assert.equal(clamp(Number.MIN_SAFE_INTEGER, Number.MIN_SAFE_INTEGER, 0), Number.MIN_SAFE_INTEGER);

  assert.equal(clamp(0, Number.MIN_VALUE, 1), Number.MIN_VALUE);
  assert.equal(clamp(0, -1, -Number.MIN_VALUE), -Number.MIN_VALUE);
  assert.equal(clamp(Number.EPSILON, 0, 1), Number.EPSILON);
});

test('clamp throws RangeError when low is greater than high', () => {
  const invertedBounds = [
    [5, 10, 0],
    [0, 1, -1],
    [0, -1, -2],
    [0, Number.MIN_VALUE, 0],
    [0, 0, -Number.MIN_VALUE],
    [0, Number.MAX_VALUE, -Number.MAX_VALUE],
  ];

  for (const [value, low, high] of invertedBounds) {
    assert.throws(() => clamp(value, low, high), RangeError);
  }
});

test('clamp throws RangeError when any argument is missing, non-finite, or not a finite number', () => {
  assert.throws(() => clamp(), RangeError);
  assert.throws(() => clamp(5), RangeError);
  assert.throws(() => clamp(5, 0), RangeError);

  const invalidValues = [
    NaN,
    Infinity,
    -Infinity,
    undefined,
    null,
    '5',
    '',
    true,
    false,
    5n,
    Symbol('5'),
    {},
    [5],
    new Number(5),
  ];

  for (const bad of invalidValues) {
    assert.throws(() => clamp(bad, 0, 10), RangeError);
    assert.throws(() => clamp(5, bad, 10), RangeError);
    assert.throws(() => clamp(5, 0, bad), RangeError);
  }

  assert.throws(() => clamp(NaN, Infinity, -Infinity), RangeError);
  assert.throws(() => clamp(NaN, 10, 0), RangeError);
  assert.throws(() => clamp('5', 10, 0), RangeError);
  assert.throws(() => clamp(5, Symbol('low'), 0), RangeError);
});
