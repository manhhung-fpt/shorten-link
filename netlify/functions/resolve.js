import { CheckError, resolveUrl } from '../../resolver.js';

function json(status, data, extraHeaders = {}) {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  });
}

export default async function handler(request) {
  if (request.method !== 'POST') {
    return json(405, { error: 'Chỉ hỗ trợ phương thức POST.' }, { Allow: 'POST' });
  }
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return json(415, { error: 'Yêu cầu phải sử dụng JSON.' });
  }
  try {
    const body = await request.arrayBuffer();
    if (body.byteLength > 8192) {
      return json(413, { error: 'Dữ liệu gửi lên quá lớn.' });
    }
    let payload;
    try { payload = JSON.parse(new TextDecoder().decode(body)); } catch {
      return json(400, { error: 'Dữ liệu không hợp lệ.' });
    }
    return json(200, await resolveUrl(payload?.url));
  } catch (error) {
    return json(error instanceof CheckError ? 400 : 502, {
      error: error instanceof CheckError ? error.message
        : 'Không thể kết nối tới liên kết này. Kiểm tra lại URL hoặc thử lại sau.',
    });
  }
}

export const config = {
  path: '/api/resolve',
  rateLimit: {
    action: 'rate_limit',
    windowLimit: 20,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};
