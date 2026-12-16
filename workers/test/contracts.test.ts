import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { authenticate, verifyCrazyGamesToken, verifyFirebaseIdToken } from '../src/auth';
import { claimIdempotency, consumeRateLimit, mapDatabaseError } from '../src/db';
import { ApiError } from '../src/http';
import { mergeHistoricalPeaks } from '../src/history';
import type { Env } from '../src/types';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const migration = await fs.readFile(path.join(root, 'workers/migrations/0001_initial.sql'), 'utf8');
const applyMigration = async (database: D1Database) => {
  for (const statement of migration.split(/;\s*(?:\n|$)/).map(value => value.trim()).filter(Boolean)) {
    await database.prepare(statement).run();
  }
};

const base64Url = (value: Uint8Array | string) => Buffer.from(value).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const keyPair = await crypto.subtle.generateKey({
  name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'
}, true, ['sign', 'verify']);
const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
publicJwk.kid = 'fixture-key'; publicJwk.alg = 'RS256'; publicJwk.use = 'sig';

async function firebaseToken(subject: string, overrides: Record<string, unknown> = {}, signingKey = keyPair.privateKey) {
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'fixture-key' }));
  const payload = base64Url(JSON.stringify({
    iss: 'https://securetoken.google.com/demo-dachikingdom-spa', aud: 'demo-dachikingdom-spa',
    sub: subject, exp: now + 3600, iat: now - 1, auth_time: now - 1,
    firebase: { sign_in_provider: 'google.com' }, ...overrides
  }));
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signingKey, new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${base64Url(new Uint8Array(signature))}`;
}

async function crazyToken(subject: string, secret: string) {
  const data = `cgtest:${subject}`;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `${data}:${base64Url(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data))))}`;
}

async function officialCrazyToken(subject: string, gameId: string) {
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'fixture-key' }));
  const payload = base64Url(JSON.stringify({ userId: subject, gameId, username: 'FixtureUser', exp: now + 3600 }));
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keyPair.privateKey, new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${base64Url(new Uint8Array(signature))}`;
}

const fixtureSecret = 'phase06a-local-fixture-secret';
const mf = new Miniflare({
  modules: true,
  scriptPath: path.join(root, 'workers/.dist/index.js'),
  compatibilityDate: '2026-08-06',
  d1Databases: { DB: 'phase06a-contracts' },
  bindings: {
    APP_ENV: 'test', API_VERSION: 'v1', ALLOWED_ORIGINS: 'http://localhost:5173',
    FIREBASE_PROJECT_IDS: 'demo-dachikingdom-spa', RANKED_WRITES_ENABLED: 'false',
    MOCK_AUTH_ENABLED: 'true', MOCK_AUTH_SECRET: fixtureSecret,
    FIREBASE_JWKS_JSON: JSON.stringify({ keys: [publicJwk] })
  }
});

const db = await mf.getD1Database('DB');
await applyMigration(db);
const timestamp = Date.now();
await db.batch([
  db.prepare(`INSERT INTO leaderboard_rules VALUES (?, ?, ?, ?, NULL)`).bind('1.7.5', 'standard', '{}', timestamp),
  db.prepare(`INSERT INTO leaderboard_rules VALUES (?, ?, ?, ?, NULL)`).bind('1.7.5', 'challenge', '{}', timestamp),
  db.prepare(`INSERT INTO players VALUES (?, ?, ?, ?)`).bind('player-firebase', timestamp, timestamp, 'active'),
  db.prepare(`INSERT INTO players VALUES (?, ?, ?, ?)`).bind('player-crazy', timestamp, timestamp, 'active'),
  db.prepare(`INSERT INTO player_identities VALUES (?, ?, ?, ?, ?, ?, ?)`).bind('identity-firebase', 'player-firebase', 'firebase', 'firebase-user', 'Firebase 玩家', timestamp, timestamp),
  db.prepare(`INSERT INTO player_identities VALUES (?, ?, ?, ?, ?, ?, ?)`).bind('identity-crazy', 'player-crazy', 'crazygames', 'crazy-user', 'Crazy 玩家', timestamp, timestamp)
]);

for (let index = 1; index <= 60; index += 1) {
  const id = `dynasty-${String(index).padStart(3, '0')}`;
  const owner = index === 1 ? 'identity-firebase' : index === 2 ? 'identity-crazy' : 'identity-firebase';
  await db.batch([
    db.prepare(`INSERT INTO dynasties
      (id,owner_identity_id,mode,rules_version,name,emperor_name,era_name,public_detail_json,source,source_key,verification_status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id, owner, 'standard', '1.7.5', `測試王朝 ${index}`, `皇帝 ${index}`, `年號 ${index}`, JSON.stringify({ years: index }), 'fixture', id, 'historical', timestamp, timestamp),
    db.prepare(`INSERT INTO dynasty_search_terms VALUES (?, ?)`).bind(`測試王朝 ${index}`.toLocaleLowerCase('zh-Hant'), id),
    db.prepare(`INSERT INTO leaderboard_entries
      (id,dynasty_id,mode,metric,rules_version,score_value,tie_value,achieved_at,rank_position,verification_status,source,source_record_id,detail_json,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(`entry-${index}`, id, 'standard', 'TREASURY', '1.7.5', 100000 - index, 0, timestamp + index, index, index % 2 ? 'historical' : 'verified', 'fixture', `record-${index}`, '{}', timestamp)
  ]);
}
await db.batch([
  db.prepare(`INSERT INTO dynasty_avatars VALUES (?, ?, ?, ?, ?)`).bind('dynasty-001', 'image/webp', 'fixture-avatar', 'fixture-hash', timestamp),
  db.prepare(`INSERT INTO announcements VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`).bind('published', '本機公告', '僅為虛構資料', 'published', 1, null, null, timestamp, timestamp),
  db.prepare(`INSERT INTO announcements VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`).bind('draft', '草稿', '不可公開', 'draft', 0, null, null, timestamp, timestamp)
]);

async function call(pathname: string, init: RequestInit = {}) {
  return mf.dispatchFetch(`http://localhost${pathname}`, { headers: { origin: 'http://localhost:5173', ...(init.headers || {}) }, ...init });
}

try {
  const health = await call('/api/v1/health');
  assert.equal(health.status, 200); assert.equal((await health.json() as any).data.database, 'available');
  const capabilities = await call('/api/v1/capabilities');
  const capabilityBody = await capabilities.json() as any;
  assert.equal(capabilityBody.data.rankedWrites, false); assert.equal(capabilityBody.data.nineMetrics.length, 9);

  const firstPage = await call('/api/v1/leaderboards?mode=standard&metric=TREASURY&rulesVersion=1.7.5&limit=20');
  const firstBody = await firstPage.json() as any;
  assert.equal(firstBody.data.length, 20); assert.equal(firstBody.data[0].rank, 1); assert.ok(firstBody.meta.nextCursor);
  const secondBody = await (await call(`/api/v1/leaderboards?mode=standard&metric=TREASURY&rulesVersion=1.7.5&limit=20&cursor=${firstBody.meta.nextCursor}`)).json() as any;
  assert.equal(secondBody.data[0].rank, 21);
  const searchBody = await (await call('/api/v1/leaderboards?mode=standard&metric=TREASURY&rulesVersion=1.7.5&search=%E6%B8%AC%E8%A9%A6%E7%8E%8B%E6%9C%9D%201&limit=50')).json() as any;
  assert.ok(searchBody.data.length > 0); assert.ok(searchBody.data.every((item: any) => String(item.dynastyName).startsWith('測試王朝 1')));
  assert.equal((await call('/api/v1/leaderboards?mode=standard&metric=CHALLENGE&rulesVersion=1.7.5')).status, 400);

  const dynasty = await (await call('/api/v1/dynasties/dynasty-001')).json() as any;
  assert.equal(dynasty.data.publicDetail.years, 1);
  const avatar = await (await call('/api/v1/dynasties/dynasty-001/avatar')).json() as any;
  assert.equal(avatar.data.avatarData, 'fixture-avatar');
  const announcements = await (await call('/api/v1/announcements')).json() as any;
  assert.deepEqual(announcements.data.map((item: any) => item.id), ['published']);

  const firebaseBearer = await firebaseToken('firebase-user');
  const myFirebase = await (await call('/api/v1/leaderboards/me?rulesVersion=1.7.5', { headers: { authorization: `Bearer ${firebaseBearer}` } })).json() as any;
  assert.ok(myFirebase.data.some((item: any) => item.dynastyId === 'dynasty-001'));
  const crazyBearer = await crazyToken('crazy-user', fixtureSecret);
  const myCrazy = await (await call('/api/v1/leaderboards/me?rulesVersion=1.7.5', { headers: { authorization: `Bearer ${crazyBearer}` } })).json() as any;
  assert.deepEqual(myCrazy.data.map((item: any) => item.dynastyId), ['dynasty-002']);
  assert.equal((await call('/api/v1/leaderboards/me?rulesVersion=1.7.5')).status, 401);

  const rejectedWrite = await call('/api/v1/leaderboards/submit', { method: 'POST', headers: { authorization: `Bearer ${firebaseBearer}` }, body: '{}' });
  assert.equal(rejectedWrite.status, 403);
  assert.equal((await rejectedWrite.json() as any).error.code, 'UNVERIFIED_RANK_SUBMISSION_BLOCKED');
  assert.equal((await call('/api/v1/admin/announcements', { method: 'POST', body: '{}' })).status, 501);

  const authEnv = {
    FIREBASE_PROJECT_IDS: 'demo-dachikingdom-spa', FIREBASE_JWKS_JSON: JSON.stringify({ keys: [publicJwk] }),
    APP_ENV: 'test', MOCK_AUTH_ENABLED: 'true', MOCK_AUTH_SECRET: fixtureSecret
  } as Env;
  assert.equal((await verifyFirebaseIdToken(firebaseBearer, authEnv, now)).platform, 'firebase');
  const attackerKeys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const forgedSignature = await firebaseToken('firebase-user', {}, attackerKeys.privateKey);
  const wrongAudience = await firebaseToken('firebase-user', { aud: 'production-project', iss: 'https://securetoken.google.com/production-project' });
  const missingSubject = await firebaseToken('', {});
  const expiredToken = await firebaseToken('firebase-user', { exp: now - 1 });
  const tamperedParts = firebaseBearer.split('.');
  tamperedParts[2] = `${tamperedParts[2][0] === 'A' ? 'B' : 'A'}${tamperedParts[2].slice(1)}`;
  await assert.rejects(() => verifyFirebaseIdToken(tamperedParts.join('.'), authEnv, now), (error: ApiError) => error.code === 'INVALID_ID_TOKEN_SIGNATURE');
  await assert.rejects(() => verifyFirebaseIdToken(forgedSignature, authEnv, now), (error: ApiError) => error.code === 'INVALID_ID_TOKEN_SIGNATURE');
  await assert.rejects(() => verifyFirebaseIdToken(wrongAudience, authEnv, now), (error: ApiError) => error.code === 'INVALID_ID_TOKEN_AUDIENCE');
  await assert.rejects(() => verifyFirebaseIdToken(missingSubject, authEnv, now), (error: ApiError) => error.code === 'INVALID_ID_TOKEN_SUBJECT');
  await assert.rejects(() => verifyFirebaseIdToken(expiredToken, authEnv, now), (error: ApiError) => error.code === 'ID_TOKEN_EXPIRED');
  await assert.rejects(() => authenticate(new Request('http://local', { headers: { authorization: `Bearer ${crazyBearer}` } }),
    { ...authEnv, APP_ENV: 'production', MOCK_AUTH_ENABLED: 'false' }), (error: ApiError) => error.code === 'MOCK_IDENTITY_FORBIDDEN');
  await assert.rejects(() => authenticate(new Request('http://local', { headers: { authorization: 'CrazyGames placeholder.jwt.token' } }),
    authEnv), (error: ApiError) => error.code === 'CRAZYGAMES_AUTH_NOT_CONFIGURED');
  const officialCrazy = await officialCrazyToken('official-crazy-user', 'fixture-game-id');
  const crazyEnv = { ...authEnv, CRAZYGAMES_GAME_ID: 'fixture-game-id', CRAZYGAMES_JWKS_JSON: JSON.stringify({ keys: [publicJwk] }) };
  assert.equal((await verifyCrazyGamesToken(officialCrazy, crazyEnv)).subject, 'official-crazy-user');
  await assert.rejects(() => verifyCrazyGamesToken(officialCrazy, { ...crazyEnv, CRAZYGAMES_GAME_ID: 'another-game' }),
    (error: ApiError) => error.code === 'INVALID_CRAZYGAMES_GAME');

  assert.equal(await claimIdempotency(db, { actorKey: 'actor:test', endpoint: '/submit', key: 'request-0001', requestHash: 'a', now: timestamp }), 'claimed');
  assert.equal(await claimIdempotency(db, { actorKey: 'actor:test', endpoint: '/submit', key: 'request-0001', requestHash: 'a', now: timestamp }), 'replay');
  await assert.rejects(() => claimIdempotency(db, { actorKey: 'actor:test', endpoint: '/submit', key: 'request-0001', requestHash: 'b', now: timestamp }),
    (error: ApiError) => error.code === 'IDEMPOTENCY_KEY_REUSED');
  assert.equal((await consumeRateLimit(db, 'actor:test', 2, timestamp)).allowed, true);
  assert.equal((await consumeRateLimit(db, 'actor:test', 2, timestamp)).allowed, true);
  assert.equal((await consumeRateLimit(db, 'actor:test', 2, timestamp)).allowed, false);
  assert.equal(mapDatabaseError(new Error('D1 quota exceeded')).code, 'SERVICE_CAPACITY_EXCEEDED');

  const peaks = mergeHistoricalPeaks([
    { source: 'gas_legacy', sourceRecordId: 'a', dynastyKey: 'same', metric: 'TREASURY', rulesVersion: 'old', value: 100, achievedAt: 2 },
    { source: 'firestore_dynasty', sourceRecordId: 'b', dynastyKey: 'same', metric: 'TREASURY', rulesVersion: 'old', value: 200, achievedAt: 3 },
    { source: 'gas_dynasty', sourceRecordId: 'c', dynastyKey: 'same', metric: 'UNITY', rulesVersion: 'old', value: 12, achievedAt: 4 },
    { source: 'firestore_legacy', sourceRecordId: 'd', dynastyKey: 'same', metric: 'UNITY', rulesVersion: 'old', value: 10, achievedAt: 5 }
  ]);
  assert.equal(peaks.find(item => item.metric === 'TREASURY')?.value, 200);
  assert.equal(peaks.find(item => item.metric === 'UNITY')?.value, 10);
  assert.ok(peaks.every(item => item.verificationStatus === 'historical'));

  const oversized = await call('/api/v1/dynasties', { method: 'POST', headers: { authorization: `Bearer ${firebaseBearer}` }, body: 'x'.repeat(70_000) });
  assert.equal(oversized.status, 413);
  const forbiddenOrigin = await mf.dispatchFetch('http://localhost/api/v1/capabilities', { headers: { origin: 'https://evil.example' } });
  assert.equal(forbiddenOrigin.headers.get('access-control-allow-origin'), null);

  const unavailableMf = new Miniflare({
    modules: true, scriptPath: path.join(root, 'workers/.dist/index.js'), compatibilityDate: '2026-08-06',
    d1Databases: { DB: 'phase06a-unavailable' }, bindings: {
      APP_ENV: 'test', API_VERSION: 'v1', ALLOWED_ORIGINS: 'http://localhost:5173',
      FIREBASE_PROJECT_IDS: 'demo-dachikingdom-spa', RANKED_WRITES_ENABLED: 'false', MOCK_AUTH_ENABLED: 'false'
    }
  });
  const degraded = await unavailableMf.dispatchFetch('http://localhost/api/v1/leaderboards?mode=standard&metric=TREASURY&rulesVersion=1.7.5');
  assert.equal(degraded.status, 503); assert.equal((await degraded.json() as any).error.code, 'DATABASE_UNAVAILABLE');
  await unavailableMf.dispose();

  console.log('Workers contracts passed: API envelopes, bounded pagination/search, D1 migration, JWT, identity isolation, idempotency, rate limits, and write denial.');
} finally {
  await mf.dispose();
}
