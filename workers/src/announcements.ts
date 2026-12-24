import type { Actor } from './types';
import { ApiError } from './http';
import { claimIdempotency, failIdempotency, readIdempotencyReplay } from './db';
import { sha256Hex, stableJson } from './trusted-events';

type AnnouncementInput = {
  id?: unknown;
  title?: unknown;
  body?: unknown;
  status?: unknown;
  pinned?: unknown;
  startAt?: unknown;
  endAt?: unknown;
  startsAt?: unknown;
  endsAt?: unknown;
};

function cleanText(value: unknown, maximum: number): string {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maximum);
}

function optionalTime(value: unknown): number | null {
  if (value === '' || value === null || value === undefined || Number(value) === 0) return null;
  const time = Number(value);
  if (!Number.isSafeInteger(time) || time < 0 || time > 8_640_000_000_000_000) {
    throw new ApiError(400, 'INVALID_ANNOUNCEMENT_TIME', '公告時間格式無效');
  }
  return time;
}

function normalizeInput(input: AnnouncementInput) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ApiError(400, 'INVALID_ANNOUNCEMENT', '公告內容格式無效');
  }
  const title = cleanText(input.title, 100);
  const body = cleanText(input.body, 1_500);
  const status = String(input.status || 'draft');
  const startAt = optionalTime(input.startAt ?? input.startsAt);
  const endAt = optionalTime(input.endAt ?? input.endsAt);
  if (!title || !body) throw new ApiError(400, 'ANNOUNCEMENT_CONTENT_REQUIRED', '請填寫公告標題與內容');
  if (!['draft', 'published', 'archived'].includes(status)) throw new ApiError(400, 'INVALID_ANNOUNCEMENT_STATUS', '公告狀態無效');
  if (startAt !== null && endAt !== null && endAt < startAt) {
    throw new ApiError(400, 'INVALID_ANNOUNCEMENT_SCHEDULE', '下架時間不可早於發布時間');
  }
  return { title, body, status, pinned: input.pinned ? 1 : 0, startAt, endAt };
}

async function identityId(db: D1Database, actor: Actor): Promise<string | null> {
  const row = await db.prepare(`SELECT id FROM player_identities
    WHERE platform = ? AND identity_namespace = ? AND platform_subject = ?`)
    .bind(actor.platform, actor.identityNamespace, actor.subject).first<{ id: string }>();
  return row?.id || null;
}

export async function announcementAdminAccess(db: D1Database, actor: Actor): Promise<{ allowed: boolean; identityId: string | null }> {
  if (actor.authProvider === 'anonymous' || actor.tokenType === 'crazygames-fixture') return { allowed: false, identityId: null };
  const id = await identityId(db, actor);
  if (!id) return { allowed: false, identityId: null };
  const row = await db.prepare(`SELECT role FROM admins WHERE identity_id = ? AND enabled = 1
    AND role IN ('announcement_admin','security_admin')`).bind(id).first();
  return { allowed: Boolean(row), identityId: id };
}

async function requireAdmin(db: D1Database, actor: Actor): Promise<string> {
  const access = await announcementAdminAccess(db, actor);
  if (!access.allowed || !access.identityId) throw new ApiError(403, 'ANNOUNCEMENT_ADMIN_REQUIRED', '此帳號沒有公告管理權限');
  return access.identityId;
}

const selectColumns = `id, title, body, status, pinned, starts_at AS startAt,
  ends_at AS endAt, created_at AS createdAt, updated_at AS updatedAt`;

export async function listAdminAnnouncements(db: D1Database, actor: Actor) {
  await requireAdmin(db, actor);
  const result = await db.prepare(`SELECT ${selectColumns} FROM announcements
    ORDER BY updated_at DESC, id ASC LIMIT 100`).all();
  return result.results;
}

const CREATE_ENDPOINT = '/api/v1/admin/announcements';

export async function createAnnouncementIdempotent(db: D1Database, actor: Actor, key: string, raw: unknown) {
  const adminId = await requireAdmin(db, actor);
  const input = normalizeInput(raw as AnnouncementInput);
  const requestHash = await sha256Hex(stableJson(input));
  const claimInput = { actorKey: actor.actorKey, endpoint: CREATE_ENDPOINT, key, requestHash, now: Date.now(), leaseMs: 120_000 };
  const claim = await claimIdempotency(db, claimInput);
  if (claim === 'processing') {
    throw new ApiError(409, 'IDEMPOTENCY_REQUEST_IN_PROGRESS', '相同公告請求仍在處理中，請稍後再確認');
  }
  if (claim === 'replay') {
    const replay = await readIdempotencyReplay(db, claimInput);
    return { announcement: JSON.parse(replay.responseJson), replayed: true, status: replay.status };
  }

  const now = Date.now();
  const idDigest = await sha256Hex(`${actor.actorKey}\0${key}`);
  const id = `announcement_${idDigest.slice(0, 32)}`;
  const announcement = { id, ...input, pinned: Boolean(input.pinned), createdAt: now, updatedAt: now };
  try {
    const results = await db.batch([
      db.prepare(`INSERT INTO announcements
        (id,title,body,status,pinned,starts_at,ends_at,created_at,updated_at,updated_by_identity_id)
        VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(id, input.title, input.body, input.status, input.pinned,
        input.startAt, input.endAt, now, now, adminId),
      db.prepare(`INSERT INTO admin_audit_log
        (id,actor_identity_id,action,target_type,target_id,reason,metadata_json,created_at)
        VALUES (?,?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), adminId, 'announcement.create', 'announcement', id,
        'admin-api', JSON.stringify({ status: input.status, pinned: Boolean(input.pinned) }), now),
      db.prepare(`UPDATE idempotency_requests SET state='completed', response_status=201, response_json=?, failure_code=NULL
        WHERE actor_key=? AND endpoint=? AND idempotency_key=? AND request_hash=? AND state='processing'`)
        .bind(JSON.stringify(announcement), actor.actorKey, CREATE_ENDPOINT, key, requestHash)
    ]);
    if (Number(results[2]?.meta?.changes || 0) !== 1) {
      throw new ApiError(409, 'IDEMPOTENCY_COMPLETION_REJECTED', '冪等請求無法完成');
    }
    return { announcement, replayed: false, status: 201 };
  } catch (error) {
    try {
      await failIdempotency(db, { ...claimInput, code: error instanceof ApiError ? error.code : 'ANNOUNCEMENT_CREATE_FAILED' });
    } catch { /* Preserve the original operation error if D1 is unavailable. */ }
    throw error;
  }
}

export async function updateAnnouncement(db: D1Database, actor: Actor, id: string, raw: unknown) {
  const adminId = await requireAdmin(db, actor);
  const input = normalizeInput(raw as AnnouncementInput);
  const now = Date.now();
  const existing = await db.prepare('SELECT id, created_at AS createdAt FROM announcements WHERE id = ?').bind(id).first<{ id: string; createdAt: number }>();
  if (!existing) throw new ApiError(404, 'ANNOUNCEMENT_NOT_FOUND', '找不到公告');
  await db.batch([
    db.prepare(`UPDATE announcements SET title=?, body=?, status=?, pinned=?, starts_at=?, ends_at=?,
      updated_at=?, updated_by_identity_id=? WHERE id=?`).bind(input.title, input.body, input.status, input.pinned,
      input.startAt, input.endAt, now, adminId, id),
    db.prepare(`INSERT INTO admin_audit_log
      (id,actor_identity_id,action,target_type,target_id,reason,metadata_json,created_at)
      VALUES (?,?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), adminId, 'announcement.update', 'announcement', id,
      'admin-api', JSON.stringify({ status: input.status, pinned: Boolean(input.pinned) }), now)
  ]);
  return { id, ...input, pinned: Boolean(input.pinned), createdAt: existing.createdAt, updatedAt: now };
}

export async function deleteAnnouncement(db: D1Database, actor: Actor, id: string) {
  const adminId = await requireAdmin(db, actor);
  const existing = await db.prepare('SELECT id FROM announcements WHERE id = ?').bind(id).first();
  if (!existing) throw new ApiError(404, 'ANNOUNCEMENT_NOT_FOUND', '找不到公告');
  const now = Date.now();
  await db.batch([
    db.prepare('DELETE FROM announcements WHERE id = ?').bind(id),
    db.prepare(`INSERT INTO admin_audit_log
      (id,actor_identity_id,action,target_type,target_id,reason,metadata_json,created_at)
      VALUES (?,?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), adminId, 'announcement.delete', 'announcement', id,
      'admin-api', '{}', now)
  ]);
  return { id, deleted: true };
}
