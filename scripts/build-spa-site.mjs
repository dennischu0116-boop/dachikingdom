import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { renderSpaContentPage, spaContentPages } from '../pages/spa-site-content.mjs';
import { readGameVersion } from './game-version.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const env = { ...loadEnv('production', root, ''), ...process.env };
const publisherId = String(env.VITE_ADSENSE_PUBLISHER_ID || '').trim();
const live = env.VITE_ADSENSE_LIVE === 'true';
const preview = env.VITE_ADSENSE_PREVIEW_MODE === 'true';
const allowedHosts = String(env.VITE_ADSENSE_ALLOWED_HOSTS || '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
const origin = 'https://daqingkingdom.pages.dev';
const version = readGameVersion();

if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('Build the SPA with Vite before generating public site files.');
if (publisherId && !/^ca-pub-\d{16}$/.test(publisherId)) throw new Error('VITE_ADSENSE_PUBLISHER_ID must be a public ca-pub- ID.');
if (live && preview) throw new Error('VITE_ADSENSE_LIVE and VITE_ADSENSE_PREVIEW_MODE cannot both be true.');
if (live && !publisherId) throw new Error('Live AdSense requires VITE_ADSENSE_PUBLISHER_ID.');
if (live && !allowedHosts.includes('daqingkingdom.pages.dev')) throw new Error('Live AdSense requires the exact production hostname in VITE_ADSENSE_ALLOWED_HOSTS.');

const indexPath = path.join(dist, 'index.html');
let index = fs.readFileSync(indexPath, 'utf8');
index = index.replace(/\s*<meta name="google-adsense-account" content="[^"]+">\n?/g, '\n');
if (publisherId) {
  index = index.replace('</head>', `  <meta name="google-adsense-account" content="${publisherId}">\n</head>`);
}
fs.writeFileSync(indexPath, index);

fs.copyFileSync(path.join(root, 'pages', 'site.css'), path.join(dist, 'site.css'));
for (const [locale, pages] of Object.entries(spaContentPages)) {
  for (const page of pages) {
    const directory = path.join(dist, locale === 'en' ? 'en' : '', page[0]);
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, 'index.html'), renderSpaContentPage({ locale, page, publisherId, version, origin }));
  }
}
const adsTxtPath = path.join(dist, 'ads.txt');
if (publisherId) fs.writeFileSync(adsTxtPath, `google.com, ${publisherId.slice(3)}, DIRECT, f08c47fec0942fa0\n`);
else fs.rmSync(adsTxtPath, { force: true });

const paths = Object.values(spaContentPages).flatMap((pages, localeIndex) => pages.map(page => `${localeIndex ? '/en' : ''}/${page[0]}/`));
fs.writeFileSync(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', ...paths].map(route => `<url><loc>${origin}${route}</loc></url>`).join('')}</urlset>\n`);
fs.writeFileSync(path.join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`);
console.log(`Generated bilingual SPA public pages (${publisherId ? 'AdSense ownership metadata enabled' : 'no publisher configured'}; live=${live}).`);
