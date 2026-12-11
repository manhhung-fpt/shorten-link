import test from 'node:test';
import assert from 'node:assert/strict';
import handler from './netlify/functions/resolve.js';

const request = (body, contentType = 'application/json') => new Request('https://example.netlify.app/api/resolve', {
  method: 'POST', headers: { 'Content-Type': contentType }, body,
});

test('Netlify API rejects unsupported methods and invalid payloads', async () => {
  const method = await handler(new Request('https://example.netlify.app/api/resolve'));
  assert.equal(method.status, 405);
  assert.equal(method.headers.get('allow'), 'POST');
  assert.equal((await handler(request('{}', 'text/plain'))).status, 415);
  assert.equal((await handler(request('{'))).status, 400);
  assert.equal((await handler(request('null'))).status, 400);
  assert.equal((await handler(request('x'.repeat(8193)))).status, 413);
});

test('Netlify API blocks internal destinations and returns a readable JSON error', async () => {
  const response = await handler(request(JSON.stringify({ url: 'http://127.0.0.1' })));
  assert.equal(response.status, 400);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match((await response.json()).error, /mạng riêng/);
});
