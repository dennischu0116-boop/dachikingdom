import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resolveSpaAdsConfig, SPA_ADSENSE_SLOTS } from '../src/spa/ads';

const base = {
  VITE_ADSENSE_PUBLISHER_ID: 'ca-pub-1234567890123456',
  VITE_ADSENSE_ALLOWED_HOSTS: 'daqingkingdom.pages.dev',
  VITE_ADSENSE_LIVE: 'true',
  VITE_ADSENSE_PREVIEW_MODE: 'false'
};

assert.equal(resolveSpaAdsConfig(base, 'daqingkingdom.pages.dev', true).live, true);
assert.equal(resolveSpaAdsConfig(base, 'preview.daqingkingdom.pages.dev', true).live, false, 'subdomains must not inherit production approval');
assert.equal(resolveSpaAdsConfig(base, 'daqingkingdom.pages.dev.evil.example', true).live, false);
assert.equal(resolveSpaAdsConfig(base, 'daqingkingdom.pages.dev', false).live, false, 'development must fail closed');
assert.equal(resolveSpaAdsConfig({ ...base, VITE_ADSENSE_PUBLISHER_ID: 'invalid' }, 'daqingkingdom.pages.dev', true).live, false);
assert.deepEqual(resolveSpaAdsConfig({ ...base, VITE_ADSENSE_LIVE: 'false', VITE_ADSENSE_PREVIEW_MODE: 'true' }, 'localhost', false), {
  allowedHostnames: ['daqingkingdom.pages.dev'], hostnameAllowed: false, live: false, preview: true, publisherId: ''
});
assert.deepEqual(Object.keys(SPA_ADSENSE_SLOTS), ['throne-left', 'throne-right', 'throne-bottom']);
const read = (name: string) => fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const app = read('AppWarAndMain.html');
const ads = read('ClientRewardAds.html');
const styles = read('Styles.html');
for (const view of ['THRONE','WAR','DEFEND','EXPEDITION','PROVINCES','MINISTERS','SCHOOL','HAREM','WORKS']) {
  assert.match(app, new RegExp(`${view}:'[^']+'`), `${view} must opt in to desktop side ads`);
}
assert.ok(app.includes('qingSideAdViewLabels[currentView]'), 'side ads must follow the active view allowlist');
assert.ok(app.includes('!qingSideAdBlocked'), 'side ads must stop during blocking UI flows');
assert.ok(app.includes('data-ad-view={currentView}'), 'side ads must expose their active page for regression checks');
assert.ok(ads.includes('contextLabel') && ads.includes('data-ad-context'), 'ad previews and live units must identify their page context');
assert.ok(styles.includes(':has([role="dialog"])') && styles.includes(':has([role="alertdialog"])'), 'modal overlays must hide side ads');
assert.ok(styles.includes('.qing-game-side-ads { display:none; }') && styles.includes('@media(min-width:1824px) and (min-height:720px)'), 'side ads must stay hidden below the safe desktop size');
assert.ok(styles.includes(':root[data-palace-text-scale="100"] .qing-game-side-ads { display:block; }'), 'side ads must require the safe 100% text scale');
assert.equal((app.match(/placement="throne-bottom"/g) || []).length, 1, 'only the throne view may keep the existing narrow-layout bottom ad');
console.log('SPA AdSense configuration tests passed.');
