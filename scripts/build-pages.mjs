import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from '@babel/core';
import presetReact from '@babel/preset-react';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
import { contentPages, renderContentPage } from '../pages/site-content.mjs';
import { generateSharedRulesFragment } from './shared-rules-generator.mjs';
import { generateGameVersionFragment } from './game-version.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'dist/pages');
generateSharedRulesFragment();
generateGameVersionFragment();
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const source = read('Index.html').replace(/<\?!=\s*include\(['"]([^'"]+)['"]\);\s*\?>/g, (_, name) => read(`${name}.html`));
const application = /<script type="text\/babel">([\s\S]*?)<\/script>/;
const match = source.match(application);
if (!match || source.includes('<?!=')) throw new Error('GAS template includes were not resolved');

const { code } = transformSync(match[1], {
  presets: [[presetReact, { runtime: 'classic' }]],
  babelrc: false,
  configFile: false,
  sourceType: 'script'
});
const css = await postcss([
  tailwindcss({ content: [{ raw: source, extension: 'html' }] })
]).process(read('scripts/beta-preview-tailwind.css'), { from: undefined });
const publisherId = process.env.QING_ADSENSE_PUBLISHER_ID?.trim();
const pagesBranch = process.env.CF_PAGES_BRANCH?.trim();
const productionBranch = 'main';
const previewBranch = 'preview/v1.7.8-adsense-layout';
const isAdPreviewBranch = pagesBranch === previewBranch;
const adPreviewAllowed = !pagesBranch || isAdPreviewBranch;
const rewardAdTestMode = adPreviewAllowed && process.env.QING_REWARD_AD_TEST_MODE === 'true';
const displayAdPreviewMode = adPreviewAllowed &&
  (process.env.QING_DISPLAY_AD_PREVIEW_MODE === 'true' || isAdPreviewBranch);
if (publisherId && !/^ca-pub-\d{16}$/.test(publisherId)) {
  throw new Error('QING_ADSENSE_PUBLISHER_ID must be a public ca-pub- ID');
}
const adSlots = Object.freeze({
  'throne-left': '8246994281',
  'throne-right': '8352779377',
  'throne-bottom': '1787371029'
});
const adsenseLive = pagesBranch === productionBranch &&
  process.env.QING_ADSENSE_LIVE !== 'false' && !!publisherId;
const verificationTag = publisherId
  ? `\n    <meta name="google-adsense-account" content="${publisherId}">`
  : '';
const adsenseScript = adsenseLive
  ? `\n    <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${publisherId}" crossorigin="anonymous"></script>`
  : '';
const html = source
  .replace('<html>', '<html lang="zh-Hant">')
  .replace('<base target="_top">', '')
  .replace('<meta charset="UTF-8">', `<meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="description" content="大清帝國模擬器是免費的網頁策略遊戲。經營朝堂、發展疆域，完成二十五關戰役。">
    <title>大清帝國模擬器</title>${verificationTag}${adsenseScript}
    <link rel="stylesheet" href="/game.css">`)
  .replace('https://unpkg.com/react@18/umd/react.production.min.js', '/react.js')
  .replace('https://unpkg.com/react-dom@18/umd/react-dom.production.min.js', '/react-dom.js')
  .replace(/    <script src="https:\/\/unpkg\.com\/@babel\/standalone[^"]+"><\/script>\n/, '')
  .replace('    <script src="https://cdn.tailwindcss.com"></script>\n', '')
  .replace(application, '<script src="/game.js"></script>')
  .replace('先呈現載入畫面，再依序載入 React、Babel 與 Tailwind。', '先呈現載入畫面，再讀取遊戲。');

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'index.html'), html);
fs.writeFileSync(path.join(output, 'game.js'), `globalThis.QING_PAGES_GAME = true;\nglobalThis.QING_REWARD_AD_TEST_MODE = ${rewardAdTestMode};\nglobalThis.QING_DISPLAY_AD_PREVIEW_MODE = ${displayAdPreviewMode};\nglobalThis.QING_ADSENSE_LIVE = ${adsenseLive};\nglobalThis.QING_ADSENSE_PUBLISHER_ID = ${JSON.stringify(adsenseLive ? publisherId : '')};\nglobalThis.QING_ADSENSE_SLOTS = ${JSON.stringify(adSlots)};\nglobalThis.QING_IMAGE_BETA_ASSET_BASE = '/assets/characters/';\n${code}\n`);
fs.writeFileSync(path.join(output, 'game.css'), css.css);
fs.copyFileSync(path.join(root, 'node_modules/react/umd/react.production.min.js'), path.join(output, 'react.js'));
fs.copyFileSync(path.join(root, 'node_modules/react-dom/umd/react-dom.production.min.js'), path.join(output, 'react-dom.js'));
fs.copyFileSync(path.join(root, 'pages/site.css'), path.join(output, 'site.css'));
for (const page of contentPages) {
  fs.writeFileSync(path.join(output, `${page.slug}.html`), renderContentPage(page, publisherId));
}
fs.cpSync(path.join(root, 'assets/characters'), path.join(output, 'assets/characters'), { recursive: true });
if (publisherId) {
  fs.writeFileSync(path.join(output, 'ads.txt'), `google.com, ${publisherId.slice(3)}, DIRECT, f08c47fec0942fa0\n`);
}
fs.writeFileSync(path.join(output, '_routes.json'), JSON.stringify({ version: 1, include: ['/api/game'], exclude: [] }));
console.log('Built dist/pages/index.html');
