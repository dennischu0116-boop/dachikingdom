import assert from 'node:assert/strict';
import { installCrazyGamesBridge } from '../src/crazygames/bridge';

class MemoryStorage {
  items = new Map<string, string>();
  getItem(key: string) { return this.items.get(key) ?? null; }
  setItem(key: string, value: string) { this.items.set(key, value); }
  removeItem(key: string) { this.items.delete(key); }
}

const data = new MemoryStorage();
let user: any = null;
let tokenSubject = 'crazy-user-a';
let tokenCalls = 0;
let authListener: ((value: any) => void) | null = null;
let settingsListener: ((value: any) => void) | null = null;
const gameplay: string[] = [];
const events: any[] = [];
const base64Url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = () => `${base64Url({ alg: 'RS256' })}.${base64Url({ userId: tokenSubject, gameId: 'fixture-game' })}.signature`;

Object.assign(globalThis, {
  localStorage: new MemoryStorage(),
  CustomEvent: class { type: string; detail: any; constructor(type: string, init: any) { this.type = type; this.detail = init?.detail; } },
  dispatchEvent: (event: any) => { events.push(event); return true; },
  CrazyGames: { SDK: {
    environment: 'local',
    init: async () => {},
    data,
    user: {
      systemInfo: { locale: 'en-US', applicationType: 'google_play_store' },
      getUser: async () => user,
      showAuthPrompt: async () => (user = { username: '測試玩家 A', profilePictureUrl: 'https://example.invalid/a.webp' }),
      getUserToken: async () => { tokenCalls += 1; return token(); },
      addAuthListener: (listener: (value: any) => void) => { authListener = listener; },
      removeAuthListener: (listener: (value: any) => void) => { if (authListener === listener) authListener = null; }
    },
    game: {
      settings: { muteAudio: true, disableChat: false }, isOfflineMode: false,
      gameplayStart: () => gameplay.push('start'), gameplayStop: () => gameplay.push('stop'),
      loadingStart: () => gameplay.push('loading-start'), loadingStop: () => gameplay.push('loading-stop'),
      addSettingsChangeListener: (listener: (value: any) => void) => { settingsListener = listener; },
      removeSettingsChangeListener: (listener: (value: any) => void) => { if (settingsListener === listener) settingsListener = null; }
    },
    ad: { requestAd: (_kind: string, callbacks: any) => { callbacks.adStarted(); callbacks.adFinished(); } }
  } }
});

const bridge = await installCrazyGamesBridge({ adsTestEnabled: true });
assert.equal(bridge.configured, true);
assert.equal(bridge.locale, 'en-US');
assert.equal(bridge.offlineMode, false);
const config = await bridge.invoke('getCloudPublicConfig');
assert.equal(config.maxSlots, 5);
assert.equal(config.logoutSupported, false);

bridge.localSave.writeLocalRaw('qing_saveData', '{"local":true}');
assert.equal(bridge.localSave.readLocalRaw('qing_saveData'), '{"local":true}');

const login = await bridge.login();
assert.equal(login.sessionToken, 'crazygames-session');
assert.equal(login.user.id, 'crazy-user-a');
assert.ok(tokenCalls >= 1);

const payload = JSON.stringify({ gameState: { gameId: 'game-a', dynastyId: 'dynasty-a', year: 1 }, logs: [] });
const created = await bridge.invoke('saveCloudGame', login.sessionToken, 1, '第一槽', payload, 0, '', '', 'game-a');
assert.equal(created.slot.revision, 1);
assert.equal((await bridge.invoke('listCloudSaves', login.sessionToken)).slots.length, 5);
assert.equal((await bridge.invoke('loadCloudSave', login.sessionToken, 1, 1, created.slot.slotIdentity)).payload, payload);

await assert.rejects(
  () => bridge.invoke('saveCloudGame', login.sessionToken, 1, '衝突', payload, 0, 'game-a', created.slot.slotIdentity, 'game-a'),
  (error: any) => error.code === 'SAVE_REVISION_CONFLICT' && error.conflict === true
);
const renamed = await bridge.invoke('renameCloudSave', login.sessionToken, 1, '重新命名', 1, created.slot.slotIdentity);
assert.equal(renamed.slot.name, '重新命名');
assert.equal(renamed.slot.revision, 2);

tokenSubject = 'crazy-user-b';
user = { username: '測試玩家 B' };
authListener?.(user);
const other = await bridge.login();
assert.equal((await bridge.invoke('listCloudSaves', other.sessionToken)).slots[0].status, 'review');

tokenSubject = 'crazy-user-a';
user = { username: '測試玩家 A' };
authListener?.(user);
await bridge.invoke('deleteCloudSave', login.sessionToken, 1, 2, created.slot.slotIdentity);
assert.equal((await bridge.invoke('listCloudSaves', login.sessionToken)).slots[0].empty, true);

data.setItem('daqingkingdom:cloud-slot:v1:3', '{corrupt');
assert.equal((await bridge.invoke('listCloudSaves', login.sessionToken)).slots[2].status, 'review');
await assert.rejects(() => bridge.invoke('saveCloudGame', login.sessionToken, 3, '不可覆寫', payload, 0, '', '', 'game-a'),
  (error: any) => error.code === 'SAVE_NEEDS_REVIEW');
assert.equal(data.getItem('daqingkingdom:cloud-slot:v1:3'), '{corrupt');

const oversizedPayload = JSON.stringify({ gameState: { gameId: 'huge', dynastyId: 'huge', notes: 'x'.repeat(1024 * 1024) }, logs: [] });
await assert.rejects(() => bridge.invoke('saveCloudGame', login.sessionToken, 2, '過大存檔', oversizedPayload, 0, '', '', 'huge'),
  (error: any) => error.code === 'CRAZYGAMES_DATA_LIMIT');
assert.equal(bridge.localSave.readLocalRaw('qing_saveData'), '{"local":true}');

bridge.gameplayStart(); bridge.gameplayStart(); bridge.gameplayStop(); bridge.gameplayStop(); bridge.loadingStop();
assert.deepEqual(gameplay, ['loading-start', 'start', 'stop', 'loading-stop']);
assert.ok(events.some(event => event.type === 'qing-platform-audio' && event.detail.source === 'crazygames-settings' && event.detail.paused === true));
settingsListener?.({ muteAudio: false });
assert.ok(events.some(event => event.type === 'qing-platform-audio' && event.detail.source === 'crazygames-settings' && event.detail.paused === false));
assert.equal(bridge.ads.availability().testOnly, true);
const reward = await bridge.ads.showRewarded('local-test');
assert.equal(reward.rewardGranted, true);
assert.equal(bridge.ads.claimReward(reward.claimId).claimed, true);
assert.equal(bridge.ads.claimReward(reward.claimId).duplicate, true);
assert.ok(events.some(event => event.type === 'qing-platform-audio' && event.detail.paused === true));
assert.ok(events.some(event => event.type === 'qing-platform-audio' && event.detail.paused === false));
assert.equal((await bridge.invoke('logoutCloudSession')).code, 'PLATFORM_LOGOUT_MANAGED');
bridge.dispose();
assert.equal(authListener, null);
assert.equal(settingsListener, null);

(globalThis as any).CrazyGames.SDK.environment = 'crazygames';
(globalThis as any).CrazyGames.SDK.game.isOfflineMode = true;
const productionLikeBridge = await installCrazyGamesBridge({ adsTestEnabled: true });
assert.equal(productionLikeBridge.offlineMode, true);
assert.equal(productionLikeBridge.ads.availability().rewarded, false);
assert.equal((await productionLikeBridge.ads.showRewarded('production-disabled')).status, 'unavailable');
productionLikeBridge.dispose();

console.log('CrazyGames SDK bridge, five-slot Data SDK saves, isolation, conflicts, quota and lifecycle verified.');
