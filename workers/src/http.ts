import type { ApiMeta, Env } from './types';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export function requestId(request: Request): string {
  const supplied = request.headers.get('x-request-id') || '';
  return /^[A-Za-z0-9_-]{8,64}$/.test(supplied) ? supplied : crypto.randomUUID();
}

export function corsHeaders(request: Request, env: Env): Headers {
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer'
  });
  const origin = request.headers.get('origin');
  const allowed = env.ALLOWED_ORIGINS.split(',').map(value => value.trim()).filter(Boolean);
  if (origin && allowed.includes(origin)) {
    headers.set('access-control-allow-origin', origin);
    headers.set('vary', 'Origin');
    headers.set('access-control-allow-headers', 'authorization,content-type,idempotency-key,x-request-id');
    headers.set('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    headers.set('access-control-max-age', '600');
  }
  return headers;
}

function meta(env: Env, id: string, extra: Partial<ApiMeta> = {}): ApiMeta {
  return { apiVersion: env.API_VERSION || 'v1', requestId: id, generatedAt: new Date().toISOString(), ...extra };
}

export function ok(request: Request, env: Env, id: string, data: unknown, status = 200,
  extra: Partial<ApiMeta> = {}): Response {
  return new Response(JSON.stringify({ ok: true, data, meta: meta(env, id, extra) }), {
    status, headers: corsHeaders(request, env)
  });
}

export function failure(request: Request, env: Env, id: string, error: ApiError): Response {
  return new Response(JSON.stringify({
    ok: false,
    error: { code: error.code, message: error.message },
    meta: meta(env, id)
  }), { status: error.status, headers: corsHeaders(request, env) });
}

export function parseLimit(value: string | null, maximum = 50): number {
  if (!value) return 20;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > maximum) {
    throw new ApiError(400, 'INVALID_PAGE_SIZE', `limit 必須介於 1 與 ${maximum}`);
  }
  return parsed;
}

export async function assertRequestSize(request: Request, maximum = 65_536): Promise<void> {
  const rawLength = request.headers.get('content-length');
  if (rawLength !== null && (!/^\d+$/.test(rawLength) || Number(rawLength) > maximum)) {
    throw new ApiError(413, 'REQUEST_TOO_LARGE', '請求內容超過 64 KiB 限制');
  }
  if (request.method === 'GET' || request.method === 'HEAD' || !request.body) return;
  const reader = request.clone().body!.getReader();
  let received = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      received += chunk.value.byteLength;
      if (received > maximum) {
        await reader.cancel();
        throw new ApiError(413, 'REQUEST_TOO_LARGE', '請求內容超過 64 KiB 限制');
      }
    }
  } finally { reader.releaseLock(); }
}
