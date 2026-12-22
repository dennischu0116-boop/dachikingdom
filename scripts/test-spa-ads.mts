import assert from 'node:assert/strict';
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
console.log('SPA AdSense configuration tests passed.');
