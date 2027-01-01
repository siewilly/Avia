export function sendText(res, statusCode, message, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    ...extraHeaders,
  });
  res.end(message);
}

export function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

export function sendError(res, err) {
  const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
  const payload = {
    error: status >= 500 ? '伺服器發生內部錯誤' : err.message || '請求失敗',
    code: err?.code || (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR'),
  };
  if (err?.quota) {
    payload.quota = err.quota;
  }
  if (status >= 500) {
    console.error('API error:', err);
  }
  sendJson(res, status, payload);
}
