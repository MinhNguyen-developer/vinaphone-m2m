import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytesToMB, formatMB } from '../src/utils/index.ts';

test('byte conversion matches the Vinaphone 17.81 MB example instead of rounding to an integer', () => {
  assert.equal(bytesToMB(18673973), 17.81);
  assert.equal(bytesToMB(1572864), 1.5);
  assert.equal(bytesToMB(0), 0);
});

test('MB display rounds aggregate floating-point values to at most two decimals', () => {
  assert.equal(formatMB(17.81), '17,81 MB');
  assert.equal(formatMB(17.8151), '17,82 MB');
  assert.equal(formatMB(1024), '1.024 MB');
});
