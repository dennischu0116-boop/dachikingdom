import fs from 'node:fs';
import nodeAssert from 'node:assert/strict';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'ClientPlatform.html'), 'utf8');
const assert = (condition, message) => { if (!condition) throw new Error(message); };

class MemoryStorage {
  #items = new Map();
  getItem(key) { return this.#items.has(String(key)) ? this.#items.get(String(key)) : null; }
  setItem(key, value) { this.#items.set(String(key), String(value)); }
  removeItem(key) { this.#items.delete(String(key)); }
}

function platformContext(extra = {}) {
  const context = {
    console: { log() {}, warn() {}, error() {} },
    Date, Error, Map, Set, Object, Array, String, Number, Boolean, Promise,
    localStorage: new MemoryStorage(),
    crypto: { randomUUID: () => 'test-uuid' },
    ...extra
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(source, context, { filename: 'ClientPlatform.html' });
  return context;
}

function gasRunner(responses, calls) {
  const create = (success = () => {}, failure = () => {}) => new Proxy({}, {
    get(_target, property) {
      if (property === 'withSuccessHandler') return handler => create(handler, failure);
      if (property === 'withFailureHandler') return handler => create(success, handler);
      return (...args) => {
        calls.push({ method: String(property), args });
        Promise.resolve().then(() => {
          const response = responses[property];
          if (response instanceof Error) throw response;
          return typeof response === 'function' ? response(...args) : response;
        }).then(success, failure);
      };
    }
  });
  return create();
}

const base = platformContext();
const contract = base.QING_PLATFORM_CONTRACT;
assert(contract.version === '1.0.0', 'Platform contract version is missing');
for (const service of ['platform', 'auth', 'save', 'leaderboard', 'rankVerification', 'announcement', 'ads', 'assets', 'lifecycle']) {
  assert(Array.isArray(contract.services[service]) && contract.services[service].length > 0,
    `Platform contract is missing ${service}`);
}
assert(base.qingPlatform.id === 'offline', 'Default non-GAS environment must be offline');

const offline = base.createQingOfflineAdapter();
assert(offline.supports('localSave') && !offline.supports('cloudSave'), 'Offline capabilities are incorrect');
const saveFixture = JSON.stringify({ version: 2, gameState: { gameId: 'run-platform-test' }, logs: [] });
offline.save.writeLocalRaw('phase05-save', saveFixture);
assert(offline.save.readLocalRaw('phase05-save') === saveFixture, 'Offline local save round trip failed');
assert(JSON.parse(offline.save.readLocalRaw('phase05-save')).gameState.gameId === 'run-platform-test',
  'Downloaded/imported save fixture changed');
assert((await offline.leaderboard.getDynasty('standard', 'UNITY', '', '')).data.length === 0,
  'Offline leaderboard must return a safe empty result');
await nodeAssert.rejects(offline.rankVerification.beginAttempt('dynasty', 'a'.repeat(64), 0, 'test', '{}', 2), error =>
  error.code === 'RANK_VERIFICATION_UNAVAILABLE' && error.supported === false,
  'Offline rank verification must be explicitly unsupported');
await nodeAssert.rejects(offline.rankVerification.syncAttempts('dynasty', 'a'.repeat(64), 'b'.repeat(64), []), error =>
  error.code === 'PLATFORM_OPERATION_FAILED' || error.code === 'PLATFORM_UNSUPPORTED',
  'Offline background rank receipts must be explicitly unsupported');

const lifecycleEvents = [];
offline.lifecycle.on('pause', detail => lifecycleEvents.push(`pause:${detail.source}`));
offline.lifecycle.start({ gameId: 'run' });
offline.lifecycle.pause({ source: 'test' });
offline.lifecycle.resume({ source: 'test' });
offline.lifecycle.end({ reason: 'done' });
assert(lifecycleEvents[0] === 'pause:test' && offline.lifecycle.snapshot().state === 'ended',
  'Lifecycle start/pause/resume/end contract failed');
assert((await offline.ads.showRewarded('test')).status === 'unavailable',
  'Offline rewarded ad must be unavailable');

const gasCalls = [];
base.google = { script: { run: gasRunner({
  getCloudPublicConfig: { ok: true, oauthReady: true, maxSlots: 5 },
  listCloudSaves: { ok: true, slots: [{ slot: 1, empty: true }] },
  beginRankedAttempt: { ok: true, sequence: 1, rolls: [0.1, 0.2], verified: true },
  syncRankedAttempts: { ok: true, sequence: 1 },
  getDynastyLeaderboard: { ok: true, data: [], mine: null },
  submitDynastyLeaderboardScore: { ok: true }
}, gasCalls) } };
const gas = base.createQingGasAdapter();
assert(gas.supports('rankVerification') && gas.supports('leaderboardSubmit'), 'GAS capabilities are incomplete');
assert((await gas.save.listCloud('session')).slots.length === 1, 'GAS save adapter failed');
assert((await gas.rankVerification.beginAttempt('dynasty', 'a'.repeat(64), 0, 'battle', '{}', 2)).verified,
  'GAS rank verification did not use the server response');
assert((await gas.rankVerification.syncAttempts('dynasty', 'a'.repeat(64), 'b'.repeat(64), [{ sequence:1 }])).sequence === 1,
  'GAS background rank receipts did not use the platform adapter');
await gas.leaderboard.submitDynasty({ dynastyId: 'dynasty', rankProof: { eligible: true } });
assert(gasCalls.some(call => call.method === 'beginRankedAttempt') &&
  gasCalls.some(call => call.method === 'syncRankedAttempts') &&
  gasCalls.some(call => call.method === 'submitDynastyLeaderboardScore'), 'GAS transport did not receive expected calls');

const pagesCalls = [];
const pages = platformContext({ QING_PAGES_GAME:true, fetch:async(url,init)=>{
  pagesCalls.push({url,body:JSON.parse(init.body)});
  return { ok:true, json:async()=>({data:{ok:true,slots:[]}}) };
}});
assert(pages.qingPlatform.id === 'gas', 'Pages legacy deployment must select the shared GAS-compatible adapter');
await pages.qingPlatform.save.listCloud('session');
assert(pagesCalls[0].url === '/api/game' && pagesCalls[0].body.method === 'listCloudSaves',
  'Pages legacy proxy must stay behind qingPlatform instead of leaking into game core');

const webCalls = [];
const globalCalls = [];
base.qingFirebase = {
  configured: true,
  loginWithGoogle: async () => ({ ok: true, sessionToken: 'firebase-session', user: { id: 'web-player' } }),
  invoke: async (method, ...args) => {
    webCalls.push({ method, args });
    if (method === 'listCloudSaves') return { ok: true, slots: [] };
    if (method === 'getDynastyLeaderboard') return { ok: true, data: [], mine: null };
    if (method === 'getAnnouncements') return { ok: true, announcements: [] };
    throw new Error(`unexpected web method ${method}`);
  }
};
base.qingGlobalApi = {
  configured: true,
  invoke: async (method, ...args) => {
    globalCalls.push({ method, args });
    if (method === 'getDynastyLeaderboard') return { ok: true, data: [], mine: null, nextCursor: '' };
    if (method === 'getDynastyLeaderboardDetails') return { ok: true, record: { dynastyId: args[0] }, history: [] };
    if (method === 'getAnnouncements') return { ok: true, announcements: [] };
    throw new Error(`unexpected global method ${method}`);
  }
};
const web = base.createQingWebAdapter();
assert(web.auth.flow === 'direct' && (await web.auth.login()).sessionToken === 'firebase-session',
  'Web Auth adapter failed');
await web.save.listCloud();
await web.leaderboard.getDynasty('standard', 'UNITY', '', '');
await web.leaderboard.getDynastyDetails('dynasty-test');
assert(webCalls.some(call => call.method === 'listCloudSaves'), 'Web Save adapter did not use Firebase Bridge');
assert(globalCalls.some(call => call.method === 'getDynastyLeaderboard') &&
  globalCalls.some(call => call.method === 'getDynastyLeaderboardDetails'),
  'Web global leaderboard did not use the Workers/D1 bridge');
assert(!webCalls.some(call => call.method === 'getDynastyLeaderboard'),
  'Web global leaderboard must not fall back to Firestore');
base.qingGlobalApi.invoke = async () => { const error = new Error('全球服務目前請求過多，請稍後再手動重試。'); error.code='HTTP_429'; error.status=429; throw error; };
const limitedWeb = base.createQingWebAdapter();
await nodeAssert.rejects(limitedWeb.leaderboard.getDynasty('standard','UNITY','',''), error =>
  error.code === 'PLATFORM_SERVICE_ERROR' && /請求過多/.test(error.message),
  'Web global leaderboard must normalize 429 without retrying or blocking local play');
await nodeAssert.rejects(web.rankVerification.beginAttempt('dynasty', 'a'.repeat(64), 0, 'battle', '{}', 2), error =>
  error.code === 'RANK_VERIFICATION_UNAVAILABLE' && error.supported === false,
  'Web rank verification must not simulate a trusted result');
await nodeAssert.rejects(web.leaderboard.submitDynasty({ dynastyId: 'dynasty', rankProof: { eligible: true } }), error =>
  error.code === 'UNVERIFIED_RANK_SUBMISSION_BLOCKED', 'Web must block unverified leaderboard writes');

base.qingFirebase.invoke = async () => { throw new Error('network interrupted'); };
const interruptedWeb = base.createQingWebAdapter();
await nodeAssert.rejects(interruptedWeb.save.listCloud(), error =>
  error.code === 'PLATFORM_SERVICE_ERROR' && error.platform === 'web',
  'Web service interruption was not normalized');

const mock = base.createQingCrazyGamesMockAdapter({
  user: { id: 'mock-player', name: 'Mock 玩家' },
  ads: { interstitialOutcome: 'cancelled', rewardedOutcome: 'completed' },
  responses: { getAnnouncements: { ok: true, announcements: [{ id: 'mock-news' }] } }
});
assert(mock.isMock && mock.id === 'crazygames-mock', 'CrazyGames Mock identity is incorrect');
assert((await mock.auth.login()).mock === true, 'CrazyGames Mock auth failed');
assert((await mock.ads.showInterstitial('year-end')).status === 'cancelled', 'Mock interstitial cancellation failed');
const reward = await mock.ads.showRewarded('test-reward');
assert(reward.ok && reward.rewardGranted && reward.claimId, 'Mock rewarded ad did not return a claim');
assert(mock.ads.claimReward(reward.claimId).claimed, 'Mock rewarded claim failed');
const duplicate = mock.ads.claimReward(reward.claimId);
assert(!duplicate.claimed && duplicate.duplicate, 'Mock rewarded claim was granted twice');
await nodeAssert.rejects(mock.rankVerification.beginAttempt('dynasty', 'a'.repeat(64), 0, 'battle', '{}', 2), error =>
  error.code === 'RANK_VERIFICATION_UNAVAILABLE', 'CrazyGames Mock must not claim trusted rank verification');
await nodeAssert.rejects(mock.leaderboard.submitDynasty({ dynastyId: 'dynasty' }), error =>
  error.code === 'RANK_VERIFICATION_UNAVAILABLE', 'CrazyGames Mock must block leaderboard submission');
assert((await mock.announcement.getPublic()).announcements[0].id === 'mock-news',
  'CrazyGames Mock announcement response failed');

const failedAdMock = base.createQingCrazyGamesMockAdapter({
  ads: { interstitialOutcome: 'failed', rewardedOutcome: 'failed' }
});
assert((await failedAdMock.ads.showInterstitial('failure-test')).status === 'failed',
  'Mock interstitial failure was not reported');
const failedReward = await failedAdMock.ads.showRewarded('failure-test');
assert(failedReward.status === 'failed' && !failedReward.rewardGranted,
  'Mock rewarded failure must not grant a reward');

const crazyCalls=[];
const crazyContext=platformContext({
  QING_PLATFORM_KIND:'crazygames',
  qingCrazyGames:{configured:true,localSave:{
    readLocalRaw:key=>key==='save'?'fixture':null,writeLocalRaw:()=>({ok:true}),removeLocal:()=>({ok:true}),
    describeLimits:()=>({cloudSlots:5,maxBytes:1048576})
  },login:async()=>({ok:true,sessionToken:'crazygames-session',user:{id:'cg-player'}}),
  invoke:async(method,...args)=>{crazyCalls.push({method,args});
    if(method==='getCloudPublicConfig')return {ok:true,enabled:true,oauthReady:true,maxSlots:5,logoutSupported:false};
    if(method==='listCloudSaves')return {ok:true,slots:[]};
    throw new Error(`unexpected CrazyGames method ${method}`);},
  ads:{availability:()=>({interstitial:false,rewarded:false,provider:'crazygames'}),
    showInterstitial:async()=>({status:'unavailable'}),showRewarded:async()=>({status:'unavailable'}),claimReward:()=>({claimed:false})},
  gameplayStart:detail=>crazyCalls.push({method:'gameplayStart',args:[detail]}),
  gameplayStop:detail=>crazyCalls.push({method:'gameplayStop',args:[detail]})},
  qingGlobalApi:{configured:true,invoke:async(method)=>{
    if(method==='getDynastyLeaderboard')return {ok:true,data:[],mine:null};
    if(method==='getAnnouncements')return {ok:true,announcements:[]};
    throw new Error(`unexpected global method ${method}`);
  }}
});
const crazy=crazyContext.qingPlatform;
assert(crazy.id==='crazygames'&&!crazy.isMock,'Production CrazyGames adapter was not selected');
assert(crazy.auth.flow==='direct'&&(await crazy.auth.login()).sessionToken==='crazygames-session','CrazyGames direct auth failed');
assert(crazy.save.readLocalRaw('save')==='fixture','CrazyGames Data SDK local save adapter was not used');
await crazy.save.listCloud('crazygames-session');
await crazy.leaderboard.getDynasty('standard','UNITY','','');
crazy.lifecycle.start({gameId:'cg-game'});crazy.lifecycle.pause({source:'menu'});crazy.lifecycle.resume({source:'menu'});crazy.lifecycle.end({reason:'done'});
assert(crazyCalls.filter(call=>call.method==='gameplayStart').length===2&&crazyCalls.filter(call=>call.method==='gameplayStop').length===2,
  'CrazyGames gameplay lifecycle was not forwarded');
await nodeAssert.rejects(crazy.leaderboard.submitDynasty({dynastyId:'cg'}),error=>
  error.code==='RANK_VERIFICATION_UNAVAILABLE','CrazyGames formal adapter must keep ranked writes closed');

base.QING_IMAGE_BETA_ASSET_BASE = '/assets/characters/';
assert(base.createQingOfflineAdapter().assets.resolve('images', 'thumbs/test.webp') === '/assets/characters/thumbs/test.webp',
  'Assets adapter resolution failed');
nodeAssert.throws(() => offline.assets.resolve('images', '../secret'), /上層目錄/, 'Assets adapter accepted traversal');

console.log('Platform contract and GAS, Web, Offline, CrazyGames production/Mock adapters verified.');
