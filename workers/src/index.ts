import { authenticate } from './auth';
import { decodeCursor, mapDatabaseError, readLeaderboard, readMyLeaderboard, validateMetric } from './db';
import { ApiError, assertRequestSize, corsHeaders, failure, ok, parseLimit, requestId } from './http';
import { BoundedRateLimiter, publicRateKey } from './rate-limit';
import type { Env } from './types';

const PUBLIC_LIMITER = new BoundedRateLimiter(2048, 60_000);

function routePath(url: URL): string { return url.pathname.replace(/\/+$/, '') || '/'; }

function requireMode(value: string | null): 'standard' | 'challenge' {
  if (value !== 'standard' && value !== 'challenge') throw new ApiError(400, 'INVALID_GAME_MODE', 'mode 必須為 standard 或 challenge');
  return value;
}

function requireRulesVersion(value: string | null): string {
  const result = String(value || 'dynasty-v1');
  if (!/^[A-Za-z0-9_.-]{1,32}$/.test(result)) throw new ApiError(400, 'INVALID_RULES_VERSION', '規則版本格式無效');
  return result;
}

function publicRateLimit(request: Request, env: Env): void {
  PUBLIC_LIMITER.consume(publicRateKey(request, env.APP_ENV), 120);
}

function routeLabel(request: Request): string {
  const path = routePath(new URL(request.url));
  if (/^\/api\/v1\/dynasties\/[^/]+\/avatar$/.test(path)) return '/api/v1/dynasties/:id/avatar';
  if (/^\/api\/v1\/dynasties\/[^/]+$/.test(path)) return '/api/v1/dynasties/:id';
  const known = new Set(['/api/v1/health','/api/v1/capabilities','/api/v1/leaderboards',
    '/api/v1/leaderboards/me','/api/v1/announcements','/api/v1/dynasties','/api/v1/ranked-attempts',
    '/api/v1/ranked-attempts/complete','/api/v1/leaderboards/submit']);
  return known.has(path) ? path : '/unmatched';
}

async function handle(request: Request, env: Env, id: string): Promise<Response> {
  const url = new URL(request.url);
  const path = routePath(url);
  if (!path.startsWith('/api/v1')) throw new ApiError(404, 'ROUTE_NOT_FOUND', '找不到 API 路徑');
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request, env) });
  await assertRequestSize(request);
  if (request.method === 'GET') publicRateLimit(request, env);

  if (request.method === 'GET' && path === '/api/v1/health') {
    try {
      await env.DB.prepare('SELECT 1 AS healthy').first();
      return ok(request, env, id, { status: 'ok', database: 'available', environment: env.APP_ENV });
    } catch (error) { throw mapDatabaseError(error); }
  }
  if (request.method === 'GET' && path === '/api/v1/capabilities') {
    return ok(request, env, id, {
      publicLeaderboards: true, announcements: true, dynastyDetails: true, dynastyAvatars: true,
      firebaseAuth: true, crazyGamesAuth: Boolean(env.CRAZYGAMES_GAME_ID), crazyGamesFixture: env.APP_ENV === 'test' && env.MOCK_AUTH_ENABLED === 'true',
      rankedWrites: false, rankedVerification: false, announcementAdminWrites: false,
      nineMetrics: ['UNITY','TREASURY','MINISTER','CHILD','REIGN','FOREIGN','ENDLESS','MERIT','CHALLENGE']
    });
  }
  if (request.method === 'GET' && path === '/api/v1/leaderboards') {
    const mode = requireMode(url.searchParams.get('mode'));
    const metric = validateMetric(mode, url.searchParams.get('metric'));
    const rulesVersion = requireRulesVersion(url.searchParams.get('rulesVersion'));
    try {
      const result = await readLeaderboard(env.DB, {
        mode, metric, rulesVersion, limit: parseLimit(url.searchParams.get('limit')),
        cursor: decodeCursor(url.searchParams.get('cursor')), search: url.searchParams.get('search') || ''
      });
      return ok(request, env, id, result.data, 200, { nextCursor: result.nextCursor });
    } catch (error) { if (error instanceof ApiError) throw error; throw mapDatabaseError(error); }
  }
  if (request.method === 'GET' && path === '/api/v1/leaderboards/me') {
    const actor = await authenticate(request, env, true);
    try { return ok(request, env, id, await readMyLeaderboard(env.DB, actor!, requireRulesVersion(url.searchParams.get('rulesVersion')))); }
    catch (error) { if (error instanceof ApiError) throw error; throw mapDatabaseError(error); }
  }
  const avatarMatch = path.match(/^\/api\/v1\/dynasties\/([A-Za-z0-9_-]{1,100})\/avatar$/);
  if (request.method === 'GET' && avatarMatch) {
    try {
      const row = await env.DB.prepare(`SELECT mime_type AS mimeType, avatar_data AS avatarData,
        content_hash AS contentHash, updated_at AS updatedAt FROM dynasty_avatars WHERE dynasty_id = ?`).bind(avatarMatch[1]).first();
      if (!row) throw new ApiError(404, 'AVATAR_NOT_FOUND', '找不到王朝頭像');
      return ok(request, env, id, row);
    } catch (error) { if (error instanceof ApiError) throw error; throw mapDatabaseError(error); }
  }
  const dynastyMatch = path.match(/^\/api\/v1\/dynasties\/([A-Za-z0-9_-]{1,100})$/);
  if (request.method === 'GET' && dynastyMatch) {
    try {
      const row = await env.DB.prepare(`SELECT id, mode, rules_version AS rulesVersion, name,
        emperor_name AS emperorName, era_name AS eraName, public_detail_json AS publicDetailJson,
        verification_status AS verificationStatus, updated_at AS updatedAt FROM dynasties WHERE id = ?`).bind(dynastyMatch[1]).first<Record<string, unknown>>();
      if (!row) throw new ApiError(404, 'DYNASTY_NOT_FOUND', '找不到王朝資料');
      row.publicDetail = JSON.parse(String(row.publicDetailJson || '{}')); delete row.publicDetailJson;
      return ok(request, env, id, row);
    } catch (error) { if (error instanceof ApiError) throw error; throw mapDatabaseError(error); }
  }
  if (request.method === 'GET' && path === '/api/v1/announcements') {
    try {
      const now = Date.now();
      const result = await env.DB.prepare(`SELECT id, title, body, pinned, starts_at AS startsAt,
        ends_at AS endsAt, updated_at AS updatedAt FROM announcements
        WHERE status = 'published' AND (starts_at IS NULL OR starts_at <= ?)
        AND (ends_at IS NULL OR ends_at >= ?) ORDER BY pinned DESC, updated_at DESC LIMIT 50`).bind(now, now).all();
      return ok(request, env, id, result.results);
    } catch (error) { throw mapDatabaseError(error); }
  }

  const reservedWrites = new Set([
    '/api/v1/dynasties', '/api/v1/ranked-attempts', '/api/v1/ranked-attempts/complete',
    '/api/v1/leaderboards/submit'
  ]);
  if (request.method === 'POST' && reservedWrites.has(path)) {
    await authenticate(request, env, true);
    throw new ApiError(403, path.includes('leaderboards') || path.includes('ranked-attempts') ?
      'UNVERIFIED_RANK_SUBMISSION_BLOCKED' : 'WRITE_NOT_ENABLED',
    'Phase 06A 尚未啟用可信任寫入與成績驗證');
  }
  if (/^\/api\/v1\/admin\/announcements/.test(path)) {
    throw new ApiError(501, 'ADMIN_WRITE_NOT_IMPLEMENTED', '公告管理 API 預留至後續階段');
  }
  throw new ApiError(404, 'ROUTE_NOT_FOUND', '找不到 API 路徑');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const id = requestId(request);
    const started = Date.now();
    let response: Response;
    try { response = await handle(request, env, id); }
    catch (error) {
      response = failure(request, env, id, error instanceof ApiError ? error : new ApiError(500, 'INTERNAL_ERROR', '伺服器內部錯誤'));
    }
    console.log(JSON.stringify({ event: 'api_request', requestId: id, method: request.method.slice(0, 12),
      route: routeLabel(request), status: response.status, durationMs: Math.min(Date.now() - started, 3_600_000),
      environment: env.APP_ENV }));
    return response;
  }
};
