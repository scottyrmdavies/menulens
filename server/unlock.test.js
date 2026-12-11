import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidCode, makeCode } from './unlock.js';

const env = { UNLOCK_SECRET: 'test-secret-value', UNLOCK_CODES: 'FRIEND-123456, OTHER-654321' };

test('signed code validates, tolerant of case and spaces', () => {
  const code = makeCode(env.UNLOCK_SECRET);
  assert.match(code, /^ML-[0-9A-Z]{5}-[0-9A-Z]{5}-[0-9A-Z]{5}-[0-9A-Z]{5}$/);
  assert.equal(isValidCode(code, env), true);
  assert.equal(isValidCode(` ${code.toLowerCase()} `, env), true);
});

test('tampered, wrong-secret and malformed codes are rejected', () => {
  const code = makeCode(env.UNLOCK_SECRET);
  const bad = code.slice(0, -1) + (code.endsWith('0') ? '1' : '0');
  assert.equal(isValidCode(bad, env), false);
  assert.equal(isValidCode(code, { UNLOCK_SECRET: 'different' }), false);
  assert.equal(isValidCode('ML-AAAAA-AAAAA-AAAAA-AAAAA', env), false);
  assert.equal(isValidCode('', env), false);
  assert.equal(isValidCode(undefined, env), false);
  assert.equal(isValidCode({}, env), false);
});

test('UNLOCK_CODES list matches exactly; no secret means no signed codes', () => {
  assert.equal(isValidCode('FRIEND-123456', env), true);
  assert.equal(isValidCode('OTHER-654321', env), true);
  assert.equal(isValidCode('friend-123456', env), false);
  assert.equal(isValidCode(makeCode('x'), {}), false);
  assert.equal(isValidCode('anything', {}), false);
});
