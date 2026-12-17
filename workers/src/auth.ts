import { ApiError } from './http';
import type { Actor, Env } from './types';

type JwtHeader = { alg?: string; kid?: string; typ?: string };
type JwtClaims = Record<string, unknown> & {
  aud?: string; iss?: string; sub?: string; exp?: number; iat?: number; auth_time?: number;
};
type JwkSet = { keys: (JsonWebKey & { kid?: string })[] };
type CachedJwks = { value?: JwkSet; expiresAt: number; retryAfter: number; pending?: Promise<JwkSet> };

const encoder = new TextEncoder();
const jwksCache = new Map<string, CachedJwks>();
const JWKS_TTL_MS = 60 * 60 * 1000;
const JWKS_RETRY_MS = 30 * 1000;

export function resetJwksCacheForTests(): void { jwksCache.clear(); }

function decodeBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function decodeJson<T>(value: string): T {
  try {
    const parsed = JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
    return parsed as T;
  }
  catch { throw new ApiError(401, 'INVALID_ID_TOKEN', '身分權杖格式無效'); }
}

async function hashActor(platform: string, namespace: string, subject: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`${platform}\0${namespace}\0${subject}`));
  return `${platform}:${Array.from(new Uint8Array(digest)).slice(0, 16).map(byte => byte.toString(16).padStart(2, '0')).join('')}`;
}

function validateJwks(value: unknown): JwkSet {
  if (!value || typeof value !== 'object' || !Array.isArray((value as JwkSet).keys) || !(value as JwkSet).keys.length) {
    throw new ApiError(503, 'IDENTITY_PROVIDER_UNAVAILABLE', '身分提供者公開金鑰格式無效');
  }
  return value as JwkSet;
}

async function remoteJwks(url: string, fetcher: typeof fetch, force = false): Promise<JwkSet> {
  const now = Date.now();
  const cached = jwksCache.get(url);
  if (!force && cached?.value && cached.expiresAt > now) return cached.value;
  if (cached?.pending) return cached.pending;
  if (cached && cached.retryAfter > now && !cached.value) {
    throw new ApiError(503, 'IDENTITY_PROVIDER_UNAVAILABLE', '身分提供者公開金鑰暫時無法取得');
  }
  const pending = fetcher(url).then(async response => {
    if (!response.ok) throw new ApiError(503, 'IDENTITY_PROVIDER_UNAVAILABLE', '身分提供者公開金鑰暫時無法取得');
    const value = validateJwks(await response.json());
    jwksCache.set(url, { value, expiresAt: Date.now() + JWKS_TTL_MS, retryAfter: 0 });
    return value;
  }).catch(error => {
    jwksCache.set(url, { value: cached?.value, expiresAt: cached?.expiresAt || 0, retryAfter: Date.now() + JWKS_RETRY_MS });
    throw error;
  });
  jwksCache.set(url, { value: cached?.value, expiresAt: cached?.expiresAt || 0, retryAfter: 0, pending });
  return pending;
}

async function readJwks(env: Env, fixture: string | undefined, url: string, fetcher: typeof fetch): Promise<JwkSet> {
  if (fixture) {
    if (env.APP_ENV !== 'test') throw new ApiError(503, 'TEST_JWKS_FORBIDDEN', '正式環境禁止使用測試公開金鑰');
    try { return validateJwks(JSON.parse(fixture)); }
    catch (error) { if (error instanceof ApiError) throw error; throw new ApiError(503, 'TEST_JWKS_INVALID', '測試公開金鑰格式無效'); }
  }
  return remoteJwks(url, fetcher);
}

async function findJwk(env: Env, fixture: string | undefined, url: string, kid: string, fetcher: typeof fetch) {
  let jwks = await readJwks(env, fixture, url, fetcher);
  let jwk = jwks.keys.find(candidate => candidate.kid === kid && candidate.kty === 'RSA');
  if (!jwk && !fixture) {
    jwks = await remoteJwks(url, fetcher, true);
    jwk = jwks.keys.find(candidate => candidate.kid === kid && candidate.kty === 'RSA');
  }
  return jwk;
}

export async function verifyFirebaseIdToken(token: string, env: Env, nowSeconds = Math.floor(Date.now() / 1000),
  fetcher: typeof fetch = fetch): Promise<Actor> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new ApiError(401, 'INVALID_ID_TOKEN', 'Firebase ID Token 格式無效');
  const header = decodeJson<JwtHeader>(parts[0]);
  const claims = decodeJson<JwtClaims>(parts[1]);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid || (header.typ !== undefined && header.typ !== 'JWT')) throw new ApiError(401, 'INVALID_ID_TOKEN_ALGORITHM', 'Firebase 權杖演算法無效');
  const projects = env.FIREBASE_PROJECT_IDS.split(',').map(value => value.trim()).filter(Boolean);
  if (typeof claims.aud !== 'string' || !projects.includes(claims.aud)) throw new ApiError(401, 'INVALID_ID_TOKEN_AUDIENCE', 'Firebase Project ID 不在允許清單');
  if (claims.iss !== `https://securetoken.google.com/${claims.aud}`) throw new ApiError(401, 'INVALID_ID_TOKEN_ISSUER', 'Firebase issuer 無效');
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) throw new ApiError(401, 'INVALID_ID_TOKEN_SUBJECT', 'Firebase subject 無效');
  if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp) || claims.exp <= nowSeconds) throw new ApiError(401, 'ID_TOKEN_EXPIRED', 'Firebase 權杖已過期');
  if (typeof claims.iat !== 'number' || !Number.isFinite(claims.iat) || claims.iat > nowSeconds + 60 || claims.iat > claims.exp) throw new ApiError(401, 'INVALID_ID_TOKEN_ISSUED_AT', 'Firebase iat 無效');
  if (typeof claims.auth_time !== 'number' || !Number.isFinite(claims.auth_time) || claims.auth_time > nowSeconds + 60 || claims.auth_time > claims.iat + 60) throw new ApiError(401, 'INVALID_ID_TOKEN_AUTH_TIME', 'Firebase auth_time 無效');
  const firebase = claims.firebase;
  const provider = firebase && typeof firebase === 'object' && !Array.isArray(firebase) ? (firebase as Record<string, unknown>).sign_in_provider : undefined;
  if (typeof provider !== 'string' || !provider || provider.length > 64) throw new ApiError(401, 'INVALID_FIREBASE_PROVIDER', 'Firebase 登入提供者無效');
  const jwk = await findJwk(env, env.FIREBASE_JWKS_JSON,
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com', header.kid, fetcher);
  if (!jwk) throw new ApiError(401, 'UNKNOWN_ID_TOKEN_KEY', 'Firebase 簽章金鑰無效');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const signature = decodeBase64Url(parts[2]);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature.buffer as ArrayBuffer,
    encoder.encode(`${parts[0]}.${parts[1]}`));
  if (!valid) throw new ApiError(401, 'INVALID_ID_TOKEN_SIGNATURE', 'Firebase 簽章驗證失敗');
  return { platform: 'firebase', subject: claims.sub, identityNamespace: claims.aud,
    actorKey: await hashActor('firebase', claims.aud, claims.sub), tokenType: 'firebase',
    authProvider: provider, rankedEligible: provider !== 'anonymous' };
}

export async function verifyCrazyGamesToken(token: string, env: Env,
  fetcher: typeof fetch = fetch): Promise<Actor> {
  if (!env.CRAZYGAMES_GAME_ID) {
    throw new ApiError(501, 'CRAZYGAMES_AUTH_NOT_CONFIGURED', '尚未取得正式 CrazyGames Game ID 與驗證設定');
  }
  const parts = token.split('.');
  if (parts.length !== 3) throw new ApiError(401, 'INVALID_CRAZYGAMES_TOKEN', 'CrazyGames token 格式無效');
  const header = decodeJson<JwtHeader>(parts[0]);
  const claims = decodeJson<JwtClaims & { userId?: string; gameId?: string }>(parts[1]);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid || (header.typ !== undefined && header.typ !== 'JWT')) throw new ApiError(401, 'INVALID_CRAZYGAMES_ALGORITHM', 'CrazyGames token 演算法無效');
  if (typeof claims.userId !== 'string' || !claims.userId || claims.userId.length > 128) throw new ApiError(401, 'INVALID_CRAZYGAMES_SUBJECT', 'CrazyGames userId 無效');
  if (claims.gameId !== env.CRAZYGAMES_GAME_ID) throw new ApiError(401, 'INVALID_CRAZYGAMES_GAME', 'CrazyGames token 不屬於本遊戲');
  if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp) || claims.exp <= Math.floor(Date.now() / 1000)) throw new ApiError(401, 'CRAZYGAMES_TOKEN_EXPIRED', 'CrazyGames token 已過期');
  const jwk = await findJwk(env, env.CRAZYGAMES_JWKS_JSON,
    'https://userportal.crazygames.com/.well-known/jwks.json', header.kid, fetcher);
  if (!jwk) throw new ApiError(401, 'UNKNOWN_CRAZYGAMES_KEY', 'CrazyGames 簽章金鑰無效');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const signature = decodeBase64Url(parts[2]);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature.buffer as ArrayBuffer,
    encoder.encode(`${parts[0]}.${parts[1]}`));
  if (!valid) throw new ApiError(401, 'INVALID_CRAZYGAMES_SIGNATURE', 'CrazyGames token 簽章驗證失敗');
  return { platform: 'crazygames', subject: claims.userId, identityNamespace: env.CRAZYGAMES_GAME_ID,
    actorKey: await hashActor('crazygames', env.CRAZYGAMES_GAME_ID, claims.userId), tokenType: 'crazygames',
    authProvider: 'crazygames', rankedEligible: true };
}

async function verifyCrazyGamesFixture(token: string, env: Env): Promise<Actor> {
  if (env.APP_ENV !== 'test' || env.MOCK_AUTH_ENABLED !== 'true') {
    throw new ApiError(401, 'MOCK_IDENTITY_FORBIDDEN', 'Mock 身分不得用於非測試環境');
  }
  if (!env.MOCK_AUTH_SECRET) throw new ApiError(503, 'MOCK_AUTH_NOT_CONFIGURED', '測試 fixture 尚未設定');
  const [prefix, subject, signature] = token.split(':');
  const expectedData = `${prefix}:${subject}`;
  const key = await crypto.subtle.importKey('raw', encoder.encode(env.MOCK_AUTH_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(expectedData)));
  const actual = signature ? decodeBase64Url(signature) : new Uint8Array();
  let diff = expected.length ^ actual.length;
  for (let index = 0; index < Math.max(expected.length, actual.length); index += 1) diff |= (expected[index] || 0) ^ (actual[index] || 0);
  if (prefix !== 'cgtest' || !subject || diff !== 0) throw new ApiError(401, 'INVALID_CRAZYGAMES_FIXTURE', 'CrazyGames 測試 fixture 無效');
  const namespace=`fixture:${env.APP_ENV}`;
  return { platform: 'crazygames', subject, identityNamespace: namespace,
    actorKey: await hashActor('crazygames', namespace, subject), tokenType: 'crazygames-fixture',
    authProvider: 'fixture', rankedEligible: false };
}

export async function authenticate(request: Request, env: Env, required = true): Promise<Actor | null> {
  const authorization = request.headers.get('authorization') || '';
  if (authorization.startsWith('CrazyGames ')) return verifyCrazyGamesToken(authorization.slice(11).trim(), env);
  if (!authorization.startsWith('Bearer ')) {
    if (!required) return null;
    throw new ApiError(401, 'AUTH_REQUIRED', '此 API 需要身分驗證');
  }
  const token = authorization.slice(7).trim();
  if (token.startsWith('cgtest:')) return verifyCrazyGamesFixture(token, env);
  return verifyFirebaseIdToken(token, env);
}
