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

export type LeaderboardCursor = { primary: number; secondary: number; achievedAt: number; dynastyId: string };

export function encodeCursor(cursor: LeaderboardCursor): string {
  return btoa(JSON.stringify(cursor)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeCursor(cursor: string | null): LeaderboardCursor | null {
  if (!cursor) return null;
  try {
    const decoded = JSON.parse(atob(cursor.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(cursor.length / 4) * 4, '=')));
    if (![decoded.primary, decoded.secondary, decoded.achievedAt].every(Number.isFinite) ||
      typeof decoded.dynastyId !== 'string' || decoded.dynastyId.length > 100) throw new Error();
    return decoded;
  } catch { throw new ApiError(400, 'INVALID_CURSOR', '分頁游標無效'); }
}

export async function readLeaderboard(db: D1Database, input: {
  mode: string; metric: LeaderboardMetric; rulesVersion: string; limit: number;
  cursor: LeaderboardCursor | null; search: string;
}) {
  const clauses = ['e.mode = ?', 'e.metric = ?', 'e.rules_version = ?'];
  const parameters: unknown[] = [input.mode, input.metric, input.rulesVersion];
  if (input.cursor) {
    clauses.push(`(e.sort_primary > ? OR (e.sort_primary = ? AND
      (e.sort_secondary > ? OR (e.sort_secondary = ? AND
      (e.achieved_at > ? OR (e.achieved_at = ? AND e.dynasty_id > ?))))))`);
    parameters.push(input.cursor.primary, input.cursor.primary, input.cursor.secondary, input.cursor.secondary,
      input.cursor.achievedAt, input.cursor.achievedAt, input.cursor.dynastyId);
  }
  if (input.search) {
    const term = input.search.normalize('NFKC').trim().toLocaleLowerCase('zh-Hant').slice(0, 40);
    clauses.push('EXISTS (SELECT 1 FROM dynasty_search_terms s WHERE s.dynasty_id = e.dynasty_id AND s.term >= ? AND s.term < ?)');
    parameters.push(term, `${term}\uffff`);
  }
  const result = await db.prepare(`
    SELECT e.rank_position AS rank, e.metric, e.score_value AS scoreValue,
      e.tie_value AS tieValue, e.achieved_at AS achievedAt, e.sort_primary AS sortPrimary,
      e.sort_secondary AS sortSecondary, e.rank_snapshot_version AS rankSnapshotVersion,
      e.verification_status AS verificationStatus, e.rules_version AS rulesVersion,
      e.source,
      d.id AS dynastyId, d.name AS dynastyName, d.emperor_name AS emperorName,
      d.era_name AS eraName, d.mode
    FROM leaderboard_entries e
    JOIN dynasties d ON d.id = e.dynasty_id
    WHERE ${clauses.join(' AND ')}
    ORDER BY e.sort_primary ASC, e.sort_secondary ASC, e.achieved_at ASC, e.dynasty_id ASC
    LIMIT ?`).bind(...parameters, input.limit + 1).all();
  const rows = result.results as Record<string, unknown>[];
  const hasMore = rows.length > input.limit;
  const data = rows.slice(0, input.limit);
  const last = data.at(-1);
  return { data, nextCursor: hasMore && last ? encodeCursor({ primary:Number(last.sortPrimary),
    secondary:Number(last.sortSecondary), achievedAt:Number(last.achievedAt), dynastyId:String(last.dynastyId) }) : undefined };
}

export async function readMyLeaderboard(db: D1Database, actor: Actor, rulesVersion: string) {
  const result = await db.prepare(`
    SELECT e.rank_position AS rank, e.metric, e.score_value AS scoreValue,
      e.verification_status AS verificationStatus, d.id AS dynastyId, d.name AS dynastyName, d.mode
    FROM player_identities i
    JOIN dynasties d ON d.owner_identity_id = i.id
    JOIN leaderboard_entries e ON e.dynasty_id = d.id
    WHERE i.platform = ? AND i.identity_namespace = ? AND i.platform_subject = ? AND e.rules_version = ?
    ORDER BY d.id, e.metric LIMIT 200`).bind(actor.platform, actor.identityNamespace, actor.subject, rulesVersion).all();
  return result.results;
}

export async function claimIdempotency(db: D1Database, input: {
  actorKey: string; endpoint: string; key: string; requestHash: string; now: number; leaseMs?: number;
}): Promise<'claimed' | 'replay' | 'processing' | 'recovered'> {
  if (!/^[A-Za-z0-9_.:-]{8,128}$/.test(input.key)) throw new ApiError(400, 'INVALID_IDEMPOTENCY_KEY', '冪等鍵格式無效');
  const leaseMs = Math.max(1_000, Math.min(input.leaseMs || 30_000, 300_000));
  const inserted = await db.prepare(`INSERT INTO idempotency_requests
    (actor_key, endpoint, idempotency_key, request_hash, state, lease_expires_at, created_at, expires_at)
    VALUES (?, ?, ?, ?, 'processing', ?, ?, ?) ON CONFLICT(actor_key, endpoint, idempotency_key) DO NOTHING`)
    .bind(input.actorKey, input.endpoint, input.key, input.requestHash, input.now + leaseMs, input.now, input.now + 86_400_000).run();
  if (Number(inserted.meta.changes || 0) === 1) return 'claimed';
  const existing = await db.prepare(`SELECT request_hash AS requestHash, state, lease_expires_at AS leaseExpiresAt
    FROM idempotency_requests WHERE actor_key = ? AND endpoint = ? AND idempotency_key = ?`)
    .bind(input.actorKey, input.endpoint, input.key).first<{ requestHash: string; state: string; leaseExpiresAt: number }>();
  if (!existing) throw new ApiError(503, 'IDEMPOTENCY_STATE_UNAVAILABLE', '冪等狀態暫時無法取得');
  if (existing.requestHash !== input.requestHash) throw new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', '同一冪等鍵不可用於不同請求');
  if (existing.state === 'completed') return 'replay';
  if (existing.state === 'processing' && Number(existing.leaseExpiresAt) > input.now) return 'processing';
  const recovered = await db.prepare(`UPDATE idempotency_requests SET state='processing', lease_expires_at=?, failure_code=NULL
    WHERE actor_key=? AND endpoint=? AND idempotency_key=? AND request_hash=?
    AND (state='retryable_failed' OR (state='processing' AND lease_expires_at<=?))`)
    .bind(input.now + leaseMs, input.actorKey, input.endpoint, input.key, input.requestHash, input.now).run();
  if (Number(recovered.meta.changes || 0) === 1) return 'recovered';
  return 'processing';
}

export async function completeIdempotency(db: D1Database, input: {
  actorKey: string; endpoint: string; key: string; requestHash: string; status: number; responseJson: string;
}): Promise<void> {
  const result = await db.prepare(`UPDATE idempotency_requests SET state='completed', response_status=?, response_json=?, failure_code=NULL
    WHERE actor_key=? AND endpoint=? AND idempotency_key=? AND request_hash=? AND state='processing'`)
    .bind(input.status, input.responseJson, input.actorKey, input.endpoint, input.key, input.requestHash).run();
  if (Number(result.meta.changes || 0) !== 1) throw new ApiError(409, 'IDEMPOTENCY_COMPLETION_REJECTED', '冪等請求無法完成');
}

export async function readIdempotencyReplay(db: D1Database, input: {
  actorKey: string; endpoint: string; key: string; requestHash: string;
}): Promise<{ status: number; responseJson: string }> {
  const row = await db.prepare(`SELECT response_status AS status, response_json AS responseJson
    FROM idempotency_requests WHERE actor_key=? AND endpoint=? AND idempotency_key=?
    AND request_hash=? AND state='completed'`)
    .bind(input.actorKey, input.endpoint, input.key, input.requestHash)
    .first<{ status: number; responseJson: string }>();
  if (!row || !Number.isInteger(Number(row.status)) || typeof row.responseJson !== 'string') {
    throw new ApiError(503, 'IDEMPOTENCY_REPLAY_UNAVAILABLE', '冪等請求結果暫時無法取得');
  }
  return { status: Number(row.status), responseJson: row.responseJson };
}

export async function failIdempotency(db: D1Database, input: {
  actorKey: string; endpoint: string; key: string; requestHash: string; code: string;
}): Promise<void> {
  const code = String(input.code || 'RETRYABLE_FAILURE').slice(0, 64);
  await db.prepare(`UPDATE idempotency_requests SET state='retryable_failed', failure_code=?, lease_expires_at=0
    WHERE actor_key=? AND endpoint=? AND idempotency_key=? AND request_hash=? AND state='processing'`)
    .bind(code, input.actorKey, input.endpoint, input.key, input.requestHash).run();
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
