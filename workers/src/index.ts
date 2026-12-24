import { authenticate } from './auth';
import { announcementAdminAccess, createAnnouncementIdempotent, deleteAnnouncement,
  listAdminAnnouncements, updateAnnouncement } from './announcements';
import { consumeRateLimit, decodeCursor, mapDatabaseError, readLeaderboard, readMyLeaderboard, validateMetric } from './db';
import { ApiError, assertRequestSize, corsHeaders, failure, ok, parseLimit, requestId } from './http';
import { BoundedRateLimiter, publicRateKey } from './rate-limit';
import type { Actor, Env } from './types';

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

function publicDynastyDetail(value: unknown): Record<string, unknown> {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const allowed = ['version','years','dynastyYears','emperorNames','challengePoints','firstUnification','treasury','minister',
    'child','reign','foreign','endless','merit','itemStats','challengeResult','avatarKind','avatarValue'];
  return Object.fromEntries(allowed.filter(key => Object.hasOwn(source, key)).map(key => [key, source[key]]));
}

function publicRateLimit(request: Request, env: Env): void {
  PUBLIC_LIMITER.consume(publicRateKey(request, env.APP_ENV), 120);
}

async function adminMutationRateLimit(env: Env, actor: Actor): Promise<void> {
  if (!(await announcementAdminAccess(env.DB, actor)).allowed) {
    throw new ApiError(403, 'ANNOUNCEMENT_ADMIN_REQUIRED', '此帳號沒有公告管理權限');
  }
  const limit = await consumeRateLimit(env.DB, `announcement-admin:${actor.actorKey}`, 30, Date.now());
  if (!limit.allowed) throw new ApiError(429, 'ADMIN_RATE_LIMITED', '公告管理操作過於頻繁，請稍後再試');
}

function routeLabel(request: Request): string {
  const path = routePath(new URL(request.url));
  if (path === '/api/v1/admin/announcements/capability') return '/api/v1/admin/announcements/capability';
  if (path === '/api/v1/admin/announcements') return '/api/v1/admin/announcements';
  if (/^\/api\/v1\/dynasties\/[^/]+\/avatar$/.test(path)) return '/api/v1/dynasties/:id/avatar';
  if (/^\/api\/v1\/dynasties\/[^/]+\/history$/.test(path)) return '/api/v1/dynasties/:id/history';
  if (/^\/api\/v1\/dynasties\/[^/]+$/.test(path)) return '/api/v1/dynasties/:id';
  if (/^\/api\/v1\/admin\/announcements\/[^/]+$/.test(path)) return '/api/v1/admin/announcements/:id';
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
      rankedWrites: false, rankedVerification: false, announcementAdminWrites: true,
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
      const response = ok(request, env, id, result.data, 200, { nextCursor: result.nextCursor });
      response.headers.set('cache-control', 'public, max-age=30, stale-if-error=120');
      return response;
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
  const historyMatch = path.match(/^\/api\/v1\/dynasties\/([A-Za-z0-9_-]{1,100})\/history$/);
  if (request.method === 'GET' && historyMatch) {
    try {
      const result = await env.DB.prepare(`SELECT metric, score_value AS scoreValue, tie_value AS tieValue,
        achieved_at AS achievedAt, verification_status AS verificationStatus, rules_version AS rulesVersion,
        source FROM leaderboard_entries WHERE dynasty_id = ?
        ORDER BY rules_version DESC, metric ASC LIMIT 100`).bind(historyMatch[1]).all<Record<string, unknown>>();
      return ok(request, env, id, result.results);
    } catch (error) { if (error instanceof ApiError) throw error; throw mapDatabaseError(error); }
  }
  const dynastyMatch = path.match(/^\/api\/v1\/dynasties\/([A-Za-z0-9_-]{1,100})$/);
  if (request.method === 'GET' && dynastyMatch) {
    try {
      const row = await env.DB.prepare(`SELECT id, mode, rules_version AS rulesVersion, name,
        emperor_name AS emperorName, era_name AS eraName, public_detail_json AS publicDetailJson,
        source, verification_status AS verificationStatus, created_at AS createdAt, updated_at AS updatedAt
        FROM dynasties WHERE id = ?`).bind(dynastyMatch[1]).first<Record<string, unknown>>();
      if (!row) throw new ApiError(404, 'DYNASTY_NOT_FOUND', '找不到王朝資料');
      row.publicDetail = publicDynastyDetail(JSON.parse(String(row.publicDetailJson || '{}'))); delete row.publicDetailJson;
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
      const response = ok(request, env, id, result.results);
      response.headers.set('cache-control', 'public, max-age=60, stale-if-error=300');
      return response;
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
  if (path === '/api/v1/admin/announcements/capability' && request.method === 'GET') {
    const actor = await authenticate(request, env, true);
    return ok(request, env, id, { allowed: (await announcementAdminAccess(env.DB, actor!)).allowed });
  }
  if (path === '/api/v1/admin/announcements' && request.method === 'GET') {
    const actor = await authenticate(request, env, true);
    return ok(request, env, id, await listAdminAnnouncements(env.DB, actor!));
  }
  if (path === '/api/v1/admin/announcements' && request.method === 'POST') {
    const actor = await authenticate(request, env, true);
    await adminMutationRateLimit(env, actor!);
    const key = request.headers.get('idempotency-key') || '';
    const result = await createAnnouncementIdempotent(env.DB, actor!, key, await request.json());
    const response = ok(request, env, id, result.announcement, result.status);
    if (result.replayed) response.headers.set('idempotency-replayed', 'true');
    return response;
  }
  const adminAnnouncementMatch = path.match(/^\/api\/v1\/admin\/announcements\/([A-Za-z0-9_-]{1,100})$/);
  if (adminAnnouncementMatch && request.method === 'PUT') {
    const actor = await authenticate(request, env, true);
    await adminMutationRateLimit(env, actor!);
    return ok(request, env, id, await updateAnnouncement(env.DB, actor!, adminAnnouncementMatch[1], await request.json()));
  }
  if (adminAnnouncementMatch && request.method === 'DELETE') {
    const actor = await authenticate(request, env, true);
    await adminMutationRateLimit(env, actor!);
    return ok(request, env, id, await deleteAnnouncement(env.DB, actor!, adminAnnouncementMatch[1]));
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
