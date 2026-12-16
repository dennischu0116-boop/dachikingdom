const MAX_BODY_BYTES = 24 * 1024 * 1024;

function json(body, status) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  });
}

export async function onRequest({ request, env }) {
  const origin = new URL(request.url).origin;
  if (request.method !== 'POST') return json({ error: '只支援 POST。' }, 405);
  if (request.headers.get('Origin') !== origin) return json({ error: '來源無效。' }, 403);
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') {
    return json({ error: '請使用 JSON。' }, 415);
  }

  const upstream = env.QING_GAS_EXEC_URL;
  const secret = env.QING_PAGES_API_SECRET;
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(upstream || '') ||
      typeof secret !== 'string' || secret.length < 43) {
    return json({ error: '遊戲雲端連線尚未啟用。' }, 503);
  }

  let payload;
  try {
    if (Number(request.headers.get('Content-Length')) > MAX_BODY_BYTES) {
      return json({ error: '請求資料過大。' }, 413);
    }
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > MAX_BODY_BYTES) return json({ error: '請求資料過大。' }, 413);
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof data?.method !== 'string' || !Array.isArray(data.args)) throw new Error('Invalid request');
    payload = JSON.stringify({ method: data.method, args: data.args, secret });
  } catch {
    return json({ error: '請求格式無效。' }, 400);
  }

  const startedAt = Date.now();
  let stage = 'timeout_setup';
  let upstreamStatus = null;
  try {
    const diagnostic = origin === 'https://fix-pages-gas-502.dachikingdom.pages.dev'
      ? request.headers.get('X-Qing-Diagnostic') : null;
    const signal = diagnostic === 'no-timeout' ? undefined : AbortSignal.timeout(28000);
    stage = diagnostic === 'no-timeout' ? 'upstream_post_no_timeout'
      : diagnostic === 'follow' ? 'upstream_post_follow' : 'upstream_post';
    let response = await fetch(upstream, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload,
      redirect: diagnostic === 'follow' ? 'follow' : 'manual', signal
    });
    upstreamStatus = response.status;
    // ContentService 用 302／303 交付結果，改用 GET，且不轉送含機密的請求本文。
    if (response.status === 302 || response.status === 303) {
      stage = 'redirect_validation';
      const resultUrl = new URL(response.headers.get('Location'));
      if (resultUrl.origin !== 'https://script.googleusercontent.com' || resultUrl.pathname !== '/macros/echo') {
        return json({ error: '雲端需要最新的公開部署。' }, 502);
      }
      stage = 'redirect_get';
      response = await fetch(resultUrl, { redirect: 'error', signal });
      upstreamStatus = response.status;
    }
    if (!response.ok) return json({ error: '雲端服務暫時無法連線。' }, 502);
    stage = 'response_json';
    const result = await response.json();
    if (result?.transport !== 'qing-pages-v1') {
      return json({ error: '遊戲雲端設定尚未完成。' }, 502);
    }
    return result.ok
      ? json({ data: result.data }, 200)
      : json({ error: result.error || '雲端操作失敗。' }, result.status === 403 ? 503 : 400);
  } catch (error) {
    const name = error?.name;
    const errorType = ['AbortError', 'TimeoutError', 'TypeError', 'SyntaxError', 'RangeError'].includes(name)
      ? name : 'Other';
    console.error(JSON.stringify({ event: 'pages_gas_proxy_failure', stage, errorType,
      upstreamStatus, elapsedMs: Math.max(0, Date.now() - startedAt) }));
    return json({ error: '雲端服務暫時無法連線，請稍後再試。' }, 502);
  }
}
