const DATA_LIMIT_BYTES = 1024 * 1024;
const DATA_RESERVE_BYTES = 16 * 1024;
const SLOT_COUNT = 5;
const LOCAL_SAVE_KEY = 'qing_saveData';
const SLOT_PREFIX = 'daqingkingdom:cloud-slot:v1:';
const SESSION_SENTINEL = 'crazygames-session';

type CrazyGamesUser = { username?: string; profilePictureUrl?: string } | null;
type CrazyGamesData = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};
type CrazyGamesSdk = {
  init: () => Promise<void>;
  environment?: 'local' | 'crazygames' | 'disabled' | string;
  data?: CrazyGamesData;
  user?: {
    systemInfo?: { locale?: string; applicationType?: string };
    getUser: () => Promise<CrazyGamesUser>;
    showAuthPrompt: () => Promise<CrazyGamesUser>;
    getUserToken: () => Promise<string>;
    addAuthListener?: (listener: (user: CrazyGamesUser) => void) => void;
    removeAuthListener?: (listener: (user: CrazyGamesUser) => void) => void;
  };
  game?: {
    gameplayStart: () => void;
    gameplayStop: () => void;
    loadingStart?: () => void;
    loadingStop?: () => void;
    isOfflineMode?: boolean;
    settings?: { muteAudio?: boolean; disableChat?: boolean };
    addSettingsChangeListener?: (listener: (settings: { muteAudio?: boolean; disableChat?: boolean }) => void) => void;
    removeSettingsChangeListener?: (listener: (settings: { muteAudio?: boolean; disableChat?: boolean }) => void) => void;
  };
  ad?: { requestAd: (kind: 'midgame' | 'rewarded', callbacks: Record<string, () => void>) => void };
};

type CloudRecord = {
  slot: number;
  slotIdentity: string;
  revision: number;
  gameId: string;
  dynastyId: string;
  name: string;
  savedAt: number;
  payload: string;
  userId: string;
  eraName?: string; year?: number; emperorName?: string; treasury?: number; army?: number;
  provinceCount?: number; dynastyYear?: number; domesticCleared?: number; domesticTotal?: number;
  expeditionCountries?: number; expeditionCountryTotal?: number; endlessHighest?: number;
  unified?: boolean; campaignRulesVersion?: number; regionalWarVersion?: number; gameVersion?: string;
};

class CrazyGamesBridgeError extends Error {
  code: string;
  conflict?: boolean;
  constructor(code: string, message: string, details: { conflict?: boolean } = {}) {
    super(message);
    this.name = 'CrazyGamesBridgeError';
    this.code = code;
    this.conflict = details.conflict;
  }
}

const utf8Bytes = (value: string) => new TextEncoder().encode(value).byteLength;
const slotKey = (slot: number) => `${SLOT_PREFIX}${slot}`;
const managedKeys = () => Array.from({ length: SLOT_COUNT }, (_, index) => slotKey(index + 1));

function decodeJwtPayload(token: string): Record<string, unknown> {
  try {
    const raw = token.split('.')[1] || '';
    const padded = raw.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(raw.length / 4) * 4, '=');
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(padded), character => character.charCodeAt(0))));
  } catch {
    throw new CrazyGamesBridgeError('INVALID_CRAZYGAMES_TOKEN', 'CrazyGames 登入權杖格式無效，請重新登入。');
  }
}

function publicRecord(record: CloudRecord | null, slot: number) {
  if (!record) return { slot, empty: true };
  const { payload: _payload, userId: _userId, ...safe } = record;
  return { ...safe, empty: false, status: 'ready', recoverable: false };
}

function normalizePayload(payload: unknown): { raw: string; parsed: any } {
  const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
  let parsed: any;
  try { parsed = JSON.parse(raw); } catch { throw new CrazyGamesBridgeError('INVALID_SAVE_PAYLOAD', '存檔內容不是有效 JSON。'); }
  if (!parsed || typeof parsed !== 'object' || !parsed.gameState || typeof parsed.gameState !== 'object') {
    throw new CrazyGamesBridgeError('INVALID_SAVE_PAYLOAD', '存檔缺少遊戲狀態，未寫入原有進度。');
  }
  return { raw, parsed };
}

function safeName(value: unknown): string {
  return String(value || '').normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 48) || '雲端存檔';
}

function finite(value: unknown, fallback = 0): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function saveSummary(game: any) {
  const provinces = Array.isArray(game.provinces) ? game.provinces : [];
  const expedition = game.expedition || {};
  return {
    eraName: String(game.eraName || '').slice(0, 40), year: finite(game.year, 1), emperorName: String(game.playerName || '').slice(0, 80),
    treasury: finite(game.treasury), army: finite(game.army), provinceCount: provinces.filter((province: any) => province?.isOwned !== false).length,
    dynastyYear: finite(game.dynastyYear, finite(game.year, 1)), domesticCleared: finite(game.campaignProgress?.clearedCount),
    domesticTotal: finite(game.campaignProgress?.totalCount), expeditionCountries: Array.isArray(expedition.conqueredCountries) ? expedition.conqueredCountries.length : 0,
    expeditionCountryTotal: finite(expedition.countryTotal), endlessHighest: finite(expedition.endlessHighest || game.endlessHighest),
    unified: Boolean(game.gameWon || game.unificationGameId), campaignRulesVersion: finite(game.campaignVersion),
    regionalWarVersion: finite(game.regionalWarVersion), gameVersion: String(game.appVersion || game.version || '').slice(0, 20),
    contentSavedAt: Date.now()
  };
}

function randomId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export async function installCrazyGamesBridge(options: { adsTestEnabled?: boolean } = {}) {
  let sdk: CrazyGamesSdk | null = globalThis.CrazyGames?.SDK || null;
  let initialized = false;
  let gameplayRunning = false;
  let adPaused = false;
  let platformMuted = false;
  let currentUser: CrazyGamesUser = null;
  const claimedRewards = new Set<string>();
  const pendingRewards = new Set<string>();

  try {
    if (!sdk?.init) throw new Error('SDK unavailable');
    await sdk.init();
    initialized = sdk.environment !== 'disabled';
    platformMuted = initialized && sdk.game?.settings?.muteAudio === true;
    if (initialized) sdk.game?.loadingStart?.();
    currentUser = initialized && sdk.user ? await sdk.user.getUser().catch(() => null) : null;
  } catch (error) {
    console.warn('CrazyGames SDK 未啟用，改用瀏覽器本機離線存檔。', error);
    sdk = null;
  }

  const browserStorage: CrazyGamesData = {
    getItem: key => { try { return localStorage.getItem(key); } catch { return null; } },
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: key => localStorage.removeItem(key)
  };
  const data = initialized && sdk?.data ? sdk.data : browserStorage;

  const read = (key: string) => data.getItem(key);
  const quotaUsage = (replacementKey = '', replacementValue: string | null = null) => managedKeys().reduce((total, key) => {
    const value = key === replacementKey ? replacementValue : read(key);
    return value == null ? total : total + utf8Bytes(key) + utf8Bytes(value);
  }, 0);
  const write = (key: string, value: string) => {
    if (quotaUsage(key, value) > DATA_LIMIT_BYTES - DATA_RESERVE_BYTES) {
      throw new CrazyGamesBridgeError('CRAZYGAMES_DATA_LIMIT', 'CrazyGames 存檔空間接近 1 MB 上限；原存檔未被覆寫，請先下載備份或清理不需要的槽位。');
    }
    const previous = read(key);
    try { data.setItem(key, value); }
    catch (error) {
      if (previous === null) { try { data.removeItem(key); } catch {} }
      else { try { data.setItem(key, previous); } catch {} }
      throw new CrazyGamesBridgeError('CRAZYGAMES_DATA_WRITE_FAILED', 'CrazyGames 存檔寫入失敗；原存檔已保留。');
    }
  };

  const tokenIdentity = async () => {
    if (!initialized || !sdk?.user) throw new CrazyGamesBridgeError('CRAZYGAMES_AUTH_UNAVAILABLE', 'CrazyGames 帳號服務目前無法使用，可繼續以訪客模式遊玩。');
    const user = await sdk.user.getUser();
    if (!user) throw new CrazyGamesBridgeError('AUTH_REQUIRED', '請先使用 CrazyGames 帳號登入。');
    const token = await sdk.user.getUserToken();
    const claims = decodeJwtPayload(token);
    const id = String(claims.userId || claims.sub || '');
    if (!id || id.length > 128) throw new CrazyGamesBridgeError('INVALID_CRAZYGAMES_SUBJECT', 'CrazyGames 玩家身分無效。');
    return { token, user: { id, name: String(user.username || 'CrazyGames 玩家'), avatar: String(user.profilePictureUrl || '') } };
  };

  const requireSession = async (sessionToken?: string) => {
    if (sessionToken && sessionToken !== SESSION_SENTINEL) throw new CrazyGamesBridgeError('INVALID_SESSION', 'CrazyGames 登入狀態無效。');
    return tokenIdentity();
  };

  const recordAt = (slot: number): CloudRecord | null => {
    const raw = read(slotKey(slot));
    if (!raw) return null;
    try {
      const value = JSON.parse(raw);
      if (!value || Number(value.slot) !== slot || typeof value.payload !== 'string' || !value.slotIdentity || !value.userId) throw new Error();
      return value;
    } catch { throw new CrazyGamesBridgeError('SAVE_NEEDS_REVIEW', '此槽位資料無法核對；原檔未被修改，請保留本機備份並重新整理。'); }
  };
  const ensureSlot = (value: unknown) => {
    const slot = Number(value);
    if (!Number.isInteger(slot) || slot < 1 || slot > SLOT_COUNT) throw new CrazyGamesBridgeError('INVALID_SLOT', '存檔槽位必須介於 1 到 5。');
    return slot;
  };
  const ensureOwner = (record: CloudRecord | null, userId: string) => {
    if (record && record.userId !== userId) throw new CrazyGamesBridgeError('SAVE_OWNER_MISMATCH', '此存檔不屬於目前 CrazyGames 帳號。');
  };
  const ensureRevision = (record: CloudRecord | null, expectedRevision: unknown, expectedIdentity: unknown) => {
    if (!record) return;
    if (Number(expectedRevision) !== record.revision || String(expectedIdentity || '') !== record.slotIdentity) {
      throw new CrazyGamesBridgeError('SAVE_REVISION_CONFLICT', '雲端槽位已在其他裝置更新，請重新載入後再操作。', { conflict: true });
    }
  };

  const listCloudSaves = async (sessionToken?: string) => {
    const identity = await requireSession(sessionToken);
    const slots = Array.from({ length: SLOT_COUNT }, (_, index) => {
      const slot = index + 1;
      try {
        const record = recordAt(slot);
        if (record && record.userId !== identity.user.id) return { slot, empty: false, status: 'review', error: '此槽位屬於另一個 CrazyGames 身分，已停止讀寫。' };
        return publicRecord(record, slot);
      } catch (error) {
        return { slot, empty: false, status: 'review', error: error instanceof Error ? error.message : '此槽位資料無法核對。' };
      }
    });
    return { ok: true, user: identity.user, slots, provider: 'crazygames', maxSlots: SLOT_COUNT };
  };

  const invoke = async (method: string, ...args: any[]): Promise<any> => {
    if (method === 'getCloudPublicConfig') return {
      ok: true, enabled: initialized, configured: initialized, oauthReady: initialized, maxSlots: SLOT_COUNT,
      provider: 'crazygames', environment: sdk?.environment || 'disabled', logoutSupported: false,
      disabledReason: initialized ? '' : 'CrazyGames SDK 未啟用；仍可離線遊玩及使用本機存檔。'
    };
    if (method === 'listCloudSaves') return listCloudSaves(args[0]);
    if (method === 'loadCloudSave') {
      const identity = await requireSession(args[0]);
      const slot = ensureSlot(args[1]);
      const record = recordAt(slot);
      ensureOwner(record, identity.user.id);
      if (!record) throw new CrazyGamesBridgeError('SAVE_NOT_FOUND', '找不到此 CrazyGames 存檔。');
      if (args[2] !== undefined && Number(args[2]) !== record.revision) throw new CrazyGamesBridgeError('SAVE_REVISION_CONFLICT', '存檔版本已更新，請重新載入。', { conflict: true });
      if (args[3] && String(args[3]) !== record.slotIdentity) throw new CrazyGamesBridgeError('SAVE_IDENTITY_CONFLICT', '存檔槽位識別不符，請重新載入。', { conflict: true });
      return { ok: true, user: identity.user, slot: publicRecord(record, slot), payload: record.payload };
    }
    if (method === 'saveCloudGame') {
      const identity = await requireSession(args[0]);
      const slot = ensureSlot(args[1]);
      const old = recordAt(slot);
      ensureOwner(old, identity.user.id);
      if (old) ensureRevision(old, args[4], args[6]);
      else if (Number(args[4] || 0) !== 0) throw new CrazyGamesBridgeError('SAVE_REVISION_CONFLICT', '空槽位版本不符，請重新載入。', { conflict: true });
      const normalized = normalizePayload(args[3]);
      const gameState = normalized.parsed.gameState;
      const gameId = String(args[7] || gameState.gameId || '');
      if (!gameId) throw new CrazyGamesBridgeError('INVALID_SAVE_GAME_ID', '存檔缺少遊戲識別。');
      if (old && args[5] && String(args[5]) !== old.gameId) throw new CrazyGamesBridgeError('SAVE_GAME_CONFLICT', '王朝識別不符，未覆寫原存檔。', { conflict: true });
      const record: CloudRecord = {
        slot, slotIdentity: old?.slotIdentity || randomId(`slot-${slot}`), revision: (old?.revision || 0) + 1,
        gameId, dynastyId: String(gameState.dynastyId || gameId), name: safeName(args[2]), savedAt: Date.now(),
        payload: normalized.raw, userId: identity.user.id, ...saveSummary(gameState)
      };
      write(slotKey(slot), JSON.stringify(record));
      return { ok: true, user: identity.user, slot: publicRecord(record, slot) };
    }
    if (method === 'renameCloudSave') {
      const identity = await requireSession(args[0]);
      const slot = ensureSlot(args[1]);
      const record = recordAt(slot);
      ensureOwner(record, identity.user.id);
      if (!record) throw new CrazyGamesBridgeError('SAVE_NOT_FOUND', '找不到此 CrazyGames 存檔。');
      ensureRevision(record, args[3], args[4]);
      const updated = { ...record, name: safeName(args[2]), revision: record.revision + 1, savedAt: Date.now() };
      write(slotKey(slot), JSON.stringify(updated));
      return { ok: true, slot: publicRecord(updated, slot) };
    }
    if (method === 'deleteCloudSave') {
      const identity = await requireSession(args[0]);
      const slot = ensureSlot(args[1]);
      const record = recordAt(slot);
      ensureOwner(record, identity.user.id);
      if (!record) return { ok: true, slot: { slot, empty: true } };
      ensureRevision(record, args[2], args[3]);
      data.removeItem(slotKey(slot));
      return { ok: true, slot: { slot, empty: true } };
    }
    if (method === 'logoutCloudSession') return { ok: false, supported: false, code: 'PLATFORM_LOGOUT_MANAGED', error: 'CrazyGames 帳號由平台管理；請在 CrazyGames 頁面切換或登出帳號。' };
    throw new CrazyGamesBridgeError('CRAZYGAMES_METHOD_UNSUPPORTED', `CrazyGames Bridge 不支援方法：${method}`);
  };

  const login = async () => {
    if (!initialized || !sdk?.user) throw new CrazyGamesBridgeError('CRAZYGAMES_AUTH_UNAVAILABLE', 'CrazyGames 帳號服務目前無法使用，可繼續以訪客模式遊玩。');
    let user = await sdk.user.getUser();
    if (!user) user = await sdk.user.showAuthPrompt();
    if (!user) throw new CrazyGamesBridgeError('AUTH_CANCELLED', 'CrazyGames 登入未完成。');
    currentUser = user;
    const identity = await tokenIdentity();
    return { ok: true, sessionToken: SESSION_SENTINEL, user: identity.user, provider: 'crazygames' };
  };

  const adRequest = (kind: 'midgame' | 'rewarded', placement = '') => new Promise<any>(resolve => {
    if (!options.adsTestEnabled || sdk?.environment !== 'local' || !sdk.ad) {
      resolve({ ok: false, status: 'unavailable', provider: 'crazygames', rewardGranted: false, error: '本階段未啟用正式 CrazyGames 廣告。' });
      return;
    }
    let settled = false;
    let resumeAfterAd = false;
    const finish = (result: any) => { if (!settled) { settled = true; resolve(result); } };
    sdk.ad.requestAd(kind, {
      adStarted: () => {
        resumeAfterAd = gameplayRunning;
        gameplayRunning = false;
        adPaused = true;
        sdk?.game?.gameplayStop();
        globalThis.dispatchEvent(new CustomEvent('qing-platform-audio', { detail: { paused: true, source: 'crazygames-ad' } }));
      },
      adError: () => {
        adPaused = false;
        globalThis.dispatchEvent(new CustomEvent('qing-platform-audio', { detail: { paused: platformMuted, source: 'crazygames-ad' } }));
        if (resumeAfterAd) { sdk?.game?.gameplayStart(); gameplayRunning = true; }
        finish({ ok: false, status: 'failed', provider: 'crazygames', rewardGranted: false, error: 'CrazyGames 測試廣告播放失敗。' });
      },
      adFinished: () => {
        adPaused = false;
        globalThis.dispatchEvent(new CustomEvent('qing-platform-audio', { detail: { paused: platformMuted, source: 'crazygames-ad' } }));
        if (resumeAfterAd) { sdk?.game?.gameplayStart(); gameplayRunning = true; }
        if (kind === 'rewarded') {
          const claimId = randomId('crazygames-reward');
          pendingRewards.add(claimId);
          finish({ ok: true, status: 'completed', provider: 'crazygames', rewardGranted: true, claimId, placement });
        } else finish({ ok: true, status: 'completed', provider: 'crazygames', placement });
      }
    });
  });

  const authListener = (user: CrazyGamesUser) => {
    const before = currentUser?.username || '';
    currentUser = user;
    globalThis.qingGlobalApi?.clearCache?.();
    globalThis.dispatchEvent(new CustomEvent('qing-crazygames-auth-change', { detail: { authenticated: Boolean(user) } }));
    if (before && !user) console.info('CrazyGames 帳號已由平台登出；重新整理後將回到訪客模式。');
  };
  sdk?.user?.addAuthListener?.(authListener);
  const settingsListener = (settings: { muteAudio?: boolean }) => {
    platformMuted = settings.muteAudio === true;
    globalThis.dispatchEvent(new CustomEvent('qing-platform-audio', {
      detail: { paused: platformMuted || adPaused, source: 'crazygames-settings' }
    }));
  };
  sdk?.game?.addSettingsChangeListener?.(settingsListener);
  if (platformMuted) settingsListener({ muteAudio: true });

  const locale = initialized ? String(sdk?.user?.systemInfo?.locale || '') : '';

  globalThis.qingCrazyGames = {
    configured: initialized,
    environment: sdk?.environment || 'disabled',
    locale,
    offlineMode: Boolean(initialized && sdk?.game?.isOfflineMode),
    invoke,
    login,
    getUserToken: async () => (await tokenIdentity()).token,
    localSave: {
      readLocalRaw: (key = LOCAL_SAVE_KEY) => browserStorage.getItem(String(key)),
      writeLocalRaw: (key = LOCAL_SAVE_KEY, value = '') => { browserStorage.setItem(String(key), String(value)); return { ok: true }; },
      removeLocal: (key = LOCAL_SAVE_KEY) => { browserStorage.removeItem(String(key)); return { ok: true }; },
      describeLimits: () => ({ cloudSlots: SLOT_COUNT, localSlots: 1, indexedDbMultiSlot: false, indexedDbReserved: true,
        cloudCapacityPolicy: 'crazygames-data-1mb', maxBytes: DATA_LIMIT_BYTES, reservedBytes: DATA_RESERVE_BYTES,
        estimatedManagedBytes: quotaUsage(), crossPlatformAutoSync: false })
    },
    gameplayStart: () => { if (initialized && !gameplayRunning) { sdk?.game?.gameplayStart(); gameplayRunning = true; } },
    gameplayStop: () => { if (initialized && gameplayRunning) { sdk?.game?.gameplayStop(); gameplayRunning = false; } },
    loadingStop: () => { if (initialized) sdk?.game?.loadingStop?.(); },
    ads: {
      availability: () => ({ interstitial: Boolean(options.adsTestEnabled && sdk?.environment === 'local' && sdk?.ad),
        rewarded: Boolean(options.adsTestEnabled && sdk?.environment === 'local' && sdk?.ad), provider: 'crazygames', testOnly: true }),
      showInterstitial: (placement: string) => adRequest('midgame', placement),
      showRewarded: (placement: string) => adRequest('rewarded', placement),
      claimReward: (claimId: string) => {
        if (claimedRewards.has(claimId)) return { ok: false, claimed: false, duplicate: true, error: '此測試廣告獎勵已領取。' };
        if (!pendingRewards.delete(claimId)) return { ok: false, claimed: false, duplicate: false, error: '找不到有效的測試廣告獎勵。' };
        claimedRewards.add(claimId); return { ok: true, claimed: true, duplicate: false };
      }
    },
    dispose: () => {
      sdk?.user?.removeAuthListener?.(authListener);
      sdk?.game?.removeSettingsChangeListener?.(settingsListener);
    }
  };
  return globalThis.qingCrazyGames;
}
