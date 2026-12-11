import test from 'node:test';
import assert from 'node:assert/strict';
import { server } from './server.js';

test('serves the UI and handles invalid API requests safely', async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await fetch(base);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Tìm URL gốc/);
    assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    const head = await fetch(`${base}/styles.css`, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    assert.equal((await fetch(`${base}/missing`)).status, 404);
    const post = (body, contentType = 'application/json') => fetch(`${base}/api/resolve`, {
      method: 'POST', headers: { 'Content-Type': contentType }, body,
    });
    assert.equal((await post('{}', 'text/plain')).status, 415);
    assert.equal((await post('{')).status, 400);
    assert.equal((await post('null')).status, 400);
    assert.equal((await post(JSON.stringify({ url: 'http://127.0.0.1' }))).status, 400);
    assert.equal((await post('x'.repeat(9000))).status, 413);
    for (let index = 0; index < 16; index++) await post('{}');
    assert.equal((await post('{}')).status, 429);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
