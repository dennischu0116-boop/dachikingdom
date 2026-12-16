import { ApiError } from './http';
import type { Actor, Env } from './types';

type JwtHeader = { alg?: string; kid?: string; typ?: string };
type JwtClaims = Record<string, unknown> & {
  aud?: string; iss?: string; sub?: string; exp?: number; iat?: number; auth_time?: number;
};
type JwkSet = { keys: (JsonWebKey & { kid?: string })[] };

const encoder = new TextEncoder();

function decodeBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function decodeJson<T>(value: string): T {
  try { return JSON.parse(new TextDecoder().decode(decodeBase64Url(value))) as T; }
  catch { throw new ApiError(401, 'INVALID_ID_TOKEN', '身分權杖格式無效'); }
}

async function hashActor(platform: string, subject: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(`${platform}\0${subject}`));
  return `${platform}:${Array.from(new Uint8Array(digest)).slice(0, 16).map(byte => byte.toString(16).padStart(2, '0')).join('')}`;
}

export async function verifyFirebaseIdToken(token: string, env: Env, nowSeconds = Math.floor(Date.now() / 1000),
  fetcher: typeof fetch = fetch): Promise<Actor> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new ApiError(401, 'INVALID_ID_TOKEN', 'Firebase ID Token 格式無效');
  const header = decodeJson<JwtHeader>(parts[0]);
  const claims = decodeJson<JwtClaims>(parts[1]);
  if (header.alg !== 'RS256' || !header.kid) throw new ApiError(401, 'INVALID_ID_TOKEN_ALGORITHM', 'Firebase 權杖演算法無效');
  const projects = env.FIREBASE_PROJECT_IDS.split(',').map(value => value.trim()).filter(Boolean);
  if (!claims.aud || !projects.includes(claims.aud)) throw new ApiError(401, 'INVALID_ID_TOKEN_AUDIENCE', 'Firebase Project ID 不在允許清單');
  if (claims.iss !== `https://securetoken.google.com/${claims.aud}`) throw new ApiError(401, 'INVALID_ID_TOKEN_ISSUER', 'Firebase issuer 無效');
  if (!claims.sub || claims.sub.length > 128) throw new ApiError(401, 'INVALID_ID_TOKEN_SUBJECT', 'Firebase subject 無效');
  if (!Number.isFinite(claims.exp) || Number(claims.exp) <= nowSeconds) throw new ApiError(401, 'ID_TOKEN_EXPIRED', 'Firebase 權杖已過期');
  if (!Number.isFinite(claims.iat) || Number(claims.iat) > nowSeconds + 60) throw new ApiError(401, 'INVALID_ID_TOKEN_ISSUED_AT', 'Firebase iat 無效');
  if (!Number.isFinite(claims.auth_time) || Number(claims.auth_time) > nowSeconds + 60) throw new ApiError(401, 'INVALID_ID_TOKEN_AUTH_TIME', 'Firebase auth_time 無效');
  const jwks: JwkSet = env.FIREBASE_JWKS_JSON ? JSON.parse(env.FIREBASE_JWKS_JSON) :
    await fetcher('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
      .then(async response => {
        if (!response.ok) throw new ApiError(503, 'IDENTITY_PROVIDER_UNAVAILABLE', 'Firebase 公開金鑰暫時無法取得');
        return response.json() as Promise<JwkSet>;
      });
  const jwk = jwks.keys.find(candidate => candidate.kid === header.kid && candidate.kty === 'RSA');
  if (!jwk) throw new ApiError(401, 'UNKNOWN_ID_TOKEN_KEY', 'Firebase 簽章金鑰無效');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const signature = decodeBase64Url(parts[2]);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature.buffer as ArrayBuffer,
    encoder.encode(`${parts[0]}.${parts[1]}`));
  if (!valid) throw new ApiError(401, 'INVALID_ID_TOKEN_SIGNATURE', 'Firebase 簽章驗證失敗');
  return { platform: 'firebase', subject: claims.sub, actorKey: await hashActor('firebase', claims.sub), tokenType: 'firebase' };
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
  if (header.alg !== 'RS256' || !header.kid) throw new ApiError(401, 'INVALID_CRAZYGAMES_ALGORITHM', 'CrazyGames token 演算法無效');
  if (!claims.userId || claims.userId.length > 128) throw new ApiError(401, 'INVALID_CRAZYGAMES_SUBJECT', 'CrazyGames userId 無效');
  if (claims.gameId !== env.CRAZYGAMES_GAME_ID) throw new ApiError(401, 'INVALID_CRAZYGAMES_GAME', 'CrazyGames token 不屬於本遊戲');
  if (claims.exp && claims.exp <= Math.floor(Date.now() / 1000)) throw new ApiError(401, 'CRAZYGAMES_TOKEN_EXPIRED', 'CrazyGames token 已過期');
  const jwks: JwkSet = env.CRAZYGAMES_JWKS_JSON ? JSON.parse(env.CRAZYGAMES_JWKS_JSON) :
    await fetcher('https://userportal.crazygames.com/.well-known/jwks.json').then(async response => {
      if (!response.ok) throw new ApiError(503, 'IDENTITY_PROVIDER_UNAVAILABLE', 'CrazyGames 公開金鑰暫時無法取得');
      return response.json() as Promise<JwkSet>;
    });
  const jwk = jwks.keys.find(candidate => candidate.kid === header.kid && candidate.kty === 'RSA');
  if (!jwk) throw new ApiError(401, 'UNKNOWN_CRAZYGAMES_KEY', 'CrazyGames 簽章金鑰無效');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const signature = decodeBase64Url(parts[2]);
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature.buffer as ArrayBuffer,
    encoder.encode(`${parts[0]}.${parts[1]}`));
  if (!valid) throw new ApiError(401, 'INVALID_CRAZYGAMES_SIGNATURE', 'CrazyGames token 簽章驗證失敗');
  return { platform: 'crazygames', subject: claims.userId, actorKey: await hashActor('crazygames', claims.userId), tokenType: 'crazygames' };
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
  return { platform: 'crazygames', subject, actorKey: await hashActor('crazygames', subject), tokenType: 'crazygames-fixture' };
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
