import { ApiError } from './http';
import type { Actor, LeaderboardMetric } from './types';

export const METRICS: readonly LeaderboardMetric[] = [
  'UNITY', 'TREASURY', 'MINISTER', 'CHILD', 'REIGN', 'FOREIGN', 'ENDLESS', 'MERIT', 'CHALLENGE'
];

export function validateMetric(mode: string, value: string | null): LeaderboardMetric {
  const metric = String(value || '').toUpperCase() as LeaderboardMetric;
  if (!METRICS.includes(metric)) throw new ApiError(400, 'INVALID_LEADERBOARD_METRIC', '排行榜項目無效');
  if (mode === 'standard' && metric === 'CHALLENGE') {
    throw new ApiError(400, 'METRIC_NOT_AVAILABLE_FOR_MODE', '一般模式不提供挑戰功勳排行榜');
  }
  return metric;
}

export function encodeCursor(rank: number, dynastyId: string): string {
  return btoa(JSON.stringify({ rank, dynastyId })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeCursor(cursor: string | null): { rank: number; dynastyId: string } | null {
  if (!cursor) return null;
  try {
    const decoded = JSON.parse(atob(cursor.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(cursor.length / 4) * 4, '=')));
    if (!Number.isInteger(decoded.rank) || decoded.rank < 1 || typeof decoded.dynastyId !== 'string' || decoded.dynastyId.length > 100) throw new Error();
    return decoded;
  } catch { throw new ApiError(400, 'INVALID_CURSOR', '分頁游標無效'); }
}

export async function readLeaderboard(db: D1Database, input: {
  mode: string; metric: LeaderboardMetric; rulesVersion: string; limit: number;
  cursor: { rank: number; dynastyId: string } | null; search: string;
}) {
  const clauses = ['e.mode = ?', 'e.metric = ?', 'e.rules_version = ?'];
  const parameters: unknown[] = [input.mode, input.metric, input.rulesVersion];
  if (input.cursor) {
    clauses.push('(e.rank_position > ? OR (e.rank_position = ? AND e.dynasty_id > ?))');
    parameters.push(input.cursor.rank, input.cursor.rank, input.cursor.dynastyId);
  }
  if (input.search) {
    const term = input.search.normalize('NFKC').trim().toLocaleLowerCase('zh-Hant').slice(0, 40);
    clauses.push('EXISTS (SELECT 1 FROM dynasty_search_terms s WHERE s.dynasty_id = e.dynasty_id AND s.term >= ? AND s.term < ?)');
    parameters.push(term, `${term}\uffff`);
  }
  const result = await db.prepare(`
    SELECT e.rank_position AS rank, e.metric, e.score_value AS scoreValue,
      e.tie_value AS tieValue, e.achieved_at AS achievedAt,
      e.verification_status AS verificationStatus, e.rules_version AS rulesVersion,
      d.id AS dynastyId, d.name AS dynastyName, d.emperor_name AS emperorName,
      d.era_name AS eraName, d.mode
    FROM leaderboard_entries e
    JOIN dynasties d ON d.id = e.dynasty_id
    WHERE ${clauses.join(' AND ')}
    ORDER BY e.rank_position ASC, e.dynasty_id ASC
    LIMIT ?`).bind(...parameters, input.limit + 1).all();
  const rows = result.results as Record<string, unknown>[];
  const hasMore = rows.length > input.limit;
  const data = rows.slice(0, input.limit);
  const last = data.at(-1);
  return { data, nextCursor: hasMore && last ? encodeCursor(Number(last.rank), String(last.dynastyId)) : undefined };
}

export async function readMyLeaderboard(db: D1Database, actor: Actor, rulesVersion: string) {
  const result = await db.prepare(`
    SELECT e.rank_position AS rank, e.metric, e.score_value AS scoreValue,
      e.verification_status AS verificationStatus, d.id AS dynastyId, d.name AS dynastyName, d.mode
    FROM player_identities i
    JOIN dynasties d ON d.owner_identity_id = i.id
    JOIN leaderboard_entries e ON e.dynasty_id = d.id
    WHERE i.platform = ? AND i.platform_subject = ? AND e.rules_version = ?
    ORDER BY d.id, e.metric LIMIT 200`).bind(actor.platform, actor.subject, rulesVersion).all();
  return result.results;
}

export async function claimIdempotency(db: D1Database, input: {
  actorKey: string; endpoint: string; key: string; requestHash: string; now: number;
}): Promise<'claimed' | 'replay'> {
  if (!/^[A-Za-z0-9_.:-]{8,128}$/.test(input.key)) throw new ApiError(400, 'INVALID_IDEMPOTENCY_KEY', '冪等鍵格式無效');
  const existing = await db.prepare(`SELECT request_hash AS requestHash FROM idempotency_requests
    WHERE actor_key = ? AND endpoint = ? AND idempotency_key = ?`).bind(input.actorKey, input.endpoint, input.key).first<{ requestHash: string }>();
  if (existing) {
    if (existing.requestHash !== input.requestHash) throw new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', '同一冪等鍵不可用於不同請求');
    return 'replay';
  }
  await db.prepare(`INSERT INTO idempotency_requests
    (actor_key, endpoint, idempotency_key, request_hash, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)`).bind(input.actorKey, input.endpoint, input.key, input.requestHash, input.now, input.now + 86_400_000).run();
  return 'claimed';
}

export async function consumeRateLimit(db: D1Database, key: string, limit: number, now: number,
  windowMs = 60_000): Promise<{ allowed: boolean; remaining: number }> {
  const windowStart = Math.floor(now / windowMs) * windowMs;
  await db.prepare(`INSERT INTO rate_limit_buckets (bucket_key, window_start, request_count, expires_at)
    VALUES (?, ?, 1, ?) ON CONFLICT(bucket_key, window_start)
    DO UPDATE SET request_count = request_count + 1`).bind(key, windowStart, windowStart + windowMs * 2).run();
  const row = await db.prepare(`SELECT request_count AS count FROM rate_limit_buckets
    WHERE bucket_key = ? AND window_start = ?`).bind(key, windowStart).first<{ count: number }>();
  const count = Number(row?.count || 0);
  return { allowed: count <= limit, remaining: Math.max(0, limit - count) };
}

export function mapDatabaseError(error: unknown): ApiError {
  const message = error instanceof Error ? error.message : String(error);
  if (/quota|limit|too many|capacity/i.test(message)) return new ApiError(503, 'SERVICE_CAPACITY_EXCEEDED', '排行榜服務免費額度暫時耗盡');
  return new ApiError(503, 'DATABASE_UNAVAILABLE', '排行榜資料庫暫時無法使用');
}
