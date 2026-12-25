import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';
import { onRequest } from '../functions/api/game.js';

const read = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const origin = 'https://dachikingdom.pages.dev';
const execUrl = 'https://script.google.com/macros/s/test-deployment/exec';
const pagesSecret = 'p'.repeat(64);
const verifierSecret = 'v'.repeat(64);

const html = read('dist/pages/index.html');
assert.match(html, /name="viewport"/);
assert.match(html, /src="\/game\.js"/);
assert.doesNotMatch(html, /<\?!=|text\/babel|node_modules|cdn\.tailwindcss/);
const gameJs = read('dist/pages/game.js');
const gameVersion = `v${JSON.parse(read('package.json')).version}`;
assert.ok(gameJs.includes(gameVersion), `Pages build must display ${gameVersion}`);
assert.match(gameJs, /^globalThis.QING_PAGES_GAME = true;/);
const pagesBranch = process.env.CF_PAGES_BRANCH?.trim();
const productionBranch = 'main';
const previewBranch = 'preview/v1.7.8-adsense-layout';
const isAdPreviewBranch = pagesBranch === previewBranch;
const adPreviewAllowed = !pagesBranch || isAdPreviewBranch;
const rewardAdTestMode = adPreviewAllowed && process.env.QING_REWARD_AD_TEST_MODE === 'true';
assert.ok(gameJs.includes(`globalThis.QING_REWARD_AD_TEST_MODE = ${rewardAdTestMode};`));
const displayAdPreviewMode = adPreviewAllowed &&
  (process.env.QING_DISPLAY_AD_PREVIEW_MODE === 'true' || isAdPreviewBranch);
assert.ok(gameJs.includes(`globalThis.QING_DISPLAY_AD_PREVIEW_MODE = ${displayAdPreviewMode};`));
const publisherId = process.env.QING_ADSENSE_PUBLISHER_ID?.trim();
const adsenseLive = pagesBranch === productionBranch && process.env.QING_ADSENSE_LIVE !== 'false' && !!publisherId;
assert.ok(gameJs.includes(`globalThis.QING_ADSENSE_LIVE = ${adsenseLive};`));
assert.ok(gameJs.includes('"throne-left":"8246994281"'));
assert.ok(gameJs.includes('"throne-right":"8352779377"'));
assert.ok(gameJs.includes('"throne-bottom":"1787371029"'));
if (adsenseLive) {
  assert.match(html, /pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js\?client=ca-pub-\d{16}/);
  assert.ok(gameJs.includes(`globalThis.QING_ADSENSE_PUBLISHER_ID = "${publisherId}";`));
} else {
  assert.doesNotMatch(html, /adsbygoogle|securepubads\.g\.doubleclick\.net/);
  assert.ok(gameJs.includes('globalThis.QING_ADSENSE_PUBLISHER_ID = "";'));
}
assert.ok(read('ClientRewardAds.html').includes('const qingRewardAdsEnabled = false'));
assert.ok(read('AppWarAndMain.html').includes('qingRewardAdsEnabled && reward.confirming'));
assert.ok(gameJs.includes('qing-ad-preview'));
assert.ok(gameJs.includes('qing-game-side-ads'));
for (const view of ['THRONE','WAR','DEFEND','EXPEDITION','PROVINCES','MINISTERS','SCHOOL','HAREM','WORKS']) {
  assert.ok(gameJs.includes(`${view}:`), `${view} side-ad route was not bundled`);
}
assert.ok(gameJs.includes('data-ad-view'));
assert.ok(gameJs.includes('throne-bottom'));
assert.ok(gameJs.includes('(min-width: 1824px) and (min-height: 720px)'));
assert.ok(read('Styles.html').includes('@media(min-width:1824px) and (min-height:720px)'));
assert.ok(read('Styles.html').includes(':root[data-palace-text-scale="100"] .qing-game-side-ads'));
assert.ok(read('Styles.html').includes(':root[data-palace-text-scale="100"] .qing-adsense-bottom { display:none; }'));
assert.ok(read('Styles.html').includes('left:calc(50% - 896px)'));
assert.ok(read('Styles.html').includes('right:calc(50% - 896px)'));
assert.ok(read('Styles.html').includes(':has([role="dialog"]) .qing-game-side-ads'));
assert.ok(read('ClientRewardAds.html').includes("document.documentElement.dataset.palaceTextScale === '100'"));
assert.ok(read('ClientRewardAds.html').includes("!root.querySelector('.fixed.inset-0')"));
assert.ok(read('ClientRewardAds.html').includes("document.visibilityState !== 'visible'"));
assert.ok(read('ClientRewardAds.html').includes("rect.width < 120 || rect.height < 50"));
assert.ok(read('ClientRewardAds.html').includes('QING_DISPLAY_AD_MIN_LIFETIME_MS = 60000'));
assert.ok(read('ClientRewardAds.html').includes('QING_DISPLAY_AD_TIMEOUT_MS = 30000'));
assert.ok(!read('ClientRewardAds.html').includes('}, 12000)'));
for (const view of ['THRONE','WAR','DEFEND','EXPEDITION','PROVINCES','MINISTERS','SCHOOL','HAREM','WORKS']) {
  assert.ok(read('AppWarAndMain.html').includes(`${view}:`));
}
const contentPageSlugs = ['about', 'guide', 'campaign', 'cloud-save', 'faq', 'contact', 'terms', 'privacy'];
for (const slug of contentPageSlugs) {
  const content = read(`dist/pages/${slug}.html`);
  assert.match(content, /網站內容導覽/);
  assert.match(content, /大清帝國模擬器/);
  assert.doesNotMatch(content, /adsbygoogle|securepubads\.g\.doubleclick\.net/);
}
assert.match(read('dist/pages/privacy.html'), /通過 Google AdSense 網站審查/);
const aboutPage = read('dist/pages/about.html');
assert.match(aboutPage, /id="official-trailer"/);
assert.match(aboutPage, /data-video-id="I1d5cLRETC4"/);
assert.match(aboutPage, /youtube-nocookie\.com\/embed\//);
assert.match(aboutPage, /在 YouTube 開啟影片/);
assert.doesNotMatch(aboutPage, /<iframe/);
assert.ok(gameJs.includes('start-site-content-nav'));
assert.ok(gameJs.includes('/about#official-trailer'));
assert.ok(!read('ClientShell.html').includes('<QingDisplayAdPreview placement="start"'));
assert.deepEqual(JSON.parse(read('dist/pages/_routes.json')).include, ['/api/game']);
if (publisherId) {
  assert.ok(html.includes(`name="google-adsense-account" content="${publisherId}"`));
  assert.equal(read('dist/pages/ads.txt'), `google.com, ${publisherId.slice(3)}, DIRECT, f08c47fec0942fa0\n`);
} else {
  assert.ok(!fs.existsSync(new URL('../dist/pages/ads.txt', import.meta.url)));
}

const properties = new Map([['QING_PAGES_API_SECRET', pagesSecret]]);
const rows = [];
const range = (firstRow, firstColumn, height = 1, width = 1) => ({
  getValue: () => rows[firstRow - 1]?.[firstColumn - 1],
  getValues: () => rows.slice(firstRow - 1, firstRow - 1 + height)
    .map(row => row.slice(firstColumn - 1, firstColumn - 1 + width)),
  setValues: (values) => values.forEach((row, index) => {
    rows[firstRow - 1 + index].splice(firstColumn - 1, width, ...row);
  }),
  createTextFinder: value => ({
    matchEntireCell() { return this; },
    matchCase() { return this; },
    findNext() {
      const index = rows.slice(firstRow - 1, firstRow - 1 + height)
        .findIndex(row => row[firstColumn - 1] === value);
      return index < 0 ? null : { getRow: () => firstRow + index };
    }
  })
});
const sheet = {
  appendRow: row => rows.push([...row]),
  setFrozenRows: () => {},
  getLastRow: () => rows.length,
  getRange: range
};
const book = {
  getSheetByName: () => rows.length ? sheet : null,
  insertSheet: () => sheet
};
let now = Date.UTC(2026, 10, 29);
let held = false;
let sequence = 0;
const ctx = vm.createContext({
  console: { warn() {}, error() {} },
  Date: class extends Date { static now() { return now; } },
  PropertiesService: { getScriptProperties: () => ({
    getProperty: key => properties.get(key),
    getProperties: () => Object.fromEntries(properties),
    setProperty: (key, value) => properties.set(key, value),
    deleteProperty: key => properties.delete(key)
  }) },
  HtmlService: { createHtmlOutput: value => value },
  ScriptApp: { getService: () => ({ getUrl: () => execUrl }) },
  ContentService: {
    MimeType: { JSON: 'json' },
    createTextOutput: text => ({ setMimeType: () => text })
  },
  LockService: { getScriptLock: () => ({
    waitLock() { assert.equal(held, false); held = true; },
    releaseLock() { assert.equal(held, true); held = false; }
  }) },
  SpreadsheetApp: { openById: () => book, flush() { assert.equal(held, true); } }
});
vm.runInContext(read('程式碼.js') + '\n' + read('CodeSave.js'), ctx);
ctx.qcsSha256_ = value => createHash('sha256').update(value).digest('base64url');
ctx.qcsRandom_ = () => (++sequence).toString(16).padStart(64, '0');
ctx.qcsUser_ = token => {
  if (!['alice', 'bob', 'carol'].includes(token)) throw new Error('login required');
  return { id: token };
};
ctx.getLeaderboard = (...args) => ({ ok: true, args });
ctx.getExpeditionLeaderboard = (...args) => ({ ok: true, args });
ctx.submitExpeditionLeaderboardScore = (...args) => ({ ok: true, args });
ctx.getDynastyLeaderboard = (...args) => ({ ok: true, args });
ctx.submitDynastyLeaderboardScore = (...args) => ({ ok: true, args });
ctx.beginRankedAttempt = (...args) => ({ ok: true, args });
ctx.syncRankedAttempts = (...args) => ({ ok: true, args });
ctx.saveCloudGame = (...args) => ({ ok: true, args });
const originalAuth = ctx.qcsGoogleAuthUrl_;
ctx.qcsGoogleAuthUrl_ = (...args) => ({ ok: true, args });

const gas = request => JSON.parse(ctx.doPost({
  postData: { type: 'application/json; charset=utf-8', contents: JSON.stringify(request) }
}));
const api = (method, ...args) => gas({ method, args, secret: pagesSecret });
assert.equal(gas({ method: 'getCloudPublicConfig', args: [], secret: 'x'.repeat(64) }).status, 403);
assert.equal(api('toString').ok, false);
assert.equal(api('setupCloudSaves').ok, false);
const announcementsResult = api('getAnnouncements');
assert.deepEqual(announcementsResult.data, { ok: true, announcements: [] }, JSON.stringify(announcementsResult));
assert.deepEqual(api('getGoogleAuthUrl', 'same_tab', 'https://example.invalid').data.args, ['same_tab', true]);
ctx.qcsGoogleAuthUrl_ = originalAuth;
properties.set('QING_CLOUD_CLIENT_ID', 'test-client');
properties.set('QING_OAUTH_CLIENT_SECRET', 'test-oauth-secret');
const pagesAuth = api('getGoogleAuthUrl', 'same_tab').data;
const legacyAuth = ctx.getGoogleAuthUrl('same_tab');
for (const auth of [pagesAuth, legacyAuth]) {
  assert.equal(new URL(auth.url).searchParams.get('redirect_uri'), execUrl);
}
const pagesCallback = ctx.qcsOAuthCallback_({ parameter: { state: pagesAuth.state, error: 'access_denied' } });
const legacyCallback = ctx.qcsOAuthCallback_({ parameter: { state: legacyAuth.state, error: 'access_denied' } });
assert.match(pagesCallback, /href="https:\/\/dachikingdom\.pages\.dev\/" target="_top"/);
assert.match(legacyCallback, /window\.location\.replace/);
assert.match(api('consumeCloudLoginHandoff', pagesAuth.state).data.error, /access_denied/);
assert.deepEqual(api('getLeaderboard', 'run_01', 'challenge', 1).data.args, ['run_01', 'challenge', 1]);
const write = ['token', 5, '舊檔', { version: 2, gameState: { gameId: 'run_01' } }, 1, 'run_01', 'slot_1', 'request'];
assert.deepEqual(api('saveCloudGame', ...write).data.args, write);
const overwrite = [...write, true];
assert.deepEqual(api('saveCloudGame', ...overwrite).data.args, overwrite);
assert.equal(api('saveCloudGame', ...overwrite, 'extra').ok, false);
assert.equal(api('getCloudPublicConfig', ...Array(9).fill(null)).ok, false);
assert.deepEqual(api('getCloudPublicConfig').data.rewardAds, { enabled: false, adUnit: '' });
assert.equal(api('beginRewardAd', 'alice').data.ok, false);
assert.equal(api('getRewardStatus', 'guest').ok, false);

properties.set('QING_REWARD_GPT_UNIT', '/123/abc/reward');
properties.set('QING_REWARD_ADS_ENABLED', 'true');
properties.set('QING_REWARD_VERIFIER_SECRET', pagesSecret);
assert.equal(api('getCloudPublicConfig').data.rewardAds.enabled, false);
properties.set('QING_REWARD_VERIFIER_SECRET', verifierSecret);
assert.equal(api('getCloudPublicConfig').data.rewardAds.enabled, true);
const alice = api('beginRewardAd', 'alice').data.claimId;
const bob = api('beginRewardAd', 'bob').data.claimId;
assert.notEqual(alice, bob);
assert.equal(api('beginRewardAd', 'alice').data.ok, false);
assert.equal(api('completeRewardAd', alice, 'transactionA').ok, false);
const complete = (claimId, transactionId, secret = verifierSecret) =>
  gas({ kind: 'rewardCompletion', claimId, transactionId, secret });
assert.equal(complete(alice, 'transactionA', pagesSecret).status, 403);
assert.equal(api('getRewardStatus', 'alice').data.unlocked, false);
assert.equal(complete(alice, 'transactionA').data.unlocked, true);
assert.equal(complete(alice, 'transactionA').data.unlocked, true);
assert.equal(complete(bob, 'transactionA').ok, false);
assert.equal(api('getRewardStatus', 'bob').data.unlocked, false);
assert.equal(api('getRewardStatus', 'alice').data.unlocked, true);
assert.equal(api('beginRewardAd', 'alice').data.unlocked, true);
const carol = api('beginRewardAd', 'carol').data.claimId;
now += 25 * 60 * 60 * 1000;
assert.equal(complete(carol, 'transactionC').ok, false);
properties.set('QING_REWARD_ADS_ENABLED', 'false');
assert.equal(api('beginRewardAd', 'carol').data.ok, false);
assert.equal(api('getRewardStatus', 'alice').data.unlocked, true);

const env = { QING_GAS_EXEC_URL: execUrl, QING_PAGES_API_SECRET: pagesSecret };
const makeRequest = (body, from = origin, bindings = env) => onRequest({
  request: new Request(origin + '/api/game', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: from },
    body: JSON.stringify(body)
  }),
  env: bindings
});
let calls = 0;
const gasResponse = (body, url = 'https://script.googleusercontent.com/macros/echo?test=1') => {
  const response = Response.json(body);
  Object.defineProperty(response, 'url', { value: url });
  return response;
};
globalThis.fetch = async (url, opts) => {
  calls++;
  assert.equal(String(url), execUrl);
  assert.equal(opts.method, 'POST');
  assert.equal(opts.redirect, 'follow');
  const payload = JSON.parse(opts.body);
  assert.equal(payload.secret, pagesSecret);
  assert.equal(Object.hasOwn(payload, 'kind'), false);
  return gasResponse({ transport: 'qing-pages-v1', ok: true, data: { ok: true } });
};
assert.equal((await makeRequest({}, 'https://example.invalid')).status, 403);
assert.equal((await makeRequest({}, origin, {})).status, 503);
assert.equal(calls, 0);
const upstream = await makeRequest({ method: 'getCloudPublicConfig', args: [], kind: 'rewardCompletion', secret: verifierSecret });
assert.equal(upstream.status, 200);
assert.deepEqual(await upstream.json(), { data: { ok: true } });
assert.equal(upstream.headers.get('Cache-Control'), 'no-store');
globalThis.fetch = async () => gasResponse({ transport: 'qing-pages-v1', ok: true, data: {} },
  'https://example.invalid/collect');
assert.equal((await makeRequest({ method: 'getCloudPublicConfig', args: [] })).status, 502);
globalThis.fetch = async () => {
  const response = new Response('<html>login</html>', { headers: { 'Content-Type': 'text/html' } });
  Object.defineProperty(response, 'url', { value: execUrl });
  return response;
};
assert.equal((await makeRequest({ method: 'getCloudPublicConfig', args: [] })).status, 502);
globalThis.fetch = async () => gasResponse({ transport: 'qing-pages-v1', ok: false,
  status: 403, error: '來源驗證失敗。' });
assert.equal((await makeRequest({ method: 'getCloudPublicConfig', args: [] })).status, 503);

console.log('Pages build, AdSense guards, proxy isolation, cloud API compatibility, and reward backend verification passed.');
