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

  try {
    const signal = AbortSignal.timeout(28000);
    const response = await fetch(upstream, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload,
      // GAS ContentService 以 302 交付 JSON；Cloudflare Runtime 的 manual 模式會使此請求失敗。
      // Fetch 依標準將 302 的 POST 改為 GET，不會把本文中的機密送往重新導向位置。
      redirect: 'follow', signal
    });
    const finalUrl = new URL(response.url);
    if (finalUrl.href !== upstream &&
        (finalUrl.origin !== 'https://script.googleusercontent.com' || finalUrl.pathname !== '/macros/echo')) {
      return json({ error: '雲端需要最新的公開部署。' }, 502);
    }
    if (!response.ok) return json({ error: '雲端服務暫時無法連線。' }, 502);
    if (response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return json({ error: '雲端回應格式無效。' }, 502);
    }
    const result = await response.json();
    if (result?.transport !== 'qing-pages-v1') {
      return json({ error: '遊戲雲端設定尚未完成。' }, 502);
    }
    return result.ok
      ? json({ data: result.data }, 200)
      : json({ error: result.error || '雲端操作失敗。' }, result.status === 403 ? 503 : 400);
  } catch {
    return json({ error: '雲端服務暫時無法連線，請稍後再試。' }, 502);
  }
}
