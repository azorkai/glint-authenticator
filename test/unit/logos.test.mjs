import test from 'node:test';
import assert from 'node:assert/strict';
import { LOGOS } from '../../src/lib/logos.js';
import { BRANDS } from '../../src/lib/brands.js';

test('LOGOS is not empty', () => {
  assert.ok(Object.keys(LOGOS).length > 0);
});

test('every logo key is a known brand', () => {
  for (const key of Object.keys(LOGOS)) {
    assert.ok(key in BRANDS, `${key} is not in BRANDS`);
  }
});

test('every logo path is a non-empty SVG path string', () => {
  for (const [key, logo] of Object.entries(LOGOS)) {
    assert.equal(typeof logo.p, 'string', key);
    assert.ok(logo.p.length > 0, `${key}: empty path`);
    assert.match(logo.p, /^[MmLlHhVvCcSsQqTtAaZz0-9.,\-\s eE]+$/, `${key}: unexpected characters`);
    assert.match(logo.p, /^[Mm]/, `${key}: path must start with a moveto`);
  }
});

test('every logo color is a 6-digit hex', () => {
  for (const [key, logo] of Object.entries(LOGOS)) {
    assert.match(logo.c, /^#[0-9A-F]{6}$/i, key);
  }
});
