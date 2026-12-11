import http from 'node:http';
import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

export class CheckError extends Error {}

export function parseUrl(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 4096) {
    throw new CheckError('Hãy nhập một URL hợp lệ (tối đa 4.096 ký tự).');
  }
  let url;
  try { url = new URL(value.trim()); } catch {
    throw new CheckError('URL chưa hợp lệ. Hãy nhập đầy đủ https:// hoặc http://.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new CheckError('Chỉ hỗ trợ URL HTTP/HTTPS không chứa thông tin đăng nhập.');
  }
  if (url.port && !['80', '443'].includes(url.port)) {
    throw new CheckError('Chỉ hỗ trợ cổng web 80 và 443.');
  }
  return url;
}

export function isPublicIp(address) {
  const family = isIP(address);
  if (family === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 0 || b === 168 || (b === 88 && c === 99))) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113));
  }
  if (family === 6) {
    const canonical = new URL(`http://[${address}]/`).hostname.slice(1, -1).toLowerCase();
    if (!/^[23]/.test(canonical)) return false;
    const groups = canonical.split(':');
    const first = parseInt(groups[0], 16);
    const second = parseInt(groups[1] || '0', 16);
    return !(first === 0x2002 || (first === 0x2001 && (second < 0x200 || second === 0xdb8)) ||
      (first === 0x3fff && second <= 0x0fff));
  }
  return false;
}

async function requestHop(url, timeout, signal) {
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = isIP(hostname)
    ? [{ address: hostname, family: isIP(hostname) }]
    : await lookup(hostname, { all: true });
  signal.throwIfAborted();
  if (!addresses.length || addresses.some(({ address }) => !isPublicIp(address))) {
    throw new CheckError('Không thể kiểm tra địa chỉ nội bộ hoặc địa chỉ mạng riêng.');
  }
  const chosen = addresses[0];
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http;
    // Pin the validated address to prevent DNS rebinding into a private network.
    const request = transport.request(url, {
      method: 'GET', agent: false, signal,
      lookup: (_host, options, callback) => options.all
        ? callback(null, [chosen])
        : callback(null, chosen.address, chosen.family),
      headers: {
        'User-Agent': 'MoLink/1.0 URL-Redirect-Checker',
        Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
      },
      maxHeaderSize: 32768,
    }, (response) => {
      resolve({ status: response.statusCode, location: response.headers.location });
      response.destroy();
    });
    const timer = setTimeout(() => request.destroy(new CheckError('Trang đích phản hồi quá lâu. Hãy thử lại.')), timeout);
    request.once('close', () => clearTimeout(timer));
    request.once('error', reject);
    request.end();
  });
}

export async function resolveUrl(input, { hop = requestHop, timeoutMs = 20000 } = {}) {
  let current = parseUrl(input);
  const originalUrl = current.href;
  const started = Date.now();
  const chain = [];
  const seen = new Set();
  const redirects = new Set([301, 302, 303, 307, 308]);
  const controller = new AbortController();
  const timeoutError = new CheckError('Hết thời gian kiểm tra. Hãy thử lại sau.');
  let deadline;
  const work = async () => {
    for (let index = 0; index <= 10; index++) {
      controller.signal.throwIfAborted();
      const requestKey = new URL(current);
      requestKey.hash = '';
      if (seen.has(requestKey.href)) throw new CheckError('Phát hiện vòng lặp chuyển hướng.');
      seen.add(requestKey.href);
      const response = await hop(current, Math.min(7000, Math.max(1, timeoutMs - (Date.now() - started))), controller.signal);
      controller.signal.throwIfAborted();
      chain.push({ url: current.href, status: response.status });
      if (!redirects.has(response.status) || !response.location) {
        return {
          originalUrl, finalUrl: current.href, chain,
          redirectCount: chain.length - 1, durationMs: Date.now() - started,
          warning: response.status >= 400
            ? `Trang đích trả về HTTP ${response.status}. Website có thể đang chặn truy cập tự động hoặc liên kết đã hết hạn.`
            : null,
        };
      }
      if (index === 10) throw new CheckError('Liên kết chuyển hướng quá nhiều lần (tối đa 10).');
      try { current = parseUrl(new URL(response.location, current).href); } catch (error) {
        if (error instanceof CheckError) throw error;
        throw new CheckError('Trang đích trả về địa chỉ chuyển hướng không hợp lệ.');
      }
    }
  };
  try {
    return await Promise.race([
      work(),
      new Promise((_, reject) => {
        deadline = setTimeout(() => { controller.abort(timeoutError); reject(timeoutError); }, timeoutMs);
      }),
    ]);
  } catch (error) {
    if (controller.signal.aborted) throw timeoutError;
    throw error;
  } finally { clearTimeout(deadline); controller.abort(); }
}
