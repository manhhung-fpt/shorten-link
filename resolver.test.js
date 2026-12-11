import test from 'node:test';
import assert from 'node:assert/strict';
import { isPublicIp, parseUrl, resolveUrl } from './resolver.js';

test('accepts HTTP(S) and rejects malformed or credentialed URLs', () => {
  assert.equal(parseUrl('  https://example.com/a  ').href, 'https://example.com/a');
  for (const value of ['', null, 'example.com', 'ftp://example.com', 'https://user:pass@example.com', 'http://example.com:8080']) {
    assert.throws(() => parseUrl(value));
  }
});

test('blocks private, local, mapped and reserved IP ranges', () => {
  for (const address of ['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '198.18.0.1', '192.0.2.1', '::1', '::ffff:127.0.0.1', 'fc00::1', 'fe80::1', '2001:db8::1', '2002:7f00:1::', '3fff::1']) {
    assert.equal(isPublicIp(address), false, address);
  }
  for (const address of ['1.1.1.1', '8.8.8.8', '172.32.0.1', '2606:4700:4700::1111', '2001:4860:4860::8888']) {
    assert.equal(isPublicIp(address), true, address);
  }
});

test('follows relative and absolute redirects, preserving query strings', async () => {
  const replies = [
    { status: 301, location: '/next?hello=world' },
    { status: 302, location: 'https://destination.com/video?id=123' },
    { status: 200 },
  ];
  const visited = [];
  const result = await resolveUrl('https://short.com/start', {
    hop: async (url) => { visited.push(url.href); return replies.shift(); },
  });
  assert.deepEqual(visited, ['https://short.com/start', 'https://short.com/next?hello=world', 'https://destination.com/video?id=123']);
  assert.equal(result.finalUrl, visited[2]);
  assert.equal(result.redirectCount, 2);
  assert.deepEqual(result.chain.map(step => step.status), [301, 302, 200]);
});

test('handles all supported HTTP redirect codes', async () => {
  for (const status of [301, 302, 303, 307, 308]) {
    let count = 0;
    const result = await resolveUrl('https://example.com/a', {
      hop: async () => count++ ? { status: 204 } : { status, location: '/b' },
    });
    assert.equal(result.finalUrl, 'https://example.com/b');
  }
});

test('reports a final HTTP error without claiming the URL is healthy', async () => {
  const result = await resolveUrl('https://example.com', { hop: async () => ({ status: 403 }) });
  assert.match(result.warning, /403/);
  assert.equal(result.redirectCount, 0);
});

test('detects loops even when fragments change', async () => {
  await assert.rejects(resolveUrl('https://example.com/a', {
    hop: async () => ({ status: 302, location: '/a#new' }),
  }), /vòng lặp/);
});

test('stops at ten redirects', async () => {
  let step = 0;
  await assert.rejects(resolveUrl('https://example.com', {
    hop: async () => ({ status: 302, location: `/step-${++step}` }),
  }), /quá nhiều/);
  assert.equal(step, 11);
});

test('rejects unsafe redirect protocols', async () => {
  await assert.rejects(resolveUrl('https://example.com', {
    hop: async () => ({ status: 302, location: 'file:///etc/passwd' }),
  }), /HTTP\/HTTPS/);
});

test('rejects direct loopback and alternate IP encodings before connection', async () => {
  for (const address of ['http://127.0.0.1', 'http://2130706433', 'http://0x7f000001', 'http://[::1]', 'http://[::ffff:127.0.0.1]']) {
    await assert.rejects(resolveUrl(address), /mạng riêng/);
  }
});

test('enforces a total deadline and aborts in-flight work', async () => {
  let signal;
  await assert.rejects(resolveUrl('https://example.com', {
    timeoutMs: 20,
    hop: async (_url, _timeout, abortSignal) => { signal = abortSignal; return new Promise(() => {}); },
  }), /Hết thời gian/);
  assert.equal(signal.aborted, true);
});
