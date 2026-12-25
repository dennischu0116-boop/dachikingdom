import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const read = relative => fs.readFileSync(path.join(dist, relative), 'utf8');
const slugs = ['about', 'guide', 'campaign', 'cloud-save', 'faq', 'contact', 'terms', 'privacy'];
const gameVersion = `v${JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version}`;

for (const slug of slugs) {
  const chinese = read(path.join(slug, 'index.html'));
  const english = read(path.join('en', slug, 'index.html'));
  assert(chinese.includes('lang="zh-Hant"') && english.includes('lang="en"'), `${slug} locale metadata is missing`);
  assert(chinese.includes(gameVersion) && english.includes(gameVersion), `${slug} public pages must display ${gameVersion}`);
  assert(chinese.includes('本資訊頁不放送廣告') && english.includes('No ads are served'), `${slug} ad disclosure is missing`);
  assert(!chinese.includes('adsbygoogle.js') && !english.includes('adsbygoogle.js'), `${slug} must not load AdSense`);
}
const privacy = read(path.join('privacy', 'index.html'));
assert(privacy.includes('Firebase Authentication') && privacy.includes('Firestore'), 'SPA privacy page must describe Firebase storage');
assert(privacy.includes('Cloudflare Workers') && privacy.includes('Cookie'), 'SPA privacy page must describe API and advertising data');
assert(read('robots.txt').includes('/sitemap.xml') && read('sitemap.xml').includes('/en/privacy/'), 'crawl metadata is incomplete');

const game = fs.readdirSync(path.join(dist, 'assets')).filter(name => name.endsWith('.js')).map(name => read(path.join('assets', name))).join('\n');
assert(game.includes(gameVersion), `SPA game bundle must display ${gameVersion}`);
assert(game.includes('QING_WEB_CONTENT_SITE'), 'SPA content-site flag was not bundled');
assert(game.includes('daqingkingdom.pages.dev'), 'SPA production host allowlist was not bundled');
assert(game.includes('throne-left') && game.includes('throne-right') && game.includes('throne-bottom'), 'three display ad slots were not bundled');
for (const view of ['THRONE','WAR','DEFEND','EXPEDITION','PROVINCES','MINISTERS','SCHOOL','HAREM','WORKS']) {
  assert(game.includes(`${view}:`), `${view} side-ad route was not bundled`);
}
assert(game.includes('data-ad-view') && game.includes('data-ad-context'), 'context-aware side-ad safeguards were not bundled');
console.log('SPA public content and AdSense build verification passed.');
