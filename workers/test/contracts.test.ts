import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { authenticate, resetJwksCacheForTests, verifyCrazyGamesToken, verifyFirebaseIdToken } from '../src/auth';
import { claimIdempotency, completeIdempotency, consumeRateLimit, failIdempotency, mapDatabaseError,
  readIdempotencyReplay } from '../src/db';
import { ApiError, assertRequestSize } from '../src/http';
import { convertHistoricalFixtures, mergeHistoricalPeaks } from '../src/history';
import { BoundedRateLimiter, publicRateKey } from '../src/rate-limit';
import { calculateChallengeScore, compareRankingRecords, DYNASTY_RANKING_RULES_VERSION,
  isCurrentCampaignEligible, rankingValue } from '../src/ranking-contract';
import type { Env } from '../src/types';
import { applyAllMigrations } from './helpers';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const gasRankingSource = await fs.readFile(path.join(root, 'CodeDynastyLeaderboard.js'), 'utf8');

const base64Url = (value: Uint8Array | string) => Buffer.from(value).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const keyPair = await crypto.subtle.generateKey({
  name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'
}, true, ['sign', 'verify']);
const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
publicJwk.kid = 'fixture-key'; publicJwk.alg = 'RS256'; publicJwk.use = 'sig';
const publicSpki = Buffer.from(await crypto.subtle.exportKey('spki', keyPair.publicKey));
const publicPem = `-----BEGIN PUBLIC KEY-----\n${publicSpki.toString('base64').match(/.{1,64}/g)?.join('\n')}\n-----END PUBLIC KEY-----`;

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

async function officialCrazyToken(subject: string, gameId: string, overrides: Record<string, unknown> = {}, signingKey = keyPair.privateKey) {
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify({ userId: subject, gameId, username: 'FixtureUser', exp: now + 3600, iat: now - 1, ...overrides }));
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', signingKey, new TextEncoder().encode(`${header}.${payload}`));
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
await applyAllMigrations(db, root);
const timestamp = Date.now();
await db.batch([
  db.prepare(`INSERT INTO leaderboard_rules VALUES (?, ?, ?, ?, NULL)`).bind(DYNASTY_RANKING_RULES_VERSION, 'standard', '{}', timestamp),
  db.prepare(`INSERT INTO leaderboard_rules VALUES (?, ?, ?, ?, NULL)`).bind(DYNASTY_RANKING_RULES_VERSION, 'challenge', '{}', timestamp),
  db.prepare(`INSERT INTO players VALUES (?, ?, ?, ?)`).bind('player-firebase', timestamp, timestamp, 'active'),
  db.prepare(`INSERT INTO players VALUES (?, ?, ?, ?)`).bind('player-crazy', timestamp, timestamp, 'active'),
  db.prepare(`INSERT INTO players VALUES (?, ?, ?, ?)`).bind('player-admin', timestamp, timestamp, 'active'),
  db.prepare(`INSERT INTO player_identities VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind('identity-firebase', 'player-firebase', 'firebase', 'demo-dachikingdom-spa', 'firebase-user', 'Firebase 玩家', timestamp, timestamp),
  db.prepare(`INSERT INTO player_identities VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind('identity-crazy', 'player-crazy', 'crazygames', 'fixture:test', 'crazy-user', 'Crazy 玩家', timestamp, timestamp),
  db.prepare(`INSERT INTO player_identities VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind('identity-admin', 'player-admin', 'firebase', 'demo-dachikingdom-spa', 'admin-user', '公告管理員', timestamp, timestamp),
  db.prepare(`INSERT INTO admins VALUES (?, ?, ?, ?, NULL)`).bind('identity-admin', 'announcement_admin', 1, timestamp)
]);

for (let index = 1; index <= 60; index += 1) {
  const id = `dynasty-${String(index).padStart(3, '0')}`;
  const owner = index === 1 ? 'identity-firebase' : index === 2 ? 'identity-crazy' : 'identity-firebase';
  await db.batch([
    db.prepare(`INSERT INTO dynasties
      (id,owner_identity_id,mode,rules_version,name,emperor_name,era_name,public_detail_json,source,source_key,verification_status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id, owner, 'standard', DYNASTY_RANKING_RULES_VERSION, `測試王朝 ${index}`, `皇帝 ${index}`, `年號 ${index}`, JSON.stringify({ years: index }), 'fixture', id, 'historical', timestamp, timestamp),
    db.prepare(`INSERT INTO dynasty_search_terms VALUES (?, ?)`).bind(`測試王朝 ${index}`.toLocaleLowerCase('zh-Hant'), id),
    db.prepare(`INSERT INTO leaderboard_entries
      (id,dynasty_id,mode,metric,rules_version,score_value,tie_value,achieved_at,sort_primary,sort_secondary,rank_position,rank_snapshot_version,verification_status,source,source_record_id,detail_json,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(`entry-${index}`, id, 'standard', 'TREASURY', DYNASTY_RANKING_RULES_VERSION,
        100000 - index, 0, timestamp + index, -(100000-index), 0, index, 1, index % 2 ? 'historical' : 'verified', 'fixture', `record-${index}`, '{}', timestamp)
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
  assert.equal(capabilityBody.data.rankedWrites, false); assert.equal(capabilityBody.data.rankedVerification, false);
  assert.equal(capabilityBody.data.announcementAdminWrites, true);
  assert.equal(capabilityBody.data.nineMetrics.length, 9);

  const firstPage = await call(`/api/v1/leaderboards?mode=standard&metric=TREASURY&rulesVersion=${DYNASTY_RANKING_RULES_VERSION}&limit=20`);
  const firstBody = await firstPage.json() as any;
  assert.equal(firstBody.data.length, 20); assert.equal(firstBody.data[0].rank, 1); assert.ok(firstBody.meta.nextCursor);
  const secondBody = await (await call(`/api/v1/leaderboards?mode=standard&metric=TREASURY&rulesVersion=${DYNASTY_RANKING_RULES_VERSION}&limit=20&cursor=${firstBody.meta.nextCursor}`)).json() as any;
  assert.equal(secondBody.data[0].rank, 21);
  const searchBody = await (await call(`/api/v1/leaderboards?mode=standard&metric=TREASURY&rulesVersion=${DYNASTY_RANKING_RULES_VERSION}&search=%E6%B8%AC%E8%A9%A6%E7%8E%8B%E6%9C%9D%201&limit=50`)).json() as any;
  assert.ok(searchBody.data.length > 0); assert.ok(searchBody.data.every((item: any) => String(item.dynastyName).startsWith('測試王朝 1')));
  assert.equal((await call(`/api/v1/leaderboards?mode=standard&metric=CHALLENGE&rulesVersion=${DYNASTY_RANKING_RULES_VERSION}`)).status, 400);
  const emptyRanking = await (await call(`/api/v1/leaderboards?mode=standard&metric=UNITY&rulesVersion=${DYNASTY_RANKING_RULES_VERSION}`)).json() as any;
  assert.deepEqual(emptyRanking.data, []);

  const dynasty = await (await call('/api/v1/dynasties/dynasty-001')).json() as any;
  assert.equal(dynasty.data.publicDetail.years, 1);
  assert.equal(dynasty.data.ownerIdentityId, undefined);
  const history = await (await call('/api/v1/dynasties/dynasty-001/history')).json() as any;
  assert.equal(history.data[0].metric, 'TREASURY');
  assert.equal(history.data[0].verificationStatus, 'historical');
  assert.equal(history.data[0].detailJson, undefined);
  const avatar = await (await call('/api/v1/dynasties/dynasty-001/avatar')).json() as any;
  assert.equal(avatar.data.avatarData, 'fixture-avatar');
  const announcementsResponse = await call('/api/v1/announcements');
  assert.match(announcementsResponse.headers.get('cache-control') || '', /max-age=60/);
  const announcements = await announcementsResponse.json() as any;
  assert.deepEqual(announcements.data.map((item: any) => item.id), ['published']);

  const firebaseBearer = await firebaseToken('firebase-user');
  const myFirebase = await (await call(`/api/v1/leaderboards/me?rulesVersion=${DYNASTY_RANKING_RULES_VERSION}`, { headers: { authorization: `Bearer ${firebaseBearer}` } })).json() as any;
  assert.ok(myFirebase.data.some((item: any) => item.dynastyId === 'dynasty-001'));
  const crazyBearer = await crazyToken('crazy-user', fixtureSecret);
  const myCrazy = await (await call(`/api/v1/leaderboards/me?rulesVersion=${DYNASTY_RANKING_RULES_VERSION}`, { headers: { authorization: `Bearer ${crazyBearer}` } })).json() as any;
  assert.deepEqual(myCrazy.data.map((item: any) => item.dynastyId), ['dynasty-002']);
  assert.equal((await call(`/api/v1/leaderboards/me?rulesVersion=${DYNASTY_RANKING_RULES_VERSION}`)).status, 401);

  const rejectedWrite = await call('/api/v1/leaderboards/submit', { method: 'POST', headers: { authorization: `Bearer ${firebaseBearer}` }, body: '{}' });
  assert.equal(rejectedWrite.status, 403);
  assert.equal((await rejectedWrite.json() as any).error.code, 'UNVERIFIED_RANK_SUBMISSION_BLOCKED');
  assert.equal((await call('/api/v1/admin/announcements', { method: 'POST', body: '{}' })).status, 401);
  assert.equal((await call('/api/v1/admin/announcements/capability', { headers: { authorization: `Bearer ${firebaseBearer}` } })).status, 200);
  const deniedCapability = await (await call('/api/v1/admin/announcements/capability', { headers: { authorization: `Bearer ${firebaseBearer}` } })).json() as any;
  assert.equal(deniedCapability.data.allowed, false);
  const deniedAdminWrite = await call('/api/v1/admin/announcements', { method: 'POST',
    headers: { authorization: `Bearer ${firebaseBearer}`, 'content-type': 'application/json' },
    body: JSON.stringify({ title:'偽造公告', body:'一般玩家不可寫入', status:'published' }) });
  assert.equal(deniedAdminWrite.status, 403);
  const adminBearer = await firebaseToken('admin-user');
  const adminCapability = await (await call('/api/v1/admin/announcements/capability', { headers: { authorization: `Bearer ${adminBearer}` } })).json() as any;
  assert.equal(adminCapability.data.allowed, true);
  const createKey = 'announcement-create-0001';
  const createBody = JSON.stringify({ title:'安全公告', body:'<script>alert(1)</script> 純文字', status:'published', pinned:true });
  const createdResponse = await call('/api/v1/admin/announcements', { method:'POST',
    headers:{ authorization:`Bearer ${adminBearer}`, 'content-type':'application/json', 'idempotency-key':createKey },
    body:createBody });
  assert.equal(createdResponse.status, 201);
  const createdAnnouncement = (await createdResponse.json() as any).data;
  assert.match(createdAnnouncement.id, /^announcement_/);
  const replayedCreate = await call('/api/v1/admin/announcements', { method:'POST',
    headers:{ authorization:`Bearer ${adminBearer}`, 'content-type':'application/json', 'idempotency-key':createKey },
    body:createBody });
  assert.equal(replayedCreate.status, 201);
  assert.equal(replayedCreate.headers.get('idempotency-replayed'), 'true');
  assert.equal((await replayedCreate.json() as any).data.id, createdAnnouncement.id);
  const duplicateCount = await db.prepare('SELECT COUNT(*) AS count FROM announcements WHERE id = ?')
    .bind(createdAnnouncement.id).first<any>();
  assert.equal(Number(duplicateCount?.count), 1);
  const mismatchedReplay = await call('/api/v1/admin/announcements', { method:'POST',
    headers:{ authorization:`Bearer ${adminBearer}`, 'content-type':'application/json', 'idempotency-key':createKey },
    body:JSON.stringify({ title:'不同公告', body:'不得共用冪等鍵', status:'draft' }) });
  assert.equal(mismatchedReplay.status, 409);
  assert.equal((await mismatchedReplay.json() as any).error.code, 'IDEMPOTENCY_KEY_REUSED');
  const publicAfterCreate = await (await call('/api/v1/announcements')).json() as any;
  assert.ok(publicAfterCreate.data.some((item: any) => item.id === createdAnnouncement.id && item.body.includes('<script>')),
    '公告 API 應保存純文字，前端以 React text node 安全呈現');
  const adminList = await (await call('/api/v1/admin/announcements', { headers:{ authorization:`Bearer ${adminBearer}` } })).json() as any;
  assert.ok(adminList.data.some((item: any) => item.id === createdAnnouncement.id));
  const updatedResponse = await call(`/api/v1/admin/announcements/${createdAnnouncement.id}`, { method:'PUT',
    headers:{ authorization:`Bearer ${adminBearer}`, 'content-type':'application/json' },
    body:JSON.stringify({ title:'更新公告', body:'更新內容', status:'draft', pinned:false }) });
  assert.equal(updatedResponse.status, 200);
  assert.equal((await call(`/api/v1/admin/announcements/${createdAnnouncement.id}`, { method:'DELETE',
    headers:{ authorization:`Bearer ${adminBearer}` } })).status, 200);
  const auditCount = await db.prepare(`SELECT COUNT(*) AS count FROM admin_audit_log WHERE actor_identity_id='identity-admin'`).first<any>();
  assert.equal(Number(auditCount?.count), 3);

  const authEnv = {
    FIREBASE_PROJECT_IDS: 'demo-dachikingdom-spa', FIREBASE_JWKS_JSON: JSON.stringify({ keys: [publicJwk] }),
    APP_ENV: 'test', MOCK_AUTH_ENABLED: 'true', MOCK_AUTH_SECRET: fixtureSecret
  } as Env;
  const verifiedFirebase = await verifyFirebaseIdToken(firebaseBearer, authEnv, now);
  assert.equal(verifiedFirebase.platform, 'firebase'); assert.equal(verifiedFirebase.identityNamespace, 'demo-dachikingdom-spa');
  assert.equal(verifiedFirebase.authProvider, 'google.com'); assert.equal(verifiedFirebase.rankedEligible, true);
  const anonymousBearer = await firebaseToken('anonymous-user', { firebase: { sign_in_provider: 'anonymous' } });
  assert.equal((await verifyFirebaseIdToken(anonymousBearer, authEnv, now)).rankedEligible, false);
  const anonymousAdmin = await (await call('/api/v1/admin/announcements/capability', { headers:{ authorization:`Bearer ${anonymousBearer}` } })).json() as any;
  assert.equal(anonymousAdmin.data.allowed, false);
  const fixtureAdmin = await (await call('/api/v1/admin/announcements/capability', { headers:{ authorization:`Bearer ${crazyBearer}` } })).json() as any;
  assert.equal(fixtureAdmin.data.allowed, false);
  const sameUidOtherProject = await firebaseToken('firebase-user', { aud: 'daqingkingdom-spa-test', iss: 'https://securetoken.google.com/daqingkingdom-spa-test' });
  const multiProjectEnv = { ...authEnv, FIREBASE_PROJECT_IDS: 'demo-dachikingdom-spa,daqingkingdom-spa-test' };
  assert.notEqual((await verifyFirebaseIdToken(sameUidOtherProject, multiProjectEnv, now)).actorKey, verifiedFirebase.actorKey);
  const attackerKeys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const forgedSignature = await firebaseToken('firebase-user', {}, attackerKeys.privateKey);
  const wrongAudience = await firebaseToken('firebase-user', { aud: 'production-project', iss: 'https://securetoken.google.com/production-project' });
  const missingSubject = await firebaseToken('', {});
  const expiredToken = await firebaseToken('firebase-user', { exp: now - 1 });
  const stringExpiry = await firebaseToken('firebase-user', { exp: String(now + 3600) });
  const missingProvider = await firebaseToken('firebase-user', { firebase: {} });
  const tamperedParts = firebaseBearer.split('.');
  tamperedParts[2] = `${tamperedParts[2][0] === 'A' ? 'B' : 'A'}${tamperedParts[2].slice(1)}`;
  await assert.rejects(() => verifyFirebaseIdToken(tamperedParts.join('.'), authEnv, now), (error: ApiError) => error.code === 'INVALID_ID_TOKEN_SIGNATURE');
  await assert.rejects(() => verifyFirebaseIdToken(forgedSignature, authEnv, now), (error: ApiError) => error.code === 'INVALID_ID_TOKEN_SIGNATURE');
  await assert.rejects(() => verifyFirebaseIdToken(wrongAudience, authEnv, now), (error: ApiError) => error.code === 'INVALID_ID_TOKEN_AUDIENCE');
  await assert.rejects(() => verifyFirebaseIdToken(missingSubject, authEnv, now), (error: ApiError) => error.code === 'INVALID_ID_TOKEN_SUBJECT');
  await assert.rejects(() => verifyFirebaseIdToken(expiredToken, authEnv, now), (error: ApiError) => error.code === 'ID_TOKEN_EXPIRED');
  await assert.rejects(() => verifyFirebaseIdToken(stringExpiry, authEnv, now), (error: ApiError) => error.code === 'ID_TOKEN_EXPIRED');
  await assert.rejects(() => verifyFirebaseIdToken(missingProvider, authEnv, now), (error: ApiError) => error.code === 'INVALID_FIREBASE_PROVIDER');
  await assert.rejects(() => verifyFirebaseIdToken(firebaseBearer, { ...authEnv, APP_ENV: 'production' }, now),
    (error: ApiError) => error.code === 'TEST_JWKS_FORBIDDEN');
  const remoteAuthEnv = { ...authEnv, FIREBASE_JWKS_JSON: undefined };
  resetJwksCacheForTests(); let failedJwksFetches = 0;
  const failedFetcher = (async() => { failedJwksFetches += 1; return new Response('{}', { status:503 }); }) as typeof fetch;
  await assert.rejects(() => verifyFirebaseIdToken(firebaseBearer, remoteAuthEnv, now, failedFetcher),
    (error: ApiError) => error.code === 'IDENTITY_PROVIDER_UNAVAILABLE');
  await assert.rejects(() => verifyFirebaseIdToken(firebaseBearer, remoteAuthEnv, now, failedFetcher),
    (error: ApiError) => error.code === 'IDENTITY_PROVIDER_UNAVAILABLE');
  assert.equal(failedJwksFetches, 1);
  resetJwksCacheForTests(); let cachedJwksFetches = 0;
  const successfulFetcher = (async() => { cachedJwksFetches += 1; return Response.json({ keys:[publicJwk] }); }) as typeof fetch;
  await verifyFirebaseIdToken(firebaseBearer, remoteAuthEnv, now, successfulFetcher);
  await verifyFirebaseIdToken(firebaseBearer, remoteAuthEnv, now, successfulFetcher);
  assert.equal(cachedJwksFetches, 1);
  await assert.rejects(() => authenticate(new Request('http://local', { headers: { authorization: `Bearer ${crazyBearer}` } }),
    { ...authEnv, APP_ENV: 'production', MOCK_AUTH_ENABLED: 'false' }), (error: ApiError) => error.code === 'MOCK_IDENTITY_FORBIDDEN');
  await assert.rejects(() => authenticate(new Request('http://local', { headers: { authorization: 'CrazyGames placeholder.jwt.token' } }),
    authEnv), (error: ApiError) => error.code === 'CRAZYGAMES_AUTH_NOT_CONFIGURED');
  const officialCrazy = await officialCrazyToken('official-crazy-user', 'fixture-game-id');
  const crazyEnv = { ...authEnv, CRAZYGAMES_GAME_ID: 'fixture-game-id', CRAZYGAMES_JWKS_JSON: undefined,
    CRAZYGAMES_PUBLIC_KEY_JSON: JSON.stringify({ publicKey: publicPem }) };
  assert.equal((await verifyCrazyGamesToken(officialCrazy, crazyEnv)).subject, 'official-crazy-user');
  await assert.rejects(() => verifyCrazyGamesToken(officialCrazy, { ...crazyEnv, CRAZYGAMES_GAME_ID: 'another-game' }),
    (error: ApiError) => error.code === 'INVALID_CRAZYGAMES_GAME');
  const invalidCrazyIssuedAt = await officialCrazyToken('official-crazy-user', 'fixture-game-id', { iat: 'invalid' });
  await assert.rejects(() => verifyCrazyGamesToken(invalidCrazyIssuedAt, crazyEnv),
    (error: ApiError) => error.code === 'INVALID_CRAZYGAMES_ISSUED_AT');
  await assert.rejects(() => verifyCrazyGamesToken(officialCrazy, { ...crazyEnv, APP_ENV: 'production' }),
    (error: ApiError) => error.code === 'TEST_PUBLIC_KEY_FORBIDDEN');
  resetJwksCacheForTests(); let crazyKeyFetches = 0;
  const crazyKeyFetcher = (async(url: string) => {
    crazyKeyFetches += 1;
    assert.equal(url, 'https://sdk.crazygames.com/publicKey.json');
    return Response.json({ publicKey: publicPem });
  }) as typeof fetch;
  const remoteCrazyEnv = { ...crazyEnv, CRAZYGAMES_PUBLIC_KEY_JSON: undefined, APP_ENV: 'production' as const };
  await verifyCrazyGamesToken(officialCrazy, remoteCrazyEnv, crazyKeyFetcher);
  await verifyCrazyGamesToken(officialCrazy, remoteCrazyEnv, crazyKeyFetcher);
  assert.equal(crazyKeyFetches, 1);
  const rotatedKeys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const rotatedSpki = Buffer.from(await crypto.subtle.exportKey('spki', rotatedKeys.publicKey));
  const rotatedPem = `-----BEGIN PUBLIC KEY-----\n${rotatedSpki.toString('base64').match(/.{1,64}/g)?.join('\n')}\n-----END PUBLIC KEY-----`;
  const rotatedToken = await officialCrazyToken('rotated-user', 'fixture-game-id', {}, rotatedKeys.privateKey);
  resetJwksCacheForTests(); let rotationFetches = 0;
  const rotationFetcher = (async() => Response.json({ publicKey: ++rotationFetches === 1 ? publicPem : rotatedPem })) as typeof fetch;
  assert.equal((await verifyCrazyGamesToken(rotatedToken, remoteCrazyEnv, rotationFetcher)).subject, 'rotated-user');
  assert.equal(rotationFetches, 2, 'CrazyGames key rotation must force one bounded refresh after signature failure');

  const idempotencyInput = { actorKey: 'actor:test', endpoint: '/submit', key: 'request-0001', requestHash: 'a', now: timestamp };
  const parallelClaims = await Promise.all(Array.from({ length: 8 }, () => claimIdempotency(db, idempotencyInput)));
  assert.equal(parallelClaims.filter(value => value === 'claimed').length, 1);
  assert.ok(parallelClaims.filter(value => value === 'processing').length >= 1);
  await completeIdempotency(db, { ...idempotencyInput, status: 200, responseJson: '{"ok":true}' });
  assert.equal(await claimIdempotency(db, idempotencyInput), 'replay');
  assert.deepEqual(await readIdempotencyReplay(db, idempotencyInput), { status: 200, responseJson: '{"ok":true}' });
  await assert.rejects(() => claimIdempotency(db, { actorKey: 'actor:test', endpoint: '/submit', key: 'request-0001', requestHash: 'b', now: timestamp }),
    (error: ApiError) => error.code === 'IDEMPOTENCY_KEY_REUSED');
  const retryInput = { actorKey: 'actor:test', endpoint: '/submit', key: 'request-retry', requestHash: 'retry-hash', now: timestamp };
  assert.equal(await claimIdempotency(db, retryInput), 'claimed');
  await failIdempotency(db, { ...retryInput, code: 'UPSTREAM_TIMEOUT' });
  assert.equal(await claimIdempotency(db, { ...retryInput, now: timestamp + 1 }), 'recovered');
  const leaseInput = { actorKey: 'actor:test', endpoint: '/submit', key: 'request-lease', requestHash: 'lease-hash', now: timestamp, leaseMs: 1000 };
  assert.equal(await claimIdempotency(db, leaseInput), 'claimed');
  assert.equal(await claimIdempotency(db, { ...leaseInput, now: timestamp + 2000 }), 'recovered');
  assert.equal((await consumeRateLimit(db, 'actor:test', 2, timestamp)).allowed, true);
  assert.equal((await consumeRateLimit(db, 'actor:test', 2, timestamp)).allowed, true);
  assert.equal((await consumeRateLimit(db, 'actor:test', 2, timestamp)).allowed, false);
  assert.equal(mapDatabaseError(new Error('D1 quota exceeded')).code, 'SERVICE_CAPACITY_EXCEEDED');

  const limiter = new BoundedRateLimiter(2, 1000);
  limiter.consume('a', 2, 0); limiter.consume('b', 2, 1); limiter.consume('c', 2, 2);
  assert.equal(limiter.size, 2);
  assert.equal(publicRateKey(new Request('https://example.test', { headers: { origin: 'https://attacker.test', 'cf-connecting-ip': '203.0.113.1' } }), 'test'), 'test:203.0.113.1');

  const peaks = mergeHistoricalPeaks([
    { source: 'gas_legacy', sourceRecordId: 'a', dynastyKey: 'same', metric: 'TREASURY', rulesVersion: 'old', value: 100, achievedAt: 2 },
    { source: 'firestore_dynasty', sourceRecordId: 'b', dynastyKey: 'same', metric: 'TREASURY', rulesVersion: 'old', value: 200, achievedAt: 3 },
    { source: 'gas_dynasty', sourceRecordId: 'c', dynastyKey: 'same', metric: 'UNITY', rulesVersion: 'old', value: 12, achievedAt: 4 },
    { source: 'firestore_legacy', sourceRecordId: 'd', dynastyKey: 'same', metric: 'UNITY', rulesVersion: 'old', value: 10, achievedAt: 5 }
  ]);
  assert.equal(peaks.find(item => item.metric === 'TREASURY')?.value, 200);
  assert.equal(peaks.find(item => item.metric === 'UNITY')?.value, 10);
  assert.ok(peaks.every(item => item.verificationStatus === 'historical'));
  const converted = convertHistoricalFixtures([
    { source:'gas_legacy',sourceRecordId:'gas-old-1',dynastyKey:'shared-dynasty',rulesVersion:'legacy-v1',achievedAt:1,
      scores:{ TREASURY:100, UNITY:{value:12,achievedAt:2} } },
    { source:'gas_dynasty',sourceRecordId:'gas-dynasty-1',dynastyKey:'shared-dynasty',rulesVersion:'legacy-v1',achievedAt:3,
      scores:{ TREASURY:200 } },
    { source:'firestore_legacy',sourceRecordId:'fs-old-1',dynastyKey:'shared-dynasty',rulesVersion:'legacy-v1',achievedAt:4,
      scores:{ UNITY:10 } },
    { source:'firestore_dynasty',sourceRecordId:'fs-dynasty-1',dynastyKey:'shared-dynasty',rulesVersion:'legacy-v1',achievedAt:5,
      scores:{ FOREIGN:{value:2,tieValue:8} } }
  ]);
  const convertedPeaks = mergeHistoricalPeaks(converted);
  assert.equal(converted.length, 5);
  assert.equal(convertedPeaks.find(item => item.metric === 'TREASURY')?.value, 200);
  assert.equal(convertedPeaks.find(item => item.metric === 'UNITY')?.value, 10);
  assert.ok(convertedPeaks.every(item => item.verificationStatus === 'historical'));
  const tiePeaks = mergeHistoricalPeaks([
    { source:'gas_legacy',sourceRecordId:'early',dynastyKey:'tie',metric:'TREASURY',rulesVersion:'old',value:100,tieValue:1,achievedAt:1 },
    { source:'gas_dynasty',sourceRecordId:'late',dynastyKey:'tie',metric:'TREASURY',rulesVersion:'old',value:100,tieValue:99,achievedAt:2 }
  ]);
  assert.equal(tiePeaks[0].sourceRecordId, 'early');
  const baseRecord: any = { dynastyId:'dynasty_a', mode:'challenge', campaignRulesVersion:1, dynastyYears:12,
    challengePoints:9, firstUnification:{value:8,at:30}, treasury:{value:5000,at:20}, minister:{value:200,at:20},
    child:{value:180,at:20}, reign:{value:12,at:20}, foreign:{countries:['a','b'],stages:['a:1'],at:20},
    endless:{value:9,at:20}, merit:{total:700,at:20}, challengeResult:{score:300,at:20} };
  assert.deepEqual(['UNITY','TREASURY','MINISTER','CHILD','REIGN','FOREIGN','ENDLESS','MERIT','CHALLENGE'].map(metric =>
    rankingValue(baseRecord, metric as any)), [8,5000,200,180,12,2,9,700,300]);
  assert.ok(isCurrentCampaignEligible(baseRecord, 'CHALLENGE'));
  assert.ok(!isCurrentCampaignEligible({ ...baseRecord, campaignRulesVersion:0 }, 'TREASURY'));
  assert.ok(compareRankingRecords(baseRecord, { ...baseRecord, dynastyId:'dynasty_b', foreign:{...baseRecord.foreign,stages:[]} }, 'FOREIGN') < 0);
  assert.deepEqual(calculateChallengeScore({ totalStages:25,progress:25,dynastyYears:12,treasury:5000,population:6000,
    army:300,stability:100,tech:17,firstUnification:true,foreignCountries:2,challengePoints:9 }), { score:287,base:215.1,multiplier:4/3 });
  const gasContext: any = {};
  vm.createContext(gasContext);
  const intBlock = gasRankingSource.slice(gasRankingSource.indexOf('function dynastyRankInt_'), gasRankingSource.indexOf('function dynastyRankText_'));
  const roundBlock = gasRankingSource.slice(gasRankingSource.indexOf('function dynastyRankRound_'), gasRankingSource.indexOf('function dynastyRankCampaignRules_'));
  const challengeBlock = gasRankingSource.slice(gasRankingSource.indexOf('function dynastyRankChallenge_'), gasRankingSource.indexOf('function dynastyRankNormalize_'));
  vm.runInContext(`${intBlock}\n${roundBlock}\n${challengeBlock}\nglobalThis.challenge=dynastyRankChallenge_;`, gasContext);
  const gasChallenge = gasContext.challenge({ mode:'challenge', dynastyYears:12, challengePoints:9,
    treasury:{value:5000}, firstUnification:{value:8}, foreign:{countries:['a','b']},
    challenge:{totalStages:25,progress:25,population:6000,army:300,stability:100,tech:17} });
  assert.deepEqual(JSON.parse(JSON.stringify(gasChallenge)), calculateChallengeScore({ totalStages:25,progress:25,dynastyYears:12,
    treasury:5000,population:6000,army:300,stability:100,tech:17,firstUnification:true,foreignCountries:2,challengePoints:9 }));

  const oversized = await call('/api/v1/dynasties', { method: 'POST', headers: { authorization: `Bearer ${firebaseBearer}` }, body: 'x'.repeat(70_000) });
  assert.equal(oversized.status, 413);
  const chunked = new ReadableStream<Uint8Array>({ start(controller) {
    controller.enqueue(new Uint8Array(40_000)); controller.enqueue(new Uint8Array(30_000)); controller.close();
  }});
  const chunkedRequest = new Request('http://local/upload', { method:'POST', body:chunked, duplex:'half' } as RequestInit & { duplex:'half' });
  assert.equal(chunkedRequest.headers.has('content-length'), false);
  await assert.rejects(() => assertRequestSize(chunkedRequest), (error: ApiError) => error.code === 'REQUEST_TOO_LARGE');
  const forbiddenOrigin = await mf.dispatchFetch('http://localhost/api/v1/capabilities', { headers: { origin: 'https://evil.example' } });
  assert.equal(forbiddenOrigin.headers.get('access-control-allow-origin'), null);

  const unavailableMf = new Miniflare({
    modules: true, scriptPath: path.join(root, 'workers/.dist/index.js'), compatibilityDate: '2026-08-06',
    d1Databases: { DB: 'phase06a-unavailable' }, bindings: {
      APP_ENV: 'test', API_VERSION: 'v1', ALLOWED_ORIGINS: 'http://localhost:5173',
      FIREBASE_PROJECT_IDS: 'demo-dachikingdom-spa', RANKED_WRITES_ENABLED: 'false', MOCK_AUTH_ENABLED: 'false'
    }
  });
  const degraded = await unavailableMf.dispatchFetch(`http://localhost/api/v1/leaderboards?mode=standard&metric=TREASURY&rulesVersion=${DYNASTY_RANKING_RULES_VERSION}`);
  assert.equal(degraded.status, 503); assert.equal((await degraded.json() as any).error.code, 'DATABASE_UNAVAILABLE');
  await unavailableMf.dispose();

  console.log('Workers contracts passed: API envelopes, bounded pagination/search, D1 migration, JWT, identity isolation, idempotency, rate limits, and write denial.');
} finally {
  await mf.dispose();
}
