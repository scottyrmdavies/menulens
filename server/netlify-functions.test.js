import test from 'node:test';
import assert from 'node:assert/strict';
import scan from '../netlify/functions/scan.js';
import unlock from '../netlify/functions/unlock.js';
import health from '../netlify/functions/health.js';
import { makeCode } from './unlock.js';

const post = (path, body) => new Request(`https://x.test${path}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

test('unlock function accepts a signed code and rejects junk', async () => {
  process.env.UNLOCK_SECRET = 'fn-test-secret';
  const ok = await unlock(post('/api/unlock', { code: makeCode('fn-test-secret') }));
  assert.deepEqual(await ok.json(), { valid: true });
  const no = await unlock(post('/api/unlock', { code: 'nope-nope' }));
  assert.deepEqual(await no.json(), { valid: false });
  const bad = await unlock(post('/api/unlock', '{not json'));
  assert.equal(bad.status, 400);
  const get = await unlock(new Request('https://x.test/api/unlock'));
  assert.equal(get.status, 404);
});

test('scan function: bad JSON is 400, no key is 503, GET is 404', async () => {
  delete process.env.GEMINI_API_KEY;
  assert.equal((await scan(post('/api/scan', '{oops'))).status, 400);
  const res = await scan(post('/api/scan', { imageBase64: 'AAAA', mimeType: 'image/jpeg' }));
  assert.equal(res.status, 503);
  assert.equal((await scan(new Request('https://x.test/api/scan'))).status, 404);
});

test('health function reports key presence', async () => {
  delete process.env.GEMINI_API_KEY;
  assert.deepEqual(await (await health()).json(), { ok: false });
  process.env.GEMINI_API_KEY = 'k';
  assert.deepEqual(await (await health()).json(), { ok: true });
});

test('scan function stays within Netlify 60 s limit and still rejects bad input', async () => {
  const mod = await import('../netlify/functions/scan.js');
  assert.ok(mod.NETLIFY_SCAN_BUDGET_MS < 60_000 - 5_000);
  delete process.env.GEMINI_API_KEY;
  assert.equal((await mod.default(post('/api/scan', '{oops'))).status, 400);
  assert.equal((await mod.default(post('/api/scan', { imageBase64: 'AAAA', mimeType: 'image/jpeg' }))).status, 503);
  assert.equal((await mod.default(post('/api/scan', 'x'.repeat(5_000_000)))).status, 413);
});
