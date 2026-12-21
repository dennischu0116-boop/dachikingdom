function validatedBaseUrl(rawValue: unknown, development: boolean): string {
  const raw = String(rawValue || '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
    if (parsed.protocol !== 'https:' && !(development && local)) return '';
    if (parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') return '';
    return parsed.origin;
  } catch { return ''; }
}

let configuredBaseUrl = validatedBaseUrl(import.meta.env?.VITE_GLOBAL_API_BASE_URL, Boolean(import.meta.env?.DEV));
let requestFetch: typeof fetch = (input, init) => fetch(input, init);
let tokenProvider = async () => globalThis.qingFirebase?.getIdToken?.();
let authScheme: 'Bearer' | 'CrazyGames' = 'Bearer';
let requestTimeoutMs = 8_000;
const cache = new Map<string, { expiresAt: number; value: unknown }>();
const pendingMutationKeys = new Map<string, string>();

class GlobalApiError extends Error {
  code: string;
  status: number;
  retryAfter: number;

  constructor(code: string, message: string, status = 0, retryAfter = 0) {
    super(message);
    this.name = 'GlobalApiError';
    this.code = code;
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

function apiUnavailableMessage(status: number): string {
  if (status === 429) return '全球服務目前請求過多，請稍後再手動重試。';
  if (status === 503) return '全球服務暫時無法使用；不影響離線遊玩與存檔。';
  if (globalThis.navigator?.onLine === false) return '目前網路已中斷；不影響離線遊玩與本機存檔。';
  return '全球服務暫時無法連線；不影響遊玩與存檔。';
}

async function authenticatedToken(): Promise<string> {
  const token = await tokenProvider();
  if (!token) throw new GlobalApiError('AUTH_REQUIRED', '請先登入目前平台的玩家帳號。', 401);
  return token;
}

async function request(path: string, options: {
  method?: string;
  body?: unknown;
  authenticated?: boolean;
  cacheMs?: number;
  idempotencyKey?: string;
} = {}): Promise<{ data: any; meta: any }> {
  if (!configuredBaseUrl) {
    throw new GlobalApiError('GLOBAL_API_NOT_CONFIGURED', '全球排行榜與公告服務尚未設定；遊戲與存檔仍可正常使用。');
  }
  const method = options.method || 'GET';
  const cacheKey = method === 'GET' ? path : '';
  const cached = cacheKey ? cache.get(cacheKey) : null;
  if (cached && cached.expiresAt > Date.now()) return cached.value as { data: any; meta: any };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    const headers = new Headers({ accept: 'application/json' });
    if (options.body !== undefined) headers.set('content-type', 'application/json');
    if (options.authenticated) headers.set('authorization', `${authScheme} ${await authenticatedToken()}`);
    if (method !== 'GET') headers.set('idempotency-key', options.idempotencyKey || crypto.randomUUID());
    const response = await requestFetch(`${configuredBaseUrl}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.ok) {
      const retryAfter = Math.max(0, Number(response.headers.get('retry-after') || 0));
      throw new GlobalApiError(payload?.error?.code || `HTTP_${response.status}`,
        payload?.error?.message || apiUnavailableMessage(response.status), response.status, retryAfter);
    }
    const result = { data: payload.data, meta: payload.meta || {} };
    if (cacheKey && options.cacheMs) cache.set(cacheKey, { expiresAt: Date.now() + options.cacheMs, value: result });
    if (method !== 'GET') cache.clear();
    return result;
  } catch (error) {
    if (error instanceof GlobalApiError) throw error;
    if ((error as Error)?.name === 'AbortError') {
      throw new GlobalApiError('GLOBAL_API_TIMEOUT', '全球服務回應逾時；不影響遊玩與存檔。');
    }
    throw new GlobalApiError('GLOBAL_API_UNAVAILABLE', apiUnavailableMessage(0));
  } finally {
    clearTimeout(timer);
  }
}

const rulesVersion = 'dynasty-v1';
const query = (values: Record<string, unknown>) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== '' && value !== null && value !== undefined) params.set(key, String(value));
  return params.toString();
};

function scoreRecord(row: any): any {
  const value = Number(row.scoreValue || 0);
  const base: any = {
    dynastyId: row.dynastyId,
    dynastyName: row.dynastyName,
    emperorName: row.emperorName,
    eraName: row.eraName,
    mode: row.mode,
    rulesVersion: row.rulesVersion,
    verificationStatus: row.verificationStatus,
    achievedAt: row.achievedAt,
    firstUnification: null,
    treasury: { value: 0 }, minister: { value: 0 }, child: { value: 0 }, reign: { value: 0 },
    foreign: { countries: [], stages: [] }, endless: { value: 0 }, merit: { total: 0 },
    challengeResult: { score: 0, base: 0, multiplier: 1 }
  };
  if (row.metric === 'UNITY') base.firstUnification = { value };
  else if (row.metric === 'TREASURY') base.treasury.value = value;
  else if (row.metric === 'MINISTER') base.minister.value = value;
  else if (row.metric === 'CHILD') base.child.value = value;
  else if (row.metric === 'REIGN') base.reign.value = value;
  else if (row.metric === 'FOREIGN') {
    base.foreign.countries = Array.from({ length: value }, (_, index) => `historical-country-${index + 1}`);
    base.foreign.stages = Array.from({ length: Number(row.tieValue || 0) }, (_, index) => `historical-stage-${index + 1}`);
  } else if (row.metric === 'ENDLESS') base.endless.value = value;
  else if (row.metric === 'MERIT') base.merit.total = value;
  else if (row.metric === 'CHALLENGE') base.challengeResult.score = value;
  return base;
}

async function getDynastyLeaderboard(mode: string, metric: string, search = '', dynastyId = '', cursor = '') {
  const params = query({ mode, metric, search, cursor, rulesVersion, limit: 20 });
  const result = await request(`/api/v1/leaderboards?${params}`, { cacheMs: 30_000 });
  const data = (Array.isArray(result.data) ? result.data : []).map(row => ({ rank: row.rank, record: scoreRecord(row) }));
  let mine = null;
  if (dynastyId && data.some(item => item.record.dynastyId === dynastyId)) mine = data.find(item => item.record.dynastyId === dynastyId);
  return { ok: true, data, mine, updatedAt: Date.now(), nextCursor: result.meta.nextCursor || '', source: 'workers-d1' };
}

async function getDynastyDetails(dynastyId: string) {
  const [detail, history] = await Promise.all([
    request(`/api/v1/dynasties/${encodeURIComponent(dynastyId)}`, { cacheMs: 60_000 }),
    request(`/api/v1/dynasties/${encodeURIComponent(dynastyId)}/history`, { cacheMs: 60_000 })
  ]);
  const dynasty = detail.data || {};
  return { ok: true, dynasty, history: history.data,
    record: { ...(dynasty.publicDetail || {}), dynastyId: dynasty.id, dynastyName: dynasty.name,
      emperorName: dynasty.emperorName, eraName: dynasty.eraName, mode: dynasty.mode,
      rulesVersion: dynasty.rulesVersion, verificationStatus: dynasty.verificationStatus,
      source: dynasty.source, history: history.data } };
}

async function invoke(method: string, ...args: any[]) {
  if (method === 'getDynastyLeaderboard') return getDynastyLeaderboard(args[0], args[1], args[2], args[3], args[4]);
  if (method === 'getDynastyLeaderboardDetails') return getDynastyDetails(args[0]);
  if (method === 'getDynastyLeaderboardAvatar') {
    const result = await request(`/api/v1/dynasties/${encodeURIComponent(args[0])}/avatar`, { cacheMs: 300_000 });
    return { ok: true, kind: 'custom', value: `data:${result.data.mimeType};base64,${result.data.avatarData}` };
  }
  if (method === 'getAnnouncements') {
    const result = await request('/api/v1/announcements', { cacheMs: 60_000 });
    return { ok: true, announcements: (Array.isArray(result.data) ? result.data : []).map(item => ({
      ...item, startAt: item.startAt ?? item.startsAt ?? 0, endAt: item.endAt ?? item.endsAt ?? 0
    })) };
  }
  if (method === 'canManageAnnouncements') {
    const result = await request('/api/v1/admin/announcements/capability', { authenticated: true });
    return { ok: true, allowed: Boolean(result.data?.allowed) };
  }
  if (method === 'listAnnouncementAdmin') {
    const result = await request('/api/v1/admin/announcements', { authenticated: true });
    return { ok: true, announcements: result.data };
  }
  if (method === 'saveAnnouncement') {
    const input = args[1] || args[0] || {};
    const id = String(input.id || '');
    const fingerprint = id ? '' : `announcement-create:${JSON.stringify(input)}`;
    const idempotencyKey = fingerprint ? pendingMutationKeys.get(fingerprint) || crypto.randomUUID() : undefined;
    if (fingerprint) pendingMutationKeys.set(fingerprint, idempotencyKey!);
    const result = await request(id ? `/api/v1/admin/announcements/${encodeURIComponent(id)}` : '/api/v1/admin/announcements', {
      method: id ? 'PUT' : 'POST', authenticated: true, body: input, idempotencyKey
    });
    if (fingerprint) pendingMutationKeys.delete(fingerprint);
    return { ok: true, announcement: result.data };
  }
  if (method === 'deleteAnnouncement') {
    const id = String(args[1] || args[0] || '');
    await request(`/api/v1/admin/announcements/${encodeURIComponent(id)}`, { method: 'DELETE', authenticated: true });
    return { ok: true };
  }
  throw new GlobalApiError('GLOBAL_API_METHOD_UNSUPPORTED', `全球服務不支援方法：${method}`);
}

export function installGlobalApiBridge(options: {
  baseUrl?: string;
  development?: boolean;
  fetcher?: typeof fetch;
  getIdToken?: () => Promise<string | undefined>;
  getAuthToken?: () => Promise<string | undefined>;
  authScheme?: 'Bearer' | 'CrazyGames';
  timeoutMs?: number;
} = {}) {
  if (options.baseUrl !== undefined) configuredBaseUrl = validatedBaseUrl(options.baseUrl, Boolean(options.development));
  if (options.fetcher) requestFetch = options.fetcher;
  if (options.getAuthToken) tokenProvider = options.getAuthToken;
  else if (options.getIdToken) tokenProvider = options.getIdToken;
  if (options.authScheme) authScheme = options.authScheme;
  else if (options.getIdToken) authScheme = 'Bearer';
  if (options.timeoutMs !== undefined) requestTimeoutMs = Math.max(1, Math.min(30_000, Number(options.timeoutMs) || 8_000));
  cache.clear();
  pendingMutationKeys.clear();
  globalThis.qingGlobalApi = {
    configured: Boolean(configuredBaseUrl),
    baseUrl: configuredBaseUrl,
    invoke,
    clearCache: () => cache.clear()
  };
}
