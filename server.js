import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { CheckError, resolveUrl } from './resolver.js';

const port = Number(process.env.PORT || 3000);
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']],
]);
const clients = new Map();
const sweep = setInterval(() => {
  for (const [key, entry] of clients) if (Date.now() > entry.until) clients.delete(key);
}, 60000);
sweep.unref();
let active = 0;

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

const server = http.createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  let pathname;
  try { pathname = new URL(request.url, 'http://localhost').pathname; } catch {
    return json(response, 400, { error: 'Địa chỉ yêu cầu không hợp lệ.' });
  }
  if (pathname === '/api/resolve' && request.method === 'POST') {
    if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
      return json(response, 415, { error: 'Yêu cầu phải sử dụng JSON.' });
    }
    const key = request.socket.remoteAddress;
    const now = Date.now();
    const client = clients.get(key);
    const entry = client && now < client.until ? client : { count: 0, until: now + 60000 };
    if (entry.count >= 20 || active >= 20 || (!client && clients.size >= 10000)) {
      return json(response, 429, { error: 'Có quá nhiều yêu cầu. Vui lòng chờ một phút rồi thử lại.' });
    }
    entry.count++;
    clients.set(key, entry);
    active++;
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > 8192) {
          json(response, 413, { error: 'Dữ liệu gửi lên quá lớn.' });
          return;
        }
        chunks.push(chunk);
      }
      let payload;
      try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return json(response, 400, { error: 'Dữ liệu không hợp lệ.' }); }
      const result = await resolveUrl(payload?.url);
      json(response, 200, result);
    } catch (error) {
      const message = error instanceof CheckError ? error.message
        : 'Không thể kết nối tới liên kết này. Kiểm tra lại URL hoặc thử lại sau.';
      json(response, error instanceof CheckError ? 400 : 502, { error: message });
    } finally { active--; }
    return;
  }
  if (files.has(pathname) && ['GET', 'HEAD'].includes(request.method)) {
    const [name, type] = files.get(pathname);
    try {
      const content = await readFile(new URL(`./public/${name}`, import.meta.url));
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
      response.end(request.method === 'HEAD' ? undefined : content);
    } catch { json(response, 500, { error: 'Không thể tải trang.' }); }
    return;
  }
  json(response, 404, { error: 'Không tìm thấy trang.' });
});

server.headersTimeout = 15000;
server.requestTimeout = 30000;
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  server.listen(port, () => console.log(`Mở Link đang chạy tại http://localhost:${port}`));
}
export { server };
